# Week 10 practice (Playwright): end-to-end tests for Campus Events

The app is the week 10 solution (`api/` NestJS, `web/` Vue). This week you add `e2e/`:
Playwright tests that click through the real app in a real browser, with the real API and database.
The handout "W10b Practice Handout (Playwright)" has the steps; this file is the summary.

## Set up (once)

Needs Node 22 or 24 and Docker Desktop.

```bash
cd api && cp .env.example .env && docker compose up -d && npm install
cd ../web && npm install
cd ../e2e && npm install
npx playwright install chromium     # the browser Playwright drives
npm test                            # 2 passed, 4 failed (Part F), 19 skipped (your TODOs)
```

`npm test` starts the API on port 3100 and the web app on port 5174 itself, resets the database
`campus_events_e2e`, logs in once as the organiser (`tests/auth.setup.ts`), then runs the tests.
Your dev servers (3000, 5173) and dev data are not touched. Settings: `e2e/test-env.ts`.

| Command (in `e2e/`) | What it does |
| --- | --- |
| `npm test` | All tests, headless |
| `npm run test:ui` | UI mode: run one test, watch each step, pick locators (keeps the servers running) |
| `npx playwright test browse` | Only the files whose name contains `browse` |
| `npx playwright test -g "B1"` | Only the tests whose title contains `B1` |
| `npm run test:headed` | Show the browser |
| `npm run test:debug` | Step through a test line by line |
| `npm run codegen` | Record clicks as code (servers must be running: keep `npm run test:ui` open) |
| `npm run report` | The HTML report of the last run, with traces of failed tests |

## The TODOs

Each `test.fixme(...)` is a test to write: remove `.fixme`, then write the body. The comment in it says
what to check.

| Part | File | Tests |
| --- | --- | --- |
| A Tools | `tests/codegen.spec.ts` | A1 (record with codegen, then clean up) |
| B Locators and assertions | `tests/browse.spec.ts` | B1 to B4 |
| C Login and saved state | `tests/auth.setup.ts`, `tests/login.spec.ts` | C1 to C6 (C5 is in `auth.setup.ts`) |
| D Booking, fixtures, two users | `tests/booking.spec.ts`, `tests/organiser.spec.ts` | D1 to D5 |
| E Network | `tests/network.spec.ts` | E1 to E3 |
| F Fix the broken tests | `tests/flaky.spec.ts` | F1 to F4 (fix the tests, not the app) |

Done when `npm test` shows **25 passed**, and three runs in a row with
`npx playwright test --repeat-each=3 --workers=4` stay green.

Already written for you, read them first:

- `tests/example.spec.ts`: a finished test
- `pages/LoginPage.ts`: a page object for the login page
- `fixtures.ts`: `organiserApi` (calls the API as the organiser) and `createEvent` (a fresh event
  for one test, deleted after it)

Seed accounts: `organiser@example.edu` / `organiser-pass`, `club@example.edu` / `club-pass`,
`dara@example.edu` / `student-pass`.

One change to the API: `AUTH_RATE_LIMIT` in `api/src/auth/auth.module.ts`. The tests log in more than
5 times a minute, so the e2e run raises the week 9 limit to 1000. Production keeps 5.
