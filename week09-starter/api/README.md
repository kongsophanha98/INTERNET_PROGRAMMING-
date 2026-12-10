# Campus Events API (week 9)

Week 8 (users, JWT, roles) plus a few "improvements" from another team. Your job this week: find what they broke.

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
