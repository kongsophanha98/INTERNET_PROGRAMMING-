import { Test } from '@nestjs/testing';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';
import { createPrismaMock, type PrismaMock } from '../testing/prisma-mock.js';
import { aUser } from '../testing/fixtures.js';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: PrismaMock;
  // A fake JwtService: we test our code, not the jsonwebtoken library
  const jwt = { signAsync: vi.fn().mockResolvedValue('signed.token.here') };

  beforeEach(async () => {
    prisma = createPrismaMock();
    jwt.signAsync.mockClear();
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
  });

  describe('register', () => {
    const dto = {
      email: 'Lina@Example.EDU',
      password: 'lina-pass-1',
      name: 'Lina',
    };

    it('stores a lower-case email and an argon2 hash, never the password', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockImplementation(async ({ data }) =>
        aUser({ ...data, id: 4 }),
      );

      const user = await service.register(dto);

      const data = prisma.user.create.mock.calls[0]![0].data;
      expect(data.email).toBe('lina@example.edu');
      expect(data.passwordHash).toMatch(/^\$argon2id\$/);
      expect(await argon2.verify(data.passwordHash, 'lina-pass-1')).toBe(true);
      expect(JSON.stringify(data)).not.toContain('lina-pass-1');
      expect(user).not.toHaveProperty('passwordHash');
      // No role in the data: the database default (STUDENT) applies
      expect(data).not.toHaveProperty('role');
    });

    it('409 if the email is taken, in any letter case', async () => {
      prisma.user.findUnique.mockResolvedValue(
        aUser({ email: 'lina@example.edu' }),
      );
      await expect(service.register(dto)).rejects.toThrow(ConflictException);
      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'lina@example.edu' },
      });
      expect(prisma.user.create).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    let dara: ReturnType<typeof aUser>;
    beforeAll(async () => {
      dara = aUser({ passwordHash: await argon2.hash('student-pass') });
    });

    it('signs a token with the user id as `sub`, and returns the user without the hash', async () => {
      prisma.user.findUnique.mockResolvedValue(dara);
      const res = await service.login({
        email: 'DARA@example.edu',
        password: 'student-pass',
      });
      expect(jwt.signAsync).toHaveBeenCalledWith({
        sub: 3,
        email: 'dara@example.edu',
        role: 'STUDENT',
      });
      expect(res.accessToken).toBe('signed.token.here');
      expect(res.user).not.toHaveProperty('passwordHash');
    });

    it('the same 401 for a wrong password and for an unknown email', async () => {
      prisma.user.findUnique.mockResolvedValue(dara);
      const wrong = service.login({
        email: 'dara@example.edu',
        password: 'nope',
      });
      await expect(wrong).rejects.toThrow(
        new UnauthorizedException('Invalid email or password'),
      );

      prisma.user.findUnique.mockResolvedValue(null);
      const unknown = service.login({
        email: 'who@example.edu',
        password: 'nope',
      });
      await expect(unknown).rejects.toThrow(
        new UnauthorizedException('Invalid email or password'),
      );
      expect(jwt.signAsync).not.toHaveBeenCalled();
    });
  });

  describe('me', () => {
    it('returns the user without the hash', async () => {
      prisma.user.findUnique.mockResolvedValue(aUser());
      const me = await service.me(3);
      expect(me).toMatchObject({ id: 3, email: 'dara@example.edu' });
      expect(me).not.toHaveProperty('passwordHash');
    });

    it('401 if the account was deleted after the token was issued', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.me(3)).rejects.toThrow(UnauthorizedException);
    });
  });
});
