import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Event } from '../generated/prisma/client.js';
import { CreateEventDto } from './dto/create-event.dto.js';
import { UpdateEventDto } from './dto/update-event.dto.js';
import { ListEventsQuery } from './dto/list-events.query.js';
import type { AuthUser } from '../auth/auth-user.js';

// Same methods as week 6, but the data now lives in PostgreSQL.
// Every method is async because every call goes over the network to the database.
@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

findAll(query: ListEventsQuery = {}): Promise<Event[]> {
    const search = query.search?.trim();
    return this.prisma.event.findMany({
      where: {
        ...(query.category ? { category: query.category } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { location: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { startsAt: 'asc' },
    });
  }

  async findOne(id: number): Promise<Event> {
    const event = await this.prisma.event.findUnique({ where: { id } });
    if (!event) throw new NotFoundException(`Event ${id} not found`);
    return event;
  }

  create(dto: CreateEventDto, organiser: AuthUser): Promise<Event> {
    return this.prisma.event.create({
      data: { ...dto, organiserId: organiser.id },
    });
  }

  async update(
    id: number,
    dto: UpdateEventDto,
    user: AuthUser,
  ): Promise<Event> {
    await this.findOwned(id, user);
    return this.prisma.event.update({ where: { id }, data: dto });
  }

  async remove(id: number, user: AuthUser): Promise<void> {
    await this.findOwned(id, user);
    // onDelete: Cascade in the schema deletes the event's bookings too
    await this.prisma.event.delete({ where: { id } });
  }

  // The role check (RolesGuard) says "organisers may edit events".
  // This check says "but only their own": it needs the data, so it lives here.
  private async findOwned(id: number, user: AuthUser): Promise<Event> {
    const event = await this.findOne(id); // 404 first
    if (event.organiserId !== user.id) {
      throw new ForbiddenException(
        'Only the organiser of this event can change it',
      );
    }
    return event;
  }
}
