# Campus Events API (week 11)

Week 10 plus real-world API features: pagination, sorting and search; picture upload; one error format (with a Prisma exception filter); checked configuration with @nestjs/config; request logging; Swagger documentation at http://localhost:3000/docs.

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
