import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Role } from '../generated/prisma/client.js';
import type { AuthUser } from './auth-user.js';

// @Roles('ORGANISER') on a route: only users with one of these roles may call it
export const Roles = Reflector.createDecorator<Role[]>();

// Use after JwtAuthGuard, which sets request.user:
//   @UseGuards(JwtAuthGuard, RolesGuard)
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.get(Roles, context.getHandler());
    if (!roles) return true; // no @Roles on this route

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();

    if (!request.user || !roles.includes(request.user.role)) {
      throw new ForbiddenException('You are not allowed to do this');
    }

    return true;
  }
}