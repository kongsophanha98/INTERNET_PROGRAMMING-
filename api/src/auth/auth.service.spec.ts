import { Test } from '@nestjs/testing';
import {
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';
import { createPrismaMock, type PrismaMock } from '../testing/prisma-mock.js';
import { aUser } from '../testing/fixtures.js';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: PrismaMock;
  let validHash: string;

  // A fake JwtService: we test our code, not the jsonwebtoken library
  const jwt = { signAsync: vi.fn().mockResolvedValue('signed.token.here') };

  beforeAll(async () => {
    validHash = await argon2.hash('student-pass');
  });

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

  it('can be created', () => {
    expect(service).toBeDefined();
  });

  describe('register', () => {
    it('stores a lower-case email and an argon2 hash, never the password', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockImplementation(async ({ data }) => ({
        id: 7,
        email: data.email,
        name: data.name,
        role: 'STUDENT',
        passwordHash: data.passwordHash,
        createdAt: new Date('2026-10-01T00:00:00.000Z'),
      }));

      const result = await service.register({
        email: 'Dara@Example.EDU',
        name: 'Dara',
        password: 'student-pass',
      });

      const createArg = prisma.user.create.mock.calls[0][0];
      expect(createArg.data.email).toBe('dara@example.edu');
      expect(createArg.data.passwordHash).not.toBe('student-pass');
      await expect(
        argon2.verify(createArg.data.passwordHash, 'student-pass'),
      ).resolves.toBe(true);
      expect(result).not.toHaveProperty('passwordHash');
      expect(result.email).toBe('dara@example.edu');
    });

    it('409 if the email is taken, in any letter case', async () => {
      prisma.user.findUnique.mockResolvedValue(
        aUser({ email: 'dara@example.edu' }),
      );

      await expect(
        service.register({
          email: 'DARA@EXAMPLE.EDU',
          name: 'Dara',
          password: 'student-pass',
        }),
      ).rejects.toThrow(ConflictException);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    it('signs a token with the user id as `sub`, and returns the user without the hash', async () => {
      prisma.user.findUnique.mockResolvedValue(
        aUser({
          id: 3,
          email: 'dara@example.edu',
          role: 'STUDENT',
          passwordHash: validHash,
        }),
      );

      const result = await service.login({
        email: 'DARA@EXAMPLE.EDU',
        password: 'student-pass',
      });

      expect(jwt.signAsync).toHaveBeenCalledWith({
        sub: 3,
        email: 'dara@example.edu',
        role: 'STUDENT',
      });
      expect(result.accessToken).toBe('signed.token.here');
      expect(result.user).not.toHaveProperty('passwordHash');
      expect(result.user.id).toBe(3);
    });

    it('the same 401 for a wrong password and for an unknown email', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      let unknownErr: unknown;
      try {
        await service.login({
          email: 'nobody@example.edu',
          password: 'student-pass',
        });
      } catch (e) {
        unknownErr = e;
      }

      prisma.user.findUnique.mockResolvedValueOnce(
        aUser({ passwordHash: validHash }),
      );
      let badPassErr: unknown;
      try {
        await service.login({
          email: 'dara@example.edu',
          password: 'wrong-password',
        });
      } catch (e) {
        badPassErr = e;
      }

      expect(unknownErr).toBeInstanceOf(UnauthorizedException);
      expect(badPassErr).toBeInstanceOf(UnauthorizedException);
      expect((unknownErr as UnauthorizedException).message).toBe(
        (badPassErr as UnauthorizedException).message,
      );
    });
  });

  describe('me', () => {
    it('returns the user without the hash', async () => {
      prisma.user.findUnique.mockResolvedValue(
        aUser({ id: 3, passwordHash: validHash }),
      );

      const result = await service.me(3);

      expect(result).not.toHaveProperty('passwordHash');
      expect(result.id).toBe(3);
    });

    it('401 if the account was deleted after the token was issued', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.me(3)).rejects.toThrow(UnauthorizedException);
    });
  });
});