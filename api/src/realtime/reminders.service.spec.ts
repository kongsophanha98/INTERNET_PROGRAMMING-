import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { RemindersService } from './reminders.service.js';
import { createPrismaMock, type PrismaMock } from '../testing/prisma-mock.js';
import { anEvent } from '../testing/fixtures.js';

describe('RemindersService', () => {
  let service: RemindersService;
  let prisma: PrismaMock;
  const realtime = { notify: vi.fn() };

  beforeEach(async () => {
    prisma = createPrismaMock();
    realtime.notify.mockClear();
    const moduleRef = await Test.createTestingModule({
      providers: [
        RemindersService,
        { provide: PrismaService, useValue: prisma },
        { provide: RealtimeGateway, useValue: realtime },
      ],
    }).compile();
    service = moduleRef.get(RemindersService);
  });

  // The job takes "now" as a parameter, so the test decides what time it is
  const now = new Date('2026-11-03T13:00:00.000Z');

  it('looks for events starting 23 to 24 hours from now', async () => {
    prisma.event.findMany.mockResolvedValue([]);
    await service.sendReminders(now);
    expect(prisma.event.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          startsAt: {
            gt: new Date('2026-11-04T12:00:00.000Z'),
            lte: new Date('2026-11-04T13:00:00.000Z'),
          },
        },
      }),
    );
  });

  it('notifies every student who booked, once each', async () => {
    prisma.event.findMany.mockResolvedValue([
      {
        ...anEvent({ id: 2, title: 'Git Workshop' }),
        bookings: [{ userId: 3 }, { userId: 7 }],
      },
    ]);
    await expect(service.sendReminders(now)).resolves.toBe(2);
    expect(realtime.notify).toHaveBeenCalledWith(3, {
      eventId: 2,
      text: 'Reminder: Git Workshop starts tomorrow',
    });
    expect(realtime.notify).toHaveBeenCalledTimes(2);
  });
});
