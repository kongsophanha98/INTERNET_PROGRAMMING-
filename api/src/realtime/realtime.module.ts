import { Global, Module } from '@nestjs/common';
import { RealtimeGateway } from './realtime.gateway.js';
import { RemindersService } from './reminders.service.js';

// @Global: the bookings service sends messages through the gateway
@Global()
@Module({
  providers: [RealtimeGateway, RemindersService],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
