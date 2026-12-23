import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { BookingsService } from './bookings.service.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../auth/auth-user.js';

// Every booking route needs a logged-in user, so the guard is on the whole controller
@ApiBearerAuth() // the lock icon in /docs: these routes need a token
@Controller()
@UseGuards(JwtAuthGuard)
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  // Only the current user's bookings
  @Get('bookings')
  findMine(@CurrentUser() user: AuthUser) {
    return this.bookings.findMine(user);
  }

  // One booking. The id is in the URL, so anyone can try other ids:
  // the service checks that the booking belongs to the caller.
  @Get('bookings/:id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.bookings.findOne(id, user);
  }

  @Post('events/:id/bookings')
  create(
    @Param('id', ParseIntPipe) eventId: number,
    @Body() dto: CreateBookingDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.bookings.create(eventId, dto, user);
  }

  @Delete('bookings/:id')
  @HttpCode(204)
  async remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    await this.bookings.remove(id, user);
  }
}
