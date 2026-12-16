import { Test } from '@nestjs/testing';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { BookingsService } from './bookings.service.js';
import { createPrismaMock, type PrismaMock } from '../testing/prisma-mock.js';
import { aBooking, anEvent, club, dara } from '../testing/fixtures.js';

// Unit tests: the real BookingsService with a fake PrismaService.
// They run in milliseconds and need no database.
describe('BookingsService', () => {
  let service: BookingsService;
  let prisma: PrismaMock;

  beforeEach(async () => {
    prisma = createPrismaMock();
    // The same dependency injection as the app, but PrismaService is replaced
    const moduleRef = await Test.createTestingModule({
      providers: [
        BookingsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = moduleRef.get(BookingsService);
  });

  describe('create', () => {
    // A finished example: arrange (what the fake database returns), act (call the
    // service), assert (what the service asked the database to do)
    it('adds the seats only if they still fit, then saves the booking for the logged-in user', async () => {
      prisma.event.findUnique.mockResolvedValue(
        anEvent({ capacity: 30, booked: 27 }),
      );
      prisma.event.updateMany.mockResolvedValue({ count: 1 });
      prisma.booking.create.mockResolvedValue(aBooking());

      await service.create(2, { seats: 2 }, dara);

      expect(prisma.event.updateMany).toHaveBeenCalledWith({
        where: { id: 2, booked: { lte: 28 } }, // 30 - 2
        data: { booked: { increment: 2 } },
      });
      expect(prisma.booking.create).toHaveBeenCalledWith({
        data: { seats: 2, eventId: 2, userId: dara.id },
      });
    });

    // A second example: an error, and a check that nothing was written
    it('404 when the event does not exist, without writing anything', async () => {
      prisma.event.findUnique.mockResolvedValue(null);
      await expect(service.create(99, { seats: 1 }, dara)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.event.updateMany).not.toHaveBeenCalled();
      expect(prisma.booking.create).not.toHaveBeenCalled();
    });

    // A1 tests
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
        anEvent({ capacity: 30, booked: 35 }),
      );
      prisma.event.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.create(2, { seats: 1 }, dara)).rejects.toThrow(
        new ConflictException('Only 0 seat(s) left'),
      );
      expect(prisma.booking.create).not.toHaveBeenCalled();
    });

    it('turns the unique constraint error (P2002) into 409 "already booked"', async () => {
      prisma.event.findUnique.mockResolvedValue(
        anEvent({ capacity: 30, booked: 10 }),
      );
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
      const boom = new Error('Connection lost');
      prisma.event.findUnique.mockResolvedValue(
        anEvent({ capacity: 30, booked: 10 }),
      );
      prisma.event.updateMany.mockResolvedValue({ count: 1 });
      prisma.booking.create.mockRejectedValue(boom);

      await expect(service.create(2, { seats: 1 }, dara)).rejects.toBe(boom);
    });
  });

  describe('findOne and remove', () => {
    // A2 tests
    it('returns my own booking', async () => {
      const ownBooking = aBooking({ id: 10, userId: dara.id });
      prisma.booking.findUnique.mockResolvedValue(ownBooking);

      const result = await service.findOne(10, dara);

      expect(result).toEqual(ownBooking);
    });

    it('403 for someone elseâ€™s booking, 404 for a missing one', async () => {
      prisma.booking.findUnique.mockResolvedValueOnce(
        aBooking({ id: 10, userId: dara.id }),
      );
      await expect(service.findOne(10, club)).rejects.toThrow(
        ForbiddenException,
      );

      prisma.booking.findUnique.mockResolvedValueOnce(null);
      await expect(service.findOne(999, dara)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('remove deletes the booking and gives the seats back, in one transaction', async () => {
      const booking = aBooking({ id: 10, eventId: 2, seats: 2, userId: dara.id });
      const deleted = { id: 10 };
      const updatedEvent = anEvent({ id: 2, booked: 25 });

      prisma.booking.findUnique.mockResolvedValue(booking);
      prisma.booking.delete.mockResolvedValue(deleted);
      prisma.event.update.mockResolvedValue(updatedEvent);

      await service.remove(10, dara);

      expect(prisma.booking.delete).toHaveBeenCalledWith({ where: { id: 10 } });
      expect(prisma.event.update).toHaveBeenCalledWith({
        where: { id: 2 },
        data: { booked: { decrement: 2 } },
      });
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.$transaction.mock.calls[0][0]).toHaveLength(2);
    });
  });
});
