import type { Booking, Event, User } from '../generated/prisma/client.js';
import type { AuthUser } from '../auth/auth-user.js';

// Small factories: a test only writes the fields it cares about
export function anEvent(fields: Partial<Event> = {}): Event {
  return {
    id: 2,
    title: 'Git Workshop',
    category: 'workshop',
    startsAt: new Date('2026-11-04T13:30:00.000Z'),
    location: 'Lab 3',
    capacity: 30,
    booked: 27,
    description: '',
    createdAt: new Date('2026-10-01T00:00:00.000Z'),
    organiserId: 1,
    imageUrl: null,
    ...fields,
  };
}

export function aBooking(fields: Partial<Booking> = {}): Booking {
  return {
    id: 10,
    seats: 2,
    createdAt: new Date('2026-10-02T00:00:00.000Z'),
    eventId: 2,
    userId: 3,
    ...fields,
  };
}

export function aUser(fields: Partial<User> = {}): User {
  return {
    id: 3,
    email: 'dara@example.edu',
    name: 'Dara',
    role: 'STUDENT',
    passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$fake',
    createdAt: new Date('2026-10-01T00:00:00.000Z'),
    ...fields,
  };
}

export const dara: AuthUser = {
  id: 3,
  email: 'dara@example.edu',
  role: 'STUDENT',
};
export const organiser: AuthUser = {
  id: 1,
  email: 'organiser@example.edu',
  role: 'ORGANISER',
};
export const club: AuthUser = {
  id: 2,
  email: 'club@example.edu',
  role: 'ORGANISER',
};
