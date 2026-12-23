import { Test } from '@nestjs/testing';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { BookingsService } from './bookings.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { createPrismaMock, type PrismaMock } from '../testing/prisma-mock.js';
import { aBooking, anEvent, club, dara } from '../testing/fixtures.js';

// Unit tests: the real BookingsService with a fake PrismaService.
// They run in milliseconds and need no database.
describe('BookingsService', () => {
  let service: BookingsService;
  let prisma: PrismaMock;
  // A fake gateway: the unit test checks what would be sent, nothing is sent
  const realtime = { seatsChanged: vi.fn(), notify: vi.fn() };

  beforeEach(async () => {
    realtime.seatsChanged.mockClear();
    realtime.notify.mockClear();
    prisma = createPrismaMock();
    // The same dependency injection as the app, but PrismaService is replaced
    const moduleRef = await Test.createTestingModule({
      providers: [
        BookingsService,
        { provide: PrismaService, useValue: prisma },
        { provide: RealtimeGateway, useValue: realtime },
      ],
    }).compile();
    service = moduleRef.get(BookingsService);
  });

  describe('create', () => {
    it('adds the seats only if they still fit, then saves the booking for the logged-in user', async () => {
      prisma.event.findUnique.mockResolvedValue(
        anEvent({ capacity: 30, booked: 27 }),
      );
      prisma.event.updateMany.mockResolvedValue({ count: 1 });
      prisma.booking.create.mockResolvedValue(aBooking());
      prisma.event.findUniqueOrThrow.mockResolvedValue(anEvent({ booked: 29 }));

      await service.create(2, { seats: 2 }, dara);

      // Arrange, act, assert: check what the service asked the database to do
      expect(prisma.event.updateMany).toHaveBeenCalledWith({
        where: { id: 2, booked: { lte: 28 } }, // 30 - 2
        data: { booked: { increment: 2 } },
      });
      expect(prisma.booking.create).toHaveBeenCalledWith({
        data: { seats: 2, eventId: 2, userId: dara.id },
      });
    });

    it('after the commit, announces the new seat count and notifies the organiser', async () => {
      prisma.event.findUnique.mockResolvedValue(
        anEvent({ capacity: 30, booked: 27 }),
      );
      prisma.event.updateMany.mockResolvedValue({ count: 1 });
      prisma.booking.create.mockResolvedValue(aBooking({ seats: 2 }));
      prisma.event.findUniqueOrThrow.mockResolvedValue(
        anEvent({ capacity: 30, booked: 29, organiserId: 1 }),
      );

      await service.create(2, { seats: 2 }, dara);

      expect(realtime.seatsChanged).toHaveBeenCalledWith({
        eventId: 2,
        booked: 29,
        capacity: 30,
      });
      expect(realtime.notify).toHaveBeenCalledWith(1, {
        eventId: 2,
        text: 'dara@example.edu booked 2 seat(s) for Git Workshop',
      });
    });

    it('announces nothing when the booking fails', async () => {
      prisma.event.findUnique.mockResolvedValue(
        anEvent({ capacity: 30, booked: 30 }),
      );
      prisma.event.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.create(2, { seats: 1 }, dara)).rejects.toThrow(
        ConflictException,
      );
      expect(realtime.seatsChanged).not.toHaveBeenCalled();
      expect(realtime.notify).not.toHaveBeenCalled();
    });

    it('404 when the event does not exist, without writing anything', async () => {
      prisma.event.findUnique.mockResolvedValue(null);
      await expect(service.create(99, { seats: 1 }, dara)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.event.updateMany).not.toHaveBeenCalled();
      expect(prisma.booking.create).not.toHaveBeenCalled();
    });

    it('409 with the number of seats left when the update changed no row', async () => {
      prisma.event.findUnique.mockResolvedValue(
        anEvent({ capacity: 30, booked: 29 }),
      );
      prisma.event.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.create(2, { seats: 2 }, dara)).rejects.toThrow(
        new ConflictException('Only 1 seat(s) left'),
      );
      expect(prisma.booking.create).not.toHaveBeenCalled();
    });

    it('never says a negative number of seats is left', async () => {
      prisma.event.findUnique.mockResolvedValue(
        anEvent({ capacity: 22, booked: 22 }),
      );
      prisma.event.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.create(3, { seats: 1 }, dara)).rejects.toThrow(
        'Only 0 seat(s) left',
      );
    });

    it('turns the unique constraint error (P2002) into 409 "already booked"', async () => {
      prisma.event.findUnique.mockResolvedValue(anEvent());
      prisma.event.updateMany.mockResolvedValue({ count: 1 });
      prisma.booking.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );
      await expect(service.create(2, { seats: 1 }, dara)).rejects.toThrow(
        new ConflictException('You already booked this event'),
      );
    });

    it('lets other database errors through unchanged (they become a 500)', async () => {
      const down = new Error('connection lost');
      prisma.event.findUnique.mockRejectedValue(down);
      await expect(service.create(2, { seats: 1 }, dara)).rejects.toBe(down);
    });
  });

  describe('findOne and remove', () => {
    it('returns my own booking', async () => {
      prisma.booking.findUnique.mockResolvedValue(
        aBooking({ userId: dara.id }),
      );
      await expect(service.findOne(10, dara)).resolves.toMatchObject({
        id: 10,
      });
    });

    it('403 for someone else’s booking, 404 for a missing one', async () => {
      prisma.booking.findUnique.mockResolvedValue(
        aBooking({ userId: dara.id }),
      );
      await expect(service.findOne(10, club)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.remove(10, club)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.booking.delete).not.toHaveBeenCalled();

      prisma.booking.findUnique.mockResolvedValue(null);
      await expect(service.remove(10, dara)).rejects.toThrow(NotFoundException);
    });

    it('remove deletes the booking and gives the seats back, in one transaction', async () => {
      prisma.booking.findUnique.mockResolvedValue(
        aBooking({ seats: 3, eventId: 2 }),
      );
      prisma.event.update.mockResolvedValue(anEvent({ booked: 24 }));
      await service.remove(10, dara);
      expect(realtime.seatsChanged).toHaveBeenCalledWith({
        eventId: 2,
        booked: 24,
        capacity: 30,
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.booking.delete).toHaveBeenCalledWith({ where: { id: 10 } });
      expect(prisma.event.update).toHaveBeenCalledWith({
        where: { id: 2 },
        data: { booked: { decrement: 3 } },
      });
    });
  });
});
