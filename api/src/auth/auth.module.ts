import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { RolesGuard } from './roles.js';
import { jwtOptions } from './jwt-options.js';

// @Global so the events and bookings modules can use the guards
@Global()
@Module({
  imports: [
    // At most 5 login or register attempts per minute from one IP address.
    // Only the routes marked with ThrottlerGuard are limited (see AuthController).
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 5 }]),
    JwtModule.registerAsync({
      // A factory runs when the app starts, with the checked settings
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        jwtOptions({ JWT_SECRET: config.get('JWT_SECRET') }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, RolesGuard],
  exports: [JwtModule, JwtAuthGuard, RolesGuard],
})
export class AuthModule {}
