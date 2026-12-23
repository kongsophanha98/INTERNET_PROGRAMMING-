import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { resetDatabase } from '../prisma/seed-data.js';

// Runs against the campus_events_test database (see .env.test), reset before every test.
// Seed accounts: organiser@example.edu owns all six events, club@example.edu is
// another organiser, dara@example.edu is a student.
describe('Campus Events API (e2e)', () => {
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

  // Logs in and returns the header value to send with later requests
  async function bearer(email: string, password: string): Promise<string> {
    const res = await http
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
    return `Bearer ${res.body.accessToken}`;
  }

  // Log in once and reuse the tokens: the reset recreates the same users with the same ids
  let tokens: Record<'organiser' | 'club' | 'student', string> | undefined;
  beforeEach(async () => {
    tokens ??= {
      organiser: await bearer('organiser@example.edu', 'organiser-pass'),
      club: await bearer('club@example.edu', 'club-pass'),
      student: await bearer('dara@example.edu', 'student-pass'),
    };
  });
  const organiser = () => tokens!.organiser;
  const club = () => tokens!.club;
  const student = () => tokens!.student;

  const newEvent = {
    title: 'Pitch Night',
    category: 'social',
    startsAt: '2026-12-01T18:00:00.000Z',
    location: 'Hall',
    capacity: 50,
  };

  describe('auth', () => {
    const lina = {
      email: 'Lina@Example.edu',
      password: 'a-long-password',
      name: 'Lina',
    };

    it('POST /auth/register creates a STUDENT and never returns the password hash', async () => {
      const res = await http.post('/auth/register').send(lina).expect(201);
      expect(res.body).toMatchObject({
        id: 4,
        email: 'lina@example.edu',
        role: 'STUDENT',
      });
      expect(res.body).not.toHaveProperty('passwordHash');
      expect(res.body).not.toHaveProperty('password');
    });

    it('register refuses a used email (409), a short password (400) and a role field (400)', async () => {
      await http
        .post('/auth/register')
        .send({ ...lina, email: 'dara@example.edu' })
        .expect(409);
      await http
        .post('/auth/register')
        .send({ ...lina, password: 'short' })
        .expect(400);
      await http
        .post('/auth/register')
        .send({ ...lina, role: 'ORGANISER' })
        .expect(400);
    });

    it('the password is stored as an argon2 hash, not as text', async () => {
      await http.post('/auth/register').send(lina).expect(201);
      const user = await app
        .get(PrismaService)
        .user.findUnique({ where: { email: 'lina@example.edu' } });
      expect(user!.passwordHash).toMatch(/^\$argon2id\$/);
      expect(user!.passwordHash).not.toContain(lina.password);
    });

    it('POST /auth/login returns a token and the user', async () => {
      const res = await http
        .post('/auth/login')
        .send({ email: 'dara@example.edu', password: 'student-pass' })
        .expect(200);
      expect(res.body.accessToken.split('.')).toHaveLength(3); // header.payload.signature
      expect(res.body.user).toMatchObject({ name: 'Dara', role: 'STUDENT' });
    });

    it('login gives the same 401 for a wrong password and an unknown email', async () => {
      const a = await http
        .post('/auth/login')
        .send({ email: 'dara@example.edu', password: 'nope' })
        .expect(401);
      const b = await http
        .post('/auth/login')
        .send({ email: 'who@example.edu', password: 'nope' })
        .expect(401);
      expect(a.body.message).toBe(b.body.message);
    });

    it('GET /auth/me needs a valid token', async () => {
      await http.get('/auth/me').expect(401);
      await http
        .get('/auth/me')
        .set('Authorization', 'Bearer not-a-token')
        .expect(401);
      const res = await http
        .get('/auth/me')
        .set('Authorization', student())
        .expect(200);
      expect(res.body.email).toBe('dara@example.edu');
    });

    it('a token signed with another secret is refused', async () => {
      const token = student();
      const [header, payload] = token.slice(7).split('.');
      // Same header and payload (role changed to ORGANISER), but a made-up signature
      const forged = Buffer.from(
        JSON.stringify({
          ...JSON.parse(Buffer.from(payload, 'base64url').toString()),
          role: 'ORGANISER',
        }),
      ).toString('base64url');
      await http
        .post('/events')
        .set('Authorization', `Bearer ${header}.${forged}.abc`)
        .send(newEvent)
        .expect(401);
    });
  });

  describe('events', () => {
    it('anyone can read events, without logging in', async () => {
      const res = await http.get('/events').expect(200);
      expect(res.body.total).toBe(6);
      await http.get('/events/2').expect(200);
      await http.get('/events/99').expect(404);
    });

    it('POST /events: 401 without a token, 403 for a student, 201 for an organiser', async () => {
      await http.post('/events').send(newEvent).expect(401);
      await http
        .post('/events')
        .set('Authorization', student())
        .send(newEvent)
        .expect(403);
      const res = await http
        .post('/events')
        .set('Authorization', organiser())
        .send(newEvent)
        .expect(201);
      expect(res.body).toMatchObject({ id: 7, organiserId: 1, booked: 0 });
    });

    it('validation still runs: 400 for invalid data or an organiserId in the body', async () => {
      const auth = organiser();
      await http
        .post('/events')
        .set('Authorization', auth)
        .send({ ...newEvent, capacity: 0 })
        .expect(400);
      await http
        .post('/events')
        .set('Authorization', auth)
        .send({ ...newEvent, organiserId: 2 })
        .expect(400);
    });

    it('only the event’s own organiser can change or delete it', async () => {
      await http
        .patch('/events/2')
        .set('Authorization', club())
        .send({ capacity: 40 })
        .expect(403);
      await http.delete('/events/2').set('Authorization', club()).expect(403);
      const res = await http
        .patch('/events/2')
        .set('Authorization', organiser())
        .send({ capacity: 40 })
        .expect(200);
      expect(res.body.capacity).toBe(40);
      await http
        .delete('/events/2')
        .set('Authorization', organiser())
        .expect(204);
    });

    it('a missing event is 404, even for an organiser who does not own it', async () => {
      await http
        .patch('/events/99')
        .set('Authorization', club())
        .send({ capacity: 40 })
        .expect(404);
    });
  });

  describe('bookings', () => {
    it('booking needs a login; the booking belongs to the logged-in user', async () => {
      await http.post('/events/2/bookings').send({ seats: 2 }).expect(401);
      const res = await http
        .post('/events/2/bookings')
        .set('Authorization', student())
        .send({ seats: 2 })
        .expect(201);
      expect(res.body).toMatchObject({ eventId: 2, userId: 3, seats: 2 });
      expect((await http.get('/events/2')).body.booked).toBe(29);
    });

    it('the body may not say who is booking (name, email or userId)', async () => {
      const auth = student();
      await http
        .post('/events/2/bookings')
        .set('Authorization', auth)
        .send({ seats: 1, userId: 1 })
        .expect(400);
      await http
        .post('/events/2/bookings')
        .set('Authorization', auth)
        .send({ seats: 1, name: 'X' })
        .expect(400);
    });

    it('still 409 when there are not enough seats', async () => {
      await http
        .post('/events/2/bookings')
        .set('Authorization', student())
        .send({ seats: 4 })
        .expect(409);
    });

    it('GET /bookings returns only my own bookings', async () => {
      await http
        .post('/events/2/bookings')
        .set('Authorization', student())
        .send({ seats: 1 })
        .expect(201);
      await http
        .post('/events/5/bookings')
        .set('Authorization', club())
        .send({ seats: 1 })
        .expect(201);
      const mine = await http
        .get('/bookings')
        .set('Authorization', student())
        .expect(200);
      expect(mine.body).toHaveLength(1);
      expect(mine.body[0].eventId).toBe(2);
      await http.get('/bookings').expect(401);
    });

    it('I can cancel my booking, but not someone else’s (403)', async () => {
      const res = await http
        .post('/events/2/bookings')
        .set('Authorization', student())
        .send({ seats: 2 });
      await http
        .delete(`/bookings/${res.body.id}`)
        .set('Authorization', club())
        .expect(403);
      await http
        .delete(`/bookings/${res.body.id}`)
        .set('Authorization', student())
        .expect(204);
      expect((await http.get('/events/2')).body.booked).toBe(27);
    });

    it('ten students book the last 3 seats at the same moment: exactly 3 succeed', async () => {
      // Ten different accounts: since week 10 one student can book an event only once
      // (created directly, with tokens signed by the app's JwtService: ten logins
      // would hit the login rate limit from week 9)
      const users = await app.get(PrismaService).user.createManyAndReturn({
        data: Array.from({ length: 10 }, (_, i) => ({
          email: `s${i}@example.edu`,
          name: `Student ${i}`,
          passwordHash: 'not-used',
        })),
      });
      const jwt = app.get(JwtService);
      const auths = await Promise.all(
        users.map(
          async (u) =>
            `Bearer ${await jwt.signAsync({ sub: u.id, email: u.email, role: u.role })}`,
        ),
      );
      const results = await Promise.all(
        auths.map((auth) =>
          http
            .post('/events/2/bookings')
            .set('Authorization', auth)
            .send({ seats: 1 }),
        ),
      );
      expect(results.filter((r) => r.status === 201)).toHaveLength(3);
      expect((await http.get('/events/2')).body.booked).toBe(30);
    });

    describe('one booking per student per event (week 10, written test-first)', () => {
      it('a second booking for the same event is 409 and changes nothing', async () => {
        await http
          .post('/events/5/bookings')
          .set('Authorization', student())
          .send({ seats: 2 })
          .expect(201);
        const res = await http
          .post('/events/5/bookings')
          .set('Authorization', student())
          .send({ seats: 1 })
          .expect(409);
        expect(res.body.message).toBe('You already booked this event');
        expect((await http.get('/events/5')).body.booked).toBe(12);
      });

      it('a double click (two requests at once) gives one 201 and one 409', async () => {
        const auth = student();
        const results = await Promise.all(
          [1, 2].map(() =>
            http
              .post('/events/5/bookings')
              .set('Authorization', auth)
              .send({ seats: 1 }),
          ),
        );
        expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
        expect((await http.get('/events/5')).body.booked).toBe(11);
      });

      it('another student can still book the same event', async () => {
        await http
          .post('/events/5/bookings')
          .set('Authorization', student())
          .send({ seats: 1 })
          .expect(201);
        await http
          .post('/events/5/bookings')
          .set('Authorization', club())
          .send({ seats: 1 })
          .expect(201);
      });

      it('after cancelling, the student can book the event again', async () => {
        const first = await http
          .post('/events/5/bookings')
          .set('Authorization', student())
          .send({ seats: 1 })
          .expect(201);
        await http
          .delete(`/bookings/${first.body.id}`)
          .set('Authorization', student())
          .expect(204);
        await http
          .post('/events/5/bookings')
          .set('Authorization', student())
          .send({ seats: 3 })
          .expect(201);
      });
    });
  });

  it('allows the Vue dev server origin (CORS), including the Authorization header', () =>
    http
      .options('/bookings')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization')
      .expect(204)
      .expect('Access-Control-Allow-Origin', 'http://localhost:5173'));
});
