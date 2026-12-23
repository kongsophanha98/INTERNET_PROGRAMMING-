import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { rm } from 'node:fs/promises';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { resetDatabase } from '../prisma/seed-data.js';

// A real 1x1 pixel PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

// Week 11: pagination, sorting, upload, error format, Swagger
describe('API features (e2e)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    // Listen on a free port: supertest's own short-lived server does not
    // cope well with multipart uploads (.attach)
    await app.listen(0);
    http = request(app.getHttpServer());
    await resetDatabase(app.get(PrismaService));
  });
  afterEach(() => app.close());
  afterAll(() => rm(process.env.UPLOAD_DIR!, { recursive: true, force: true }));

  async function bearer(email: string, password: string): Promise<string> {
    const res = await http
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
    return `Bearer ${res.body.accessToken}`;
  }

  describe('GET /events: pages, filters, sorting', () => {
    it('returns a page object; the default is page 1 of 10, soonest first', async () => {
      const res = await http.get('/events').expect(200);
      expect(res.body).toMatchObject({ total: 6, page: 1, pageSize: 10 });
      expect(res.body.items.map((e: { id: number }) => e.id)).toEqual([
        1, 2, 3, 4, 5, 6,
      ]);
    });

    it('page 2 of 4 holds the last two events, and no event is on both pages', async () => {
      const p1 = await http.get('/events?pageSize=4&page=1').expect(200);
      const p2 = await http.get('/events?pageSize=4&page=2').expect(200);
      expect(p1.body.items).toHaveLength(4);
      expect(p2.body.items).toHaveLength(2);
      expect(p2.body.total).toBe(6);
      const ids = [...p1.body.items, ...p2.body.items].map(
        (e: { id: number }) => e.id,
      );
      expect(new Set(ids).size).toBe(6);
    });

    it('a page after the end is empty, not an error', async () => {
      const res = await http.get('/events?page=9').expect(200);
      expect(res.body).toMatchObject({ items: [], total: 6, page: 9 });
    });

    it('sorts by title, descending', async () => {
      const res = await http
        .get('/events?sort=title&order=desc&pageSize=3')
        .expect(200);
      expect(res.body.items.map((e: { title: string }) => e.title)).toEqual([
        'Welcome Party',
        'Vue in Practice',
        'Intro to Hackathons',
      ]);
    });

    it('filters and search work together, and total counts only the matches', async () => {
      const res = await http
        .get('/events?category=workshop&search=lab&pageSize=1')
        .expect(200);
      expect(res.body.total).toBe(2);
      expect(res.body.items).toHaveLength(1);
    });

    it.each([
      ['pageSize=500', 'pageSize must not be greater than 50'],
      ['page=0', 'page must not be less than 1'],
      ['sort=passwordHash', 'sort must be one of the following values'],
      ['order=up', 'order must be one of the following values'],
    ])('400 for %s', async (query, message) => {
      const res = await http.get(`/events?${query}`).expect(400);
      expect(res.body.message.join(' ')).toContain(message);
    });
  });

  describe('POST /events/:id/image', () => {
    it('the organiser uploads a picture; it is served at its imageUrl', async () => {
      const res = await http
        .post('/events/1/image')
        .set(
          'Authorization',
          await bearer('organiser@example.edu', 'organiser-pass'),
        )
        .attach('image', PNG, 'my photo.png')
        .expect(201);
      // Our own random name, never the client's
      expect(res.body.imageUrl).toMatch(/^\/uploads\/[0-9a-f-]{36}\.png$/);
      expect((await http.get('/events/1')).body.imageUrl).toBe(
        res.body.imageUrl,
      );

      const img = await http.get(res.body.imageUrl).expect(200);
      expect(img.headers['content-type']).toBe('image/png');
      expect(img.body).toEqual(PNG);
    });

    it('a new picture replaces the old one, which is deleted', async () => {
      const auth = await bearer('organiser@example.edu', 'organiser-pass');
      const first = await http
        .post('/events/1/image')
        .set('Authorization', auth)
        .attach('image', PNG, 'a.png');
      await http
        .post('/events/1/image')
        .set('Authorization', auth)
        .attach('image', PNG, 'b.png')
        .expect(201);
      await http.get(first.body.imageUrl).expect(404);
    });

    it('a text file called photo.png is refused (400): the content is checked, not the name', async () => {
      const res = await http
        .post('/events/1/image')
        .set(
          'Authorization',
          await bearer('organiser@example.edu', 'organiser-pass'),
        )
        .attach('image', Buffer.from('<script>alert(1)</script>'), {
          filename: 'photo.png',
          contentType: 'image/png',
        })
        .expect(400);
      expect(res.body.message).toContain('expected type is');
    });

    it('a file over 2 MB is refused with 413', async () => {
      const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]);
      await http
        .post('/events/1/image')
        .set(
          'Authorization',
          await bearer('organiser@example.edu', 'organiser-pass'),
        )
        .attach('image', big, 'big.png')
        .expect(413);
    });

    it('no file is 400; no token is 401; a student or another organiser is 403', async () => {
      const organiser = await bearer('organiser@example.edu', 'organiser-pass');
      await http
        .post('/events/1/image')
        .set('Authorization', organiser)
        .expect(400);
      await http
        .post('/events/1/image')
        .attach('image', PNG, 'a.png')
        .expect(401);
      await http
        .post('/events/1/image')
        .set('Authorization', await bearer('dara@example.edu', 'student-pass'))
        .attach('image', PNG, 'a.png')
        .expect(403);
      await http
        .post('/events/1/image')
        .set('Authorization', await bearer('club@example.edu', 'club-pass'))
        .attach('image', PNG, 'a.png')
        .expect(403);
    });
  });

  describe('one error format', () => {
    it('every error has statusCode, message and error', async () => {
      const notFound = await http.get('/events/99').expect(404);
      expect(notFound.body).toEqual({
        statusCode: 404,
        message: 'Event 99 not found',
        error: 'Not Found',
      });
      const invalid = await http.get('/events?page=0').expect(400);
      expect(Object.keys(invalid.body).sort()).toEqual([
        'error',
        'message',
        'statusCode',
      ]);
    });

    it('two registrations with the same email at the same moment: one 201, one 409 (not 500)', async () => {
      const lina = {
        email: 'lina@example.edu',
        password: 'lina-pass-1',
        name: 'Lina',
      };
      const results = await Promise.all([
        http.post('/auth/register').send(lina),
        http.post('/auth/register').send(lina),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      const conflict = results.find((r) => r.status === 409)!;
      expect(conflict.body).toMatchObject({
        statusCode: 409,
        error: 'Conflict',
      });
    });
  });

  it('GET /bookings includes the title and date of each event', async () => {
    const auth = await bearer('dara@example.edu', 'student-pass');
    await http
      .post('/events/2/bookings')
      .set('Authorization', auth)
      .send({ seats: 1 })
      .expect(201);
    const res = await http
      .get('/bookings')
      .set('Authorization', auth)
      .expect(200);
    expect(res.body[0].event).toEqual({
      id: 2,
      title: 'Git Workshop',
      startsAt: '2026-11-04T13:30:00.000Z',
    });
  });

  it('serves the API documentation at /docs and /docs-json', async () => {
    const json = await http.get('/docs-json').expect(200);
    expect(json.body.info.title).toBe('Campus Events API');
    expect(Object.keys(json.body.paths)).toEqual(
      expect.arrayContaining([
        '/events',
        '/events/{id}',
        '/events/{id}/image',
        '/auth/login',
      ]),
    );
    const html = await http.get('/docs').expect(200);
    expect(html.text).toContain('swagger-ui');
  });
});
