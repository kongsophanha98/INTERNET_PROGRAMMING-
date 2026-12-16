# Week 10 practice: testing Campus Events

The app is the week 9 solution. This week you add tests, and you add one rule
by writing (or reading) the tests first.

```bash
cd api && npm install && npm test        # 8 pass, 21 todo
npm run test:e2e                         # 33 pass, 2 fail (Part C)
cd ../web && npm install && npm test     # 43 pass, 4 todo
```

## Part A: Unit tests with a fake database (api)

`src/testing/prisma-mock.ts` gives a fake `PrismaService` where every method is a `vi.fn()`.
`src/testing/fixtures.ts` builds events, bookings and users with only the fields you need.

Each `it.todo(...)` in these files is a test to write. Read the finished examples first.

| TODO | File |
| --- | --- |
| A1, A2 | `src/bookings/bookings.service.spec.ts` |
| A3 | `src/events/events.service.spec.ts` |
| A4 | `src/auth/auth.service.spec.ts` |
| A5 | `src/auth/roles.spec.ts` |

For the P2002 test you need a Prisma error:

```ts
new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' })
```

`npm run test:cov` must pass at the end: every service at 90% of lines or more.

## Part B: A component test (web)

`tests/EventDetailPage.test.ts`: TODO B1. `apiError(409, "...")` in `tests/helpers.ts`
makes the fake API answer like NestJS.

## Part C: Test first (api)

Two e2e tests in `test/api.e2e-spec.ts` fail: "one booking per student per event".
They are the specification. Make them pass without changing them:

- **C1** `prisma/schema.prisma`: a unique constraint on `(userId, eventId)`, then
  `npx prisma migrate dev --name one_booking_per_event`.
- **C2** `src/bookings/bookings.service.ts`: catch the error that Prisma throws and answer 409
  `You already booked this event`.

Why does a check like "find a booking first, then create" not pass the double-click test?
