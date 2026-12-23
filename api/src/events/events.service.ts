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
import { ListEventsQueryDto } from './dto/list-events.query.js';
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

  async findAll(
    query: Partial<ListEventsQueryDto> = {},
  ): Promise<Page<Event>> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const sort = query.sort ?? 'startsAt';
    const order = query.order ?? 'asc';
    const skip = (page - 1) * pageSize;

    const search = query.search?.trim();
    const where: Prisma.EventWhereInput = {
      category: query.category as Prisma.EventWhereInput['category'],
      ...(search && {
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { location: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.event.findMany({
        where,
        orderBy: [{ [sort]: order }, { id: 'asc' }],
        skip,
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