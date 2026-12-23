import { Module } from '@nestjs/common';
import { EventsController } from './events.controller.js';
import { EventsService } from './events.service.js';
import { ImageStorage } from './image-storage.js';

@Module({
  controllers: [EventsController],
  providers: [EventsService, ImageStorage],
  exports: [EventsService], // BookingsModule needs it
})
export class EventsModule {}
