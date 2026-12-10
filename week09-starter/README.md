# Week 9 practice: security audit of Campus Events

Another team "improved" the week 8 app while you were away. The app still works,
and almost all of the old tests pass. But the team made **10 security mistakes**.
Your job is to find each one, prove it with a request, fix it, and make the tests pass.

## Setup

Same database and schema as week 8 (no new migration).

```bash
cd api
cp .env.example .env
docker compose up -d          # or use your own PostgreSQL
npm install                   # helmet and @nestjs/throttler are already in package.json
npx prisma migrate deploy
npx prisma db seed
npm run start:dev
cd ../web && npm install && npm run dev
```

## The tests

```bash
cd api
npm test            # unit tests: 2 fail
npm run test:e2e    # test/security.e2e-spec.ts: 10 fail (and 1 in api.e2e-spec.ts)
cd ../web
npm test            # tests/xss.test.ts: 1 fails
```

Every failing test is named after the attack it checks. Read the test first:
it tells you what the attacker tries and what the API should answer.

## Where to look (one hint per OWASP category)

| Category | Hint |
| --- | --- |
| A01 Broken access control | Two problems. One in a DTO, one in a service method added this week. |
| A02 Cryptographic failures / data exposure | Two problems. One in what `/auth/me` returns, one in how the JWT is configured. |
| A03 Injection | Two problems. One in the API (search), one in the Vue app (the event page). |
| A05 Security misconfiguration | Three problems, all in or near `src/setup.ts`. |
| A07 Authentication failures | Nothing stops someone from trying 10,000 passwords. |

## For each problem, write down (this is what you hand in)

1. **Where**: file and line.
2. **Attack**: the request (or the event description) that shows the problem, and what came back.
3. **Fix**: what you changed and why it works.
4. **Test**: the name of the test that now passes.

Do not delete or change the tests. When all tests pass, try your attack requests again
in `requests.http` and check that they now fail the way they should.

## M3 reminder

Milestone M3 (integrated app: Vue on your real API, with login and roles) is due this week, with a short demo in class. Run the same
10 checks on your own project before you hand it in.
