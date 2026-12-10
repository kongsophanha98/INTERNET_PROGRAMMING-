import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  Ip,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { CurrentUser } from './current-user.decorator.js';
import type { AuthUser } from './auth-user.js';

const LOGIN_WINDOW_MS = 60_000;
const MAX_LOGIN_ATTEMPTS = 5;

@Controller('auth')
export class AuthController {
  private readonly loginAttempts = new Map<string, number[]>();

  constructor(private readonly auth: AuthService) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto, @Ip() ip: string) {
    const now = Date.now();
    const key = `${ip ?? 'unknown'}:${dto.email.toLowerCase()}`;
    const recent = (this.loginAttempts.get(key) ?? []).filter(
      (ts) => now - ts < LOGIN_WINDOW_MS,
    );

    if (recent.length >= MAX_LOGIN_ATTEMPTS) {
      throw new HttpException(
        { statusCode: 429, message: 'Too many login attempts' },
        429,
      );
    }

    recent.push(now);
    this.loginAttempts.set(key, recent);

    return this.auth.login(dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }
}