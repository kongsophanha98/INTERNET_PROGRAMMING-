import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { io, type Socket } from 'socket.io-client';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { resetDatabase } from '../prisma/seed-data.js';

// Week 12: the server pushes messages to connected browsers
describe('Real time (e2e)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  let url: string;
  const sockets: Socket[] = [];

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.listen(0); // a real port: socket.io clients need one
    url = await app.getUrl();
    http = request(app.getHttpServer());
    await resetDatabase(app.get(PrismaService));
  });
  afterEach(async () => {
    sockets.splice(0).forEach((s) => s.disconnect());
    await app.close();
  });

  async function token(email: string, password: string): Promise<string> {
    const res = await http
      .post('/auth/login')
      .send({ email, password })
      .expect(200);
    return res.body.accessToken;
  }

  // Connects like the Vue app does, and waits until the connection is open
  async function connect(auth?: { token: string }): Promise<Socket> {
    const socket = io(url, { auth, transports: ['websocket'] });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
    return socket;
  }

  // The next message of this type, or an error if none comes in time
  function next<T>(socket: Socket, type: string, ms = 1000): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`no "${type}" within ${ms} ms`)),
        ms,
      );
      socket.once(type, (message: T) => {
        clearTimeout(timer);
        resolve(message);
      });
    });
  }

  // Resolves to true if a message of this type arrives within ms, false if not
  function arrives(socket: Socket, type: string, ms = 300): Promise<boolean> {
    return next(socket, type, ms).then(
      () => true,
      () => false,
    );
  }

  it('a booking sends the new seat count to every browser, logged in or not', async () => {
    const anonymous = await connect();
    const seats = next(anonymous, 'seats');
    const dara = await token('dara@example.edu', 'student-pass');
    await http
      .post('/events/2/bookings')
      .set('Authorization', `Bearer ${dara}`)
      .send({ seats: 2 })
      .expect(201);
    await expect(seats).resolves.toEqual({
      eventId: 2,
      booked: 29,
      capacity: 30,
    });
  });

  it('only the organiser of the event gets the notification', async () => {
    const organiser = await connect({
      token: await token('organiser@example.edu', 'organiser-pass'),
    });
    const club = await connect({
      token: await token('club@example.edu', 'club-pass'),
    });
    const dara = await token('dara@example.edu', 'student-pass');
    const notified = next(organiser, 'notification');
    const clubNotified = arrives(club, 'notification');

    await http
      .post('/events/2/bookings')
      .set('Authorization', `Bearer ${dara}`)
      .send({ seats: 1 })
      .expect(201);

    await expect(notified).resolves.toEqual({
      eventId: 2,
      text: 'dara@example.edu booked 1 seat(s) for Git Workshop',
    });
    await expect(clubNotified).resolves.toBe(false);
  });

  it('cancelling also updates the seat count', async () => {
    const dara = `Bearer ${await token('dara@example.edu', 'student-pass')}`;
    const booking = await http
      .post('/events/2/bookings')
      .set('Authorization', dara)
      .send({ seats: 3 })
      .expect(201);
    const watcher = await connect();
    const seats = next(watcher, 'seats');
    await http
      .delete(`/bookings/${booking.body.id}`)
      .set('Authorization', dara)
      .expect(204);
    await expect(seats).resolves.toEqual({
      eventId: 2,
      booked: 27,
      capacity: 30,
    });
  });

  it('a refused booking (409) sends nothing', async () => {
    const watcher = await connect();
    const dara = await token('dara@example.edu', 'student-pass');
    const anything = arrives(watcher, 'seats');
    await http
      .post('/events/3/bookings')
      .set('Authorization', `Bearer ${dara}`)
      .send({ seats: 1 })
      .expect(409);
    await expect(anything).resolves.toBe(false);
  });

  it('a forged token connects as anonymous: seat counts yes, notifications no', async () => {
    const forged = await connect({ token: 'not.a.token' });
    const notified = arrives(forged, 'notification');
    const seats = next(forged, 'seats');
    const dara = await token('dara@example.edu', 'student-pass');
    await http
      .post('/events/2/bookings')
      .set('Authorization', `Bearer ${dara}`)
      .send({ seats: 1 })
      .expect(201);
    await expect(seats).resolves.toMatchObject({ eventId: 2 });
    await expect(notified).resolves.toBe(false);
  });
});
