# Campus Events API (week 10)

Week 9 plus tests: unit tests with a fake PrismaService, e2e tests against a test database, coverage, and one rule written test-first (one booking per student per event).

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
