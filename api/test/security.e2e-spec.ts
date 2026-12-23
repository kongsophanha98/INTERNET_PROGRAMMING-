import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { EventsService } from '../src/events/events.service.js';
import { resetDatabase } from '../prisma/seed-data.js';

// Week 9: one test per attack from the lecture.
// Each test describes what an attacker tries and what the API must answer.
describe('Security (e2e)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    http = request(app.getHttpServer());
    await resetDatabase(app.get(PrismaService));
  });
  afterEach(() => app.close());

  async function bearer(email: string, password: string): Promise<string> {
    const res = await http
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
    return `Bearer ${res.body.accessToken}`;
  }

  describe('A03 Injection', () => {
    it.each(["' OR '1'='1", "x' OR 1=1) --", 'x\'); DROP TABLE "Event"; --'])(
      'a search for %j is just text: 200 and no events',
      async (search) => {
        const res = await http.get('/events').query({ search }).expect(200);
        expect(res.body).toMatchObject({ items: [], total: 0 });
      },
    );

    it('the tables are still there afterwards', async () => {
      await http
        .get('/events')
        .query({ search: 'x\'); DROP TABLE "Event"; --' });
      const res = await http.get('/events').expect(200);
      expect(res.body.total).toBe(6);
    });
  });

  describe('A01 Broken access control', () => {
    it('mass assignment: register may not choose its own role (400)', async () => {
      await http
        .post('/auth/register')
        .send({
          email: 'mallory@example.edu',
          password: 'mallory-pass',
          name: 'Mallory',
          role: 'ORGANISER',
        })
        .expect(400);
      const count = await app
        .get(PrismaService)
        .user.count({ where: { email: 'mallory@example.edu' } });
      expect(count).toBe(0);
    });

    it('IDOR: a student cannot read another user’s booking by changing the id', async () => {
      const dara = await bearer('dara@example.edu', 'student-pass');
      const club = await bearer('club@example.edu', 'club-pass');
      const booking = await http
        .post('/events/1/bookings')
        .set('Authorization', dara)
        .send({ seats: 2 })
        .expect(201);
      const url = `/bookings/${booking.body.id}`;

      await http.get(url).expect(401);
      await http.get(url).set('Authorization', club).expect(403);
      const mine = await http.get(url).set('Authorization', dara).expect(200);
      expect(mine.body.seats).toBe(2);
    });
  });

  describe('A02 Sensitive data exposure', () => {
    it('no response contains a password hash', async () => {
      const login = await http
        .post('/auth/login')
        .send({ email: 'dara@example.edu', password: 'student-pass' })
        .expect(200);
      const me = await http
        .get('/auth/me')
        .set('Authorization', `Bearer ${login.body.accessToken}`)
        .expect(200);
      const reg = await http
        .post('/auth/register')
        .send({
          email: 'new@example.edu',
          password: 'new-pass-123',
          name: 'New',
        })
        .expect(201);
      for (const body of [login.body, me.body, reg.body]) {
        expect(JSON.stringify(body)).not.toMatch(/passwordHash|\$argon2/);
      }
    });

    it('an unexpected error returns a plain 500, without the message or stack', async () => {
      vi.spyOn(app.get(EventsService), 'findAll').mockRejectedValue(
        new Error('connect ECONNREFUSED db.internal:5432 user=postgres'),
      );
      const res = await http.get('/events').expect(500);
      expect(res.body).toEqual({
        statusCode: 500,
        message: 'Internal server error',
      });
    });
  });

  describe('A07 Authentication failures', () => {
    it('the 6th login attempt in a minute gets 429 Too Many Requests', async () => {
      const guess = { email: 'dara@example.edu', password: 'wrong-guess' };
      for (let i = 0; i < 5; i++) {
        await http.post('/auth/login').send(guess).expect(401);
      }
      await http.post('/auth/login').send(guess).expect(429);
      // Even the right password is refused until the minute is over
      await http
        .post('/auth/login')
        .send({ ...guess, password: 'student-pass' })
        .expect(429);
    });

    it('reading events is not rate limited', async () => {
      for (let i = 0; i < 10; i++) await http.get('/events').expect(200);
    });
  });

  describe('A05 Security misconfiguration', () => {
    it('sends security headers and hides the framework', async () => {
      const res = await http.get('/events').expect(200);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['content-security-policy']).toContain(
        "default-src 'self'",
      );
      expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('CORS: a page on another origin may not read our responses', async () => {
      const res = await http
        .get('/events')
        .set('Origin', 'https://evil.example')
        .expect(200);
      // The request still runs (CORS is enforced by the browser),
      // but without this header the browser hides the response from the page
      expect(res.headers['access-control-allow-origin']).not.toBe(
        'https://evil.example',
      );
      expect(res.headers['access-control-allow-origin']).not.toBe('*');
    });
  });
});
