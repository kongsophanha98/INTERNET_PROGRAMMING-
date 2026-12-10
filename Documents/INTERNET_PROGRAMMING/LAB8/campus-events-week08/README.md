# Week 8 practice: authentication and authorisation

Two folders: `api/` (NestJS, from week 7) and `web/` (Vue, from week 5), now working together.
Requires Node 24 LTS (npm 11) and PostgreSQL (`docker compose up -d` in `api/`).

## 1. Update the database (api/)

```bash
cd api
cp .env.example .env          # then set JWT_SECRET to a long random value
npm install
npx prisma migrate dev --create-only --name add_users
```

Open the new `prisma/migrations/*_add_users/migration.sql`. Prisma warns that the week 7 rows have no
organiser. Add these two lines above `-- CreateEnum`, then apply and seed:

```sql
DELETE FROM "Booking";
DELETE FROM "Event";
```

```bash
npx prisma migrate dev
npx prisma db seed            # 3 users and 6 events
```

Seed accounts: `organiser@example.edu` / `organiser-pass`, `club@example.edu` / `club-pass`,
`dara@example.edu` / `student-pass`.

## 2. The API (api/)

- **B** `src/auth/auth.service.ts` (register, login) and `src/auth/jwt-auth.guard.ts`
- **C** `src/auth/roles.ts`, `src/events/events.controller.ts`, `src/events/events.service.ts`,
  `src/bookings/bookings.service.ts`: who may do what

```bash
npm run test:e2e              # 19 tests
npm run start:dev
```

## 3. The Vue app (web/)

- **D** `src/api/http.ts` (send the token), `src/stores/auth.ts` (login, logout),
  `src/router/index.ts` (requiresAuth)

```bash
cd ../web
npm install
npm test                      # 41 tests
npm run dev                   # http://localhost:5173, with the API running
```

You are done when both test commands pass, both `npm run build` commands show no errors,
and you can log in, book, and see your bookings in the browser.
