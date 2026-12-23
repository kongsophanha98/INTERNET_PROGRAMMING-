import type { Role } from '../generated/prisma/client.js';

// What the guard puts on request.user after checking the token
export interface AuthUser {
  id: number;
  email: string;
  role: Role;
}

// What is inside the JWT. "sub" (subject) is the standard name for the user id.
export interface JwtPayload {
  sub: number;
  email: string;
  role: Role;
}
