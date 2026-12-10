import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Booking } from '../generated/prisma/client.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import type { AuthUser } from '../auth/auth-user.js';

@Injectable()
export class BookingsService {
  constructor(private readonly prisma: PrismaService) {}

  findMine(user: AuthUser): Promise<Booking[]> {
    return this.prisma.booking.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: number, user: AuthUser): Promise<Booking> {
    return this.findOwned(id, user);
  }

  // Two writes that must succeed or fail together, so they run in one transaction.
  create(
    eventId: number,
    dto: CreateBookingDto,
    user: AuthUser,
  ): Promise<Booking> {
    return this.prisma.$transaction(async (tx) => {
      const event = await tx.event.findUnique({ where: { id: eventId } });
      if (!event) throw new NotFoundException(`Event ${eventId} not found`);

      // Only add the seats if they still fit. PostgreSQL checks the condition
      // and updates the row in one step, so two students booking the last seat
      // at the same moment cannot both succeed.
      const { count } = await tx.event.updateMany({
        where: { id: eventId, booked: { lte: event.capacity - dto.seats } },
        data: { booked: { increment: dto.seats } },
      });
      if (count === 0) {
        const left = event.capacity - event.booked;
        throw new ConflictException(`Only ${Math.max(0, left)} seat(s) left`);
      }

      return tx.booking.create({ data: { ...dto, eventId, userId: user.id } });
    });
  }

  async remove(id: number, user: AuthUser): Promise<void> {
    const booking = await this.findOwned(id, user);
    // The array form of $transaction runs the queries in order, all or nothing
    await this.prisma.$transaction([
      this.prisma.booking.delete({ where: { id } }),
      this.prisma.event.update({
        where: { id: booking.eventId },
        data: { booked: { decrement: booking.seats } },
      }),
    ]);
  }

  // Logged in is not enough: it must be your own booking
  private async findOwned(id: number, user: AuthUser): Promise<Booking> {
    const booking = await this.prisma.booking.findUnique({ where: { id } });
    if (!booking) throw new NotFoundException(`Booking ${id} not found`);
    if (booking.userId !== user.id) {
      throw new ForbiddenException('This is not your booking');
    }
    return booking;
  }
}
