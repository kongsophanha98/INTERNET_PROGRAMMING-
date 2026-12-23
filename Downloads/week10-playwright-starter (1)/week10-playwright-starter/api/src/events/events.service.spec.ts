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
      await service.findAll({ search: '  Lab ', category: 'workshop' });
      expect(prisma.event.findMany).toHaveBeenCalledWith({
        where: {
          category: 'workshop',
          OR: [
            { title: { contains: 'Lab', mode: 'insensitive' } },
            { location: { contains: 'Lab', mode: 'insensitive' } },
          ],
        },
        orderBy: { startsAt: 'asc' },
      });
    });

    it('an empty search is no search', async () => {
      prisma.event.findMany.mockResolvedValue([]);
      await service.findAll({ search: '   ' });
      const where = prisma.event.findMany.mock.calls[0]![0].where;
      expect(where).not.toHaveProperty('OR');
    });
  });

  it('create sets the organiser from the logged-in user', async () => {
    prisma.event.create.mockResolvedValue(anEvent());
    const dto = {
      title: 'Pitch Night',
      category: 'social' as const,
      startsAt: '2026-12-01T18:00:00.000Z',
      location: 'Hall',
      capacity: 50,
    };
    await service.create(dto, club);
    expect(prisma.event.create).toHaveBeenCalledWith({
      data: { ...dto, organiserId: club.id },
    });
  });

  describe('update and remove: only the event’s own organiser', () => {
    it('the owner may update', async () => {
      prisma.event.findUnique.mockResolvedValue(
        anEvent({ organiserId: organiser.id }),
      );
      prisma.event.update.mockResolvedValue(anEvent({ capacity: 40 }));
      await expect(
        service.update(2, { capacity: 40 }, organiser),
      ).resolves.toMatchObject({
        capacity: 40,
      });
    });

    it('another organiser gets 403 and nothing is written', async () => {
      prisma.event.findUnique.mockResolvedValue(
        anEvent({ organiserId: organiser.id }),
      );
      await expect(service.update(2, { capacity: 40 }, club)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.remove(2, club)).rejects.toThrow(ForbiddenException);
      expect(prisma.event.update).not.toHaveBeenCalled();
      expect(prisma.event.delete).not.toHaveBeenCalled();
    });

    it('a missing event is 404 before any ownership check', async () => {
      prisma.event.findUnique.mockResolvedValue(null);
      await expect(service.remove(99, club)).rejects.toThrow(NotFoundException);
    });
  });
});
