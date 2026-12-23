## Playwright (Parts D–F)

### In Part D you created the events through the API, but booked through the page. Why not do everything through the page? Why not everything through the API?
Creating events through the API keeps test setup fast, deterministic, and independent of form UI changes, while booking through the page verifies the real user journey, auth headers, and UI state updates. Doing everything through the page makes tests slow and brittle, whereas doing everything through the API leaves forms, routing, and client-side validation untested.

### The 47 Vue component tests pass with a fake API. Name one bug that only a Playwright test can find, and say why the component tests miss it.
A real CORS/auth-header mismatch or broken Vite proxy/route guard between the browser, backend, and database can slip past component tests. Component tests mount isolated views against a fake API, so they never exercise real network requests, redirects, or persistence.

### Why is `await expect(page).toHaveURL('/my-bookings')` reliable when `expect(page.url()).toContain('/my-bookings')` is not?
`await expect(page).toHaveURL('/my-bookings')` automatically retries until navigation and client-side routing finish, preventing race conditions. `expect(page.url()).toContain('/my-bookings')` checks a synchronous snapshot immediately, which often catches the previous URL before the redirect completes.

### Your test passes alone and fails when the whole suite runs. Give two possible causes and how you would find which one it is.
Two common causes are **shared database/state mutation** (such as uncleaned bookings or hitting rate limits) and **parallel worker collisions** on the same account or port. You can narrow it down by running with `--workers=1` (to test parallelism/isolation) and checking seed/reset hooks between runs (to test leftover state).

### E2 mocks the booking request. What does that test prove, and what does it not prove?
E2 proves the frontend displays NestJS's `409` conflict message properly and re-enables the Book button so the user can recover. It does not prove that the backend actually enforces seat locking, calculates remaining capacity accurately, or prevents race-condition double bookings under concurrency.