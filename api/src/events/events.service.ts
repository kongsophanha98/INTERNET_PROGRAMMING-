import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ImageStorage } from './image-storage.js';
import type { Event, Prisma } from '../generated/prisma/client.js';
import { CreateEventDto } from './dto/create-event.dto.js';
import { UpdateEventDto } from './dto/update-event.dto.js';
import { ListEventsQuery } from './dto/list-events.query.js';
import type { AuthUser } from '../auth/auth-user.js';
import type { Page } from '../common/page.js';

// Same methods as week 6, but the data now lives in PostgreSQL.
// Every method is async because every call goes over the network to the database.
@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly images: ImageStorage,
  ) {}

  async findAll(query: ListEventsQuery = {}): Promise<Page<Event>> {
    const { sort = 'startsAt', order = 'asc', page = 1, pageSize = 10 } = query;
    const search = query.search?.trim();
    const where: Prisma.EventWhereInput = {
      category: query.category,
      ...(search && {
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { location: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };
    // Two queries in one transaction, so the count matches the rows
    const [items, total] = await this.prisma.$transaction([
      this.prisma.event.findMany({
        where,
        // id as a tie-breaker: without it, two events with the same title
        // could swap places between page 1 and page 2
        orderBy: [{ [sort]: order }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.event.count({ where }),
    ]);
    return { items, total, page, pageSize };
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

  // Week 11: the controller has already checked the type and size of the file
  async setImage(
    id: number,
    file: Express.Multer.File,
    user: AuthUser,
  ): Promise<Event> {
    const event = await this.findOwned(id, user);
    const imageUrl = await this.images.save(file);
    const updated = await this.prisma.event.update({
      where: { id },
      data: { imageUrl },
    });
    if (event.imageUrl) await this.images.remove(event.imageUrl); // the old picture
    return updated;
  }
}
