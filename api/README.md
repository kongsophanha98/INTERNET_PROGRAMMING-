# Campus Events API (week 12)

Week 11 plus real time: a socket.io gateway pushes seat counts to every browser and notifications to one user (`src/realtime/`), and an hourly job (`@nestjs/schedule`) sends reminders the day before an event. Swagger documentation at http://localhost:3000/docs.

```bash
cp .env.example .env         # set JWT_SECRET
docker compose up -d
npm install
npx prisma migrate dev
npx prisma db seed
npm run start:dev            # http://localhost:3000
npm run test:e2e
```

- The API contract is in `docs/api-contract.md`; `requests.http` logs in and calls the protected routes.
- `src/auth/` holds the login code: the service, the JWT guard, the roles guard and `@CurrentUser()`.
