import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import {
  Prisma,
  type Booking,
  type Event,
} from '../generated/prisma/client.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import type { AuthUser } from '../auth/auth-user.js';

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  findMine(user: AuthUser) {
    return this.prisma.booking.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      include: { event: { select: { id: true, title: true, startsAt: true } } },
    });
  }

  async findOne(id: number, user: AuthUser): Promise<Booking> {
    return this.findOwned(id, user);
  }

  async create(
    eventId: number,
    dto: CreateBookingDto,
    user: AuthUser,
  ): Promise<Booking> {
    let result: { booking: Booking; event: Event };
    try {
      result = await this.book(eventId, dto, user);
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException('You already booked this event');
      }
      throw e;
    }

    const { booking, event } = result;
    const text = `${user.email} booked ${booking.seats} seat(s) for ${event.title}`;

    this.realtime.seatsChanged({
      eventId: event.id,
      booked: event.booked,
      capacity: event.capacity,
    });
    this.realtime.notify(event.organiserId, { text, eventId: event.id });

    return booking;
  }

  private book(
    eventId: number,
    dto: CreateBookingDto,
    user: AuthUser,
  ): Promise<{ booking: Booking; event: Event }> {
    return this.prisma.$transaction(async (tx) => {
      const event = await tx.event.findUnique({ where: { id: eventId } });
      if (!event) throw new NotFoundException(`Event ${eventId} not found`);

      const { count } = await tx.event.updateMany({
        where: { id: eventId, booked: { lte: event.capacity - dto.seats } },
        data: { booked: { increment: dto.seats } },
      });
      if (count === 0) {
        const left = event.capacity - event.booked;
        throw new ConflictException(`Only ${Math.max(0, left)} seat(s) left`);
      }

      const booking = await tx.booking.create({
        data: { ...dto, eventId, userId: user.id },
      });
      const updated = await tx.event.findUniqueOrThrow({
        where: { id: eventId },
      });
      return { booking, event: updated };
    });
  }

  async remove(id: number, user: AuthUser): Promise<void> {
    const booking = await this.findOwned(id, user);
    const [, event] = await this.prisma.$transaction([
      this.prisma.booking.delete({ where: { id } }),
      this.prisma.event.update({
        where: { id: booking.eventId },
        data: { booked: { decrement: booking.seats } },
      }),
    ]);

    this.realtime.seatsChanged({
      eventId: event.id,
      booked: event.booked,
      capacity: event.capacity,
    });
  }

  private async findOwned(id: number, user: AuthUser): Promise<Booking> {
    const booking = await this.prisma.booking.findUnique({ where: { id } });
    if (!booking) throw new NotFoundException(`Booking ${id} not found`);
    if (booking.userId !== user.id) {
      throw new ForbiddenException('This is not your booking');
    }
    return booking;
  }
}