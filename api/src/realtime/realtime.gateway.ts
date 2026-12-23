import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import type { JwtPayload } from '../auth/auth-user.js';

export interface SeatsMessage {
  eventId: number;
  booked: number;
  capacity: number;
}
export interface Notification {
  text: string;
  eventId: number;
}

@WebSocketGateway()
export class RealtimeGateway implements OnGatewayConnection {
  @WebSocketServer() server?: Server;
  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(private readonly jwt: JwtService) {}

  async handleConnection(client: Socket): Promise<void> {
    const token: unknown = client.handshake.auth?.token;
    if (typeof token !== 'string' || !token) {
      return;
    }
    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(token);
      await client.join(`user:${payload.sub}`);
    } catch {
      this.logger.warn(`Invalid token from ${client.id}`);
    }
  }

  seatsChanged(message: SeatsMessage): void {
    this.server?.emit('seats', message);
  }

  notify(userId: number, notification: Notification): void {
    this.server?.to(`user:${userId}`).emit('notification', notification);
  }
}