import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { Cron, CronExpression } from '@nestjs/schedule';

const HOUR = 60 * 60 * 1000;

@Injectable()
export class RemindersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async sendReminders(now = new Date()): Promise<number> {
    const from = new Date(now.getTime() + 23 * HOUR);
    const to = new Date(now.getTime() + 24 * HOUR);

    const events = await this.prisma.event.findMany({
      where: {
        startsAt: {
          gt: from,
          lte: to,
        },
      },
      include: {
        bookings: true,
      },
    });

    let sent = 0;
    for (const event of events) {
      for (const booking of event.bookings) {
        this.realtime.notify(booking.userId, {
          eventId: event.id,
          text: `Reminder: ${event.title} starts tomorrow`,
        });
        sent += 1;
      }
    }

    return sent;
  }
}