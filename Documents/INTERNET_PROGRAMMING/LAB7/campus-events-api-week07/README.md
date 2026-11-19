# Campus Events API

A REST API for campus events and seat bookings, built with NestJS, Prisma and PostgreSQL.
Events and bookings are stored in PostgreSQL. Booking a seat runs in a database transaction,
so two students booking the last seat at the same moment can never oversell an event.

## Tech stack

- Node 24 LTS (npm 11)
- NestJS 12 (REST API, validation with class-validator)
- Prisma 7 with the PostgreSQL driver adapter
- PostgreSQL 17 (Docker)
- Vitest (end-to-end tests)

## Data model

```
Event 1 ────< N Booking
```

- **Event**: `id`, `title`, `category` (talk | workshop | social | sport), `startsAt`,
  `location`, `capacity`, `booked`, `description`, `createdAt`
- **Booking**: `id`, `name`, `email`, `seats`, `createdAt`, `eventId`
  (foreign key to Event, `ON DELETE CASCADE`, indexed)

`Event.booked` is a stored counter that is always changed in the same transaction as the booking
that causes it. See `prisma/schema.prisma` for the full schema.

## Getting started

### 1. Install

```bash
npm install                  # also runs prisma generate
```

### 2. Environment

```bash
cp .env.example .env         # Windows PowerShell: copy .env.example .env
```

`.env` must contain:

```dotenv
DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/campus_events?schema=public"
PORT=3000
WEB_ORIGIN=http://localhost:5173
```

`.env.test` points the e2e tests at the separate `campus_events_test` database.
Never commit `.env`.

### 3. Start the database

```bash
docker compose up -d         # PostgreSQL 17 on 127.0.0.1:5432
```

This creates two databases: `campus_events` (development) and `campus_events_test` (tests).

Without Docker, install PostgreSQL yourself, run `CREATE DATABASE campus_events;` and
`CREATE DATABASE campus_events_test;` in psql, and change the user and password in `.env`
and `.env.test`.

### 4. Migrate and seed

```bash
npx prisma migrate dev       # applies prisma/migrations to the database
npx prisma db seed           # inserts six sample events
```

### 5. Run the API

```bash
npm run start:dev            # http://localhost:3000, restarts on file changes
```

Try the requests in `requests.http` (VS Code REST Client extension).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run start:dev` | Start the API in watch mode |
| `npm run build` | Compile the project (must show no errors) |
| `npm run test:e2e` | Run the 17 HTTP tests against `campus_events_test` |
| `npm run lint` | Lint `src/` and `test/` |
| `npm run db:migrate` | `prisma migrate dev` |
| `npm run db:seed` | `prisma db seed` |
| `npm run db:reset` | Drop all data, re-apply migrations, re-seed |
| `npm run db:studio` | Open Prisma Studio to browse data |

## API

Full contract: [docs/api-contract.md](docs/api-contract.md).

| Method | Path | Success | Errors |
| --- | --- | --- | --- |
| GET | `/events?category=&search=` | 200 | 400 |
| GET | `/events/:id` | 200 | 400, 404 |
| POST | `/events` | 201 | 400 |
| PATCH | `/events/:id` | 200 | 400, 404 |
| DELETE | `/events/:id` | 204 | 404 |
| GET | `/bookings` | 200 | |
| POST | `/events/:id/bookings` | 201 | 400, 404, 409 (not enough seats) |
| DELETE | `/bookings/:id` | 204 (seats given back) | 404 |

## How booking stays correct

`POST /events/:id/bookings` runs in one `$transaction`. Instead of reading the event, checking
in JavaScript and then updating, it does the check and the update in a single SQL statement:

```ts
tx.event.updateMany({
  where: { id: eventId, booked: { lte: event.capacity - dto.seats } },
  data: { booked: { increment: dto.seats } },
});
```

If no row is updated, the seats did not fit and the API returns 409. PostgreSQL locks the row
for each update, so concurrent requests cannot both succeed for the last seat.
`DELETE /bookings/:id` deletes the booking and decrements `booked` in one transaction.

## Troubleshooting

**Prisma error P1000 (authentication failed) on Windows**
Another PostgreSQL server (for example a native install) may be listening on port 5432 and
answering instead of Docker. Check with `netstat -ano | findstr :5432`. If two processes
listen, stop the native service in an administrator PowerShell
(`Stop-Service -Name "postgresql-x64-18"`, using the name from `Get-Service *postgres*`),
then run `docker compose down -v` and `docker compose up -d`.
Alternatively map Docker to another port (`'5433:5432'`) and use that port in `.env` and `.env.test`.

**Prisma error P1012 (schema validation)**
Field names are case-sensitive. The `fields: [...]` in a `@relation` must exactly match a
field in the same model (for example `eventId`, not `Eventid`).

**Changed the schema?**
Run `npx prisma migrate dev --name <what-changed>`. Use a new name each time.
`prisma generate` only rebuilds the typed client and does not change the database.