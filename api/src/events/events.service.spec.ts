import { Test } from '@nestjs/testing';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { EventsService } from './events.service.js';
import { ImageStorage } from './image-storage.js';
import { createPrismaMock, type PrismaMock } from '../testing/prisma-mock.js';
import { anEvent, club, organiser } from '../testing/fixtures.js';

describe('EventsService', () => {
  let service: EventsService;
  let prisma: PrismaMock;
  const images = {
    save: vi.fn().mockResolvedValue('/uploads/new.png'),
    remove: vi.fn(),
  };

  beforeEach(async () => {
    prisma = createPrismaMock();
    const moduleRef = await Test.createTestingModule({
      providers: [
        EventsService,
        { provide: PrismaService, useValue: prisma },
        { provide: ImageStorage, useValue: images },
      ],
    }).compile();
    service = moduleRef.get(EventsService);
  });

  describe('findAll', () => {
    beforeEach(() => {
      prisma.event.findMany.mockResolvedValue([anEvent()]);
      prisma.event.count.mockResolvedValue(6);
    });

    it('without filters: page 1 of 10, soonest first, with the total', async () => {
      const page = await service.findAll();
      expect(page).toEqual({
        items: [anEvent()],
        total: 6,
        page: 1,
        pageSize: 10,
      });
      expect(prisma.event.findMany).toHaveBeenCalledWith({
        where: { category: undefined },
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
        skip: 0,
        take: 10,
      });
    });

    it('page 3 of 4 skips the first 8 rows; count uses the same filter', async () => {
      await service.findAll({
        page: 3,
        pageSize: 4,
        sort: 'title',
        order: 'desc',
      });
      expect(prisma.event.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ title: 'desc' }, { id: 'asc' }],
          skip: 8,
          take: 4,
        }),
      );
      expect(prisma.event.count).toHaveBeenCalledWith({
        where: { category: undefined },
      });
    });

    it('search looks in the title and the location, ignoring case and spaces around it', async () => {
      await service.findAll({ search: '  Lab ', category: 'workshop' });
      const where = {
        category: 'workshop',
        OR: [
          { title: { contains: 'Lab', mode: 'insensitive' } },
          { location: { contains: 'Lab', mode: 'insensitive' } },
        ],
      };
      expect(prisma.event.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where }),
      );
      expect(prisma.event.count).toHaveBeenCalledWith({ where });
    });

    it('an empty search is no search', async () => {
      await service.findAll({ search: '   ' });
      const where = prisma.event.findMany.mock.calls[0]![0].where;
      expect(where).not.toHaveProperty('OR');
    });
  });

  describe('setImage', () => {
    const file = {
      mimetype: 'image/png',
      buffer: Buffer.from('png'),
    } as Express.Multer.File;

    it('saves the file, stores its url and deletes the old picture', async () => {
      prisma.event.findUnique.mockResolvedValue(
        anEvent({ imageUrl: '/uploads/old.png' }),
      );
      prisma.event.update.mockResolvedValue(
        anEvent({ imageUrl: '/uploads/new.png' }),
      );
      await service.setImage(2, file, organiser);
      expect(images.save).toHaveBeenCalledWith(file);
      expect(prisma.event.update).toHaveBeenCalledWith({
        where: { id: 2 },
        data: { imageUrl: '/uploads/new.png' },
      });
      expect(images.remove).toHaveBeenCalledWith('/uploads/old.png');
    });

    it('another organiser gets 403 and no file is saved', async () => {
      images.save.mockClear();
      prisma.event.findUnique.mockResolvedValue(
        anEvent({ organiserId: organiser.id }),
      );
      await expect(service.setImage(2, file, club)).rejects.toThrow(
        ForbiddenException,
      );
      expect(images.save).not.toHaveBeenCalled();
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
