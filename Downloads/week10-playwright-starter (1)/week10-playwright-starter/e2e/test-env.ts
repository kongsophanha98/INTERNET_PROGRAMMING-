// Everything the e2e run needs to know, in one place.
// The e2e run uses its own ports and its own database, so it never touches
// your dev servers (3000 and 5173) or your dev data (campus_events).
export const API_PORT = 3100;
export const WEB_PORT = 5174;
export const API_URL = `http://localhost:${API_PORT}`;
export const WEB_URL = `http://localhost:${WEB_PORT}`;

// Change the user and password if your PostgreSQL is not the course's Docker one.
export const DATABASE_URL =
  'postgresql://postgres:postgres@localhost:5432/campus_events_e2e';

// The environment the API runs with during the e2e tests.
export const apiEnv = {
  DATABASE_URL,
  PORT: String(API_PORT),
  WEB_ORIGIN: WEB_URL,
  JWT_SECRET: 'e2e-secret-only-for-the-playwright-tests',
  // The tests log in many times a minute. Production keeps the limit of 5.
  AUTH_RATE_LIMIT: '1000',
};

// The seed accounts (api/prisma/seed-data.ts). The database is reset before every run.
export const users = {
  organiser: { email: 'organiser@example.edu', password: 'organiser-pass', name: 'Sokha (Student Union)' },
  club: { email: 'club@example.edu', password: 'club-pass', name: 'Coding Club' },
  student: { email: 'dara@example.edu', password: 'student-pass', name: 'Dara' },
} as const;

// Where auth.setup.ts saves each logged-in browser state (cookies + localStorage)
export const STATE = {
  organiser: 'playwright/.auth/organiser.json',
  student: 'playwright/.auth/student.json',
} as const;
