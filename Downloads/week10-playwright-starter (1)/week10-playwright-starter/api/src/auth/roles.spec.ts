import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Roles, RolesGuard } from './roles.js';
import type { AuthUser } from './auth-user.js';

// A guard is a plain class: give it a fake ExecutionContext and call canActivate
function contextFor(user: AuthUser, handler: () => void): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

class Routes {
  @Roles(['ORGANISER'])
  create() {}

  open() {}
}

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());
  const student: AuthUser = {
    id: 3,
    email: 'dara@example.edu',
    role: 'STUDENT',
  };
  const organiser: AuthUser = {
    id: 1,
    email: 'organiser@example.edu',
    role: 'ORGANISER',
  };

  it('lets an organiser call an @Roles(["ORGANISER"]) route', () => {
    expect(
      guard.canActivate(contextFor(organiser, Routes.prototype.create)),
    ).toBe(true);
  });

  it('refuses a student with 403', () => {
    expect(() =>
      guard.canActivate(contextFor(student, Routes.prototype.create)),
    ).toThrow(ForbiddenException);
  });

  it('a route without @Roles is open to every logged-in user', () => {
    expect(guard.canActivate(contextFor(student, Routes.prototype.open))).toBe(
      true,
    );
  });
});
