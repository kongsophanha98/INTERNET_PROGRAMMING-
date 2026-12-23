# Week 12 practice: real time

The app is week 11 plus the real-time plumbing: `@nestjs/websockets`, socket.io, `@nestjs/schedule`,
the gateway class, the socket adapter, the notifications store and the toasts. You write the parts that
send and receive messages.

```bash
cd api && npm install && npm test && npm run test:e2e
cd ../web && npm install && npm test
```

| TODO | File | What |
| --- | --- | --- |
| A1 | `api/src/realtime/realtime.gateway.ts` | `handleConnection`: verify the token, join room `user:<id>` |
| A2 | same file | `seatsChanged` to everyone, `notify` to one user's room |
| B1, B2 | `api/src/bookings/bookings.service.ts` | send the messages after the commit (book and cancel) |
| C1 | `api/src/realtime/reminders.service.ts` | the hourly reminder job |
| D1 | `web/src/realtime.ts` | handle `seats` and `notification` in the browser |

Done when: API 37 unit and 58 e2e tests pass, web 60 tests pass, and with two browsers (one normal,
one private window) a booking by the student updates the organiser's page without a reload.

M4 (feature complete, with tests for your core features) is due at the end of this week.
