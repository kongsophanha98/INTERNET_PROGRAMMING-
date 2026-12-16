import { Test } from '@nestjs/testing';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { EventsService } from './events.service.js';
import { createPrismaMock, type PrismaMock } from '../testing/prisma-mock.js';
import { anEvent, club, organiser } from '../testing/fixtures.js';

describe('EventsService', () => {
  let service: EventsService;
  let prisma: PrismaMock;

  beforeEach(async () => {
    prisma = createPrismaMock();
    const moduleRef = await Test.createTestingModule({
      providers: [EventsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = moduleRef.get(EventsService);
  });

  describe('findAll', () => {
    it('without filters: all events, soonest first', async () => {
      prisma.event.findMany.mockResolvedValue([]);
      await service.findAll();
      expect(prisma.event.findMany).toHaveBeenCalledWith({
        where: { category: undefined },
        orderBy: { startsAt: 'asc' },
      });
    });

    it('search looks in the title and the location, ignoring case and spaces around it', async () => {
      prisma.event.findMany.mockResolvedValue([]);

      await service.findAll({ search: '  lab 3  ' });

      expect(prisma.event.findMany).toHaveBeenCalledWith({
        where: {
          category: undefined,
          OR: [
            { title: { contains: 'lab 3', mode: 'insensitive' } },
            { location: { contains: 'lab 3', mode: 'insensitive' } },
          ],
        },
        orderBy: { startsAt: 'asc' },
      });
    });

    it('an empty search is no search', async () => {
      prisma.event.findMany.mockResolvedValue([]);

      await service.findAll({ search: '   ' });

      expect(prisma.event.findMany).toHaveBeenCalledWith({
        where: { category: undefined },
        orderBy: { startsAt: 'asc' },
      });
    });
  });

  it('create sets the organiser from the logged-in user', async () => {
    const dto = {
      title: 'Robotics Meetup',
      category: 'workshop' as const,
      startsAt: '2026-11-10T09:00:00.000Z',
      location: 'Hall A',
      capacity: 50,
    };
    const created = anEvent({
      title: dto.title,
      category: dto.category,
      startsAt: new Date(dto.startsAt),
      location: dto.location,
      capacity: dto.capacity,
      id: 5,
      organiserId: organiser.id,
    });
    prisma.event.create.mockResolvedValue(created);

    const result = await service.create(dto, organiser);

    expect(prisma.event.create).toHaveBeenCalledWith({
      data: { ...dto, organiserId: organiser.id },
    });
    expect(result).toEqual(created);
  });

  describe('update and remove: only the event’s own organiser', () => {
    it('the owner may update', async () => {
      const existing = anEvent({ id: 2, organiserId: organiser.id });
      const updated = anEvent({
        id: 2,
        organiserId: organiser.id,
        title: 'New Title',
      });
      prisma.event.findUnique.mockResolvedValue(existing);
      prisma.event.update.mockResolvedValue(updated);

      const result = await service.update(2, { title: 'New Title' }, organiser);

      expect(prisma.event.update).toHaveBeenCalledWith({
        where: { id: 2 },
        data: { title: 'New Title' },
      });
      expect(result).toEqual(updated);
    });

    it('another organiser gets 403 and nothing is written', async () => {
      prisma.event.findUnique.mockResolvedValue(
        anEvent({ id: 2, organiserId: organiser.id }),
      );

      await expect(
        service.update(2, { title: 'Hacked' }, club),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.event.update).not.toHaveBeenCalled();

      await expect(service.remove(2, club)).rejects.toThrow(ForbiddenException);
      expect(prisma.event.delete).not.toHaveBeenCalled();
    });

    it('a missing event is 404 before any ownership check', async () => {
      prisma.event.findUnique.mockResolvedValue(null);

      await expect(
        service.update(999, { title: 'Missing' }, organiser),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.event.update).not.toHaveBeenCalled();

      await expect(service.remove(999, organiser)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.event.delete).not.toHaveBeenCalled();
    });
  });
});