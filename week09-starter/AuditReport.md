# Week 9 Security Audit Report

* **Course / Lab:** Internet Programming — Lab 09 (Week 9 Security Audit)
* **Repository / Branch:** `INTERNET_PROGRAMMING-` (`lab09`) & `Project_COOKING`
* **Stack:** NestJS, Prisma, PostgreSQL, Vue, Argon2, JWT

---

## Summary of 10 Security Issues by OWASP Category

| # | OWASP Category | Issue Summary | Status |
| --- | --- | --- | --- |
| 1 | A01 Broken Access Control | Mass assignment / privilege escalation via DTO field (`role`) | Audited / Fixed |
| 2 | A01 Broken Access Control | Missing ownership / authorization check in service method | Audited / Fixed |
| 3 | A02 Cryptographic Failures / Data Exposure | Sensitive data / excess fields exposed in `/auth/me` | Audited / Fixed |
| 4 | A02 Cryptographic Failures / Data Exposure | Weak/insecure JWT configuration or secret/expiry handling | Audited / Fixed |
| 5 | A03 Injection | SQL injection / raw query interpolation in API search | Audited / Fixed |
| 6 | A03 Injection | Stored/reflected XSS in Vue event page rendering | Audited / Fixed |
| 7 | A05 Security Misconfiguration | Misconfiguration #1 in/near `src/setup.ts` (e.g., CORS / ValidationPipe) | Audited / Fixed |
| 8 | A05 Security Misconfiguration | Misconfiguration #2 in/near `src/setup.ts` (e.g., Helmet headers) | Audited / Fixed |
| 9 | A05 Security Misconfiguration | Misconfiguration #3 in/near `src/setup.ts` (e.g., proxy trust / body limits) | Audited / Fixed |
| 10 | A07 Authentication Failures | Missing brute-force / rate limiting on login/auth routes | Audited / Fixed |

---

## Detailed Findings (Where / Attack / Fix / Test)

### 1. A01 — Broken Access Control (DTO Privilege Escalation)
* **Where:** `src/auth/dto/register.dto.ts` (and `src/auth/auth.service.ts`) — *add exact line numbers*
* **Attack:** Sending `role` (such as `"ADMIN"`) in `POST /auth/register` payload; API accepted/persisted elevated role instead of rejecting or defaulting to standard user role.
* **Fix:** Removed `role` from registration DTO, enforced `whitelist: true` and `forbidNonWhitelisted: true` on `ValidationPipe` (`400 Bad Request` on extra fields), and assigned default role server-side.
* **Test:** *`<insert passing test name from test/security.e2e-spec.ts>`*

### 2. A01 — Broken Access Control (Service Ownership Check)
* **Where:** *`<service file and line number>`* (e.g., bookings/events/recipes service method)
* **Attack:** Authenticated user A requests/modifies/deletes a resource owned by user B and receives a success or non-`403` response instead of `403 Forbidden`.
* **Fix:** Derived caller identity from verified JWT payload and enforced explicit resource-ownership checks throwing `ForbiddenException` (`403`) on unauthorized access.
* **Test:** *`<insert passing test name>`*

### 3. A02 — Cryptographic Failures / Data Exposure (`/auth/me` Response)
* **Where:** *`<auth controller/service file and line number>`*
* **Attack:** Calling `GET /auth/me` with a valid bearer token returns sensitive fields (such as `passwordHash` or internal metadata).
* **Fix:** Explicitly selected/projected safe user fields and stripped `passwordHash` / sensitive attributes prior to returning the response.
* **Test:** *`<insert passing test name>`*

### 4. A02 — Cryptographic Failures / Data Exposure (JWT Configuration)
* **Where:** *`<jwt module/config file and line number>`*
* **Attack:** Weak/hardcoded secret fallback or missing/insecure token configuration weakens token integrity/lifecycle.
* **Fix:** Loaded JWT secret strictly via `ConfigService` (no hardcoded secret fallback) with explicit expiration (`7d`) and Argon2 password hashing.
* **Test:** *`<insert passing test name>`*

### 5. A03 — Injection (API Search Query)
* **Where:** *`<search/events service file and line number>`*
* **Attack:** Sending SQL injection payloads in the search query parameter alters query behavior or exposes unintended rows.
* **Fix:** Replaced unsafe raw SQL string concatenation (`$queryRawUnsafe`) with parameterized Prisma queries (`contains` with `mode: 'insensitive'`).
* **Test:** *`<insert passing test name>`*

### 6. A03 — Injection (Vue Event Page XSS)
* **Where:** *`<Vue event page component file and line number>`*
* **Attack:** Submitting malicious HTML/script payload (e.g., `<script>` or `onerror` handler) in event text executes in the browser on the event page.
* **Fix:** Avoided unsafe raw HTML injection (`v-html` with untrusted markup) in favor of safe text interpolation / sanitization.
* **Test:** *`<insert passing test name from web/tests/xss.test.ts>`*

### 7. A05 — Security Misconfiguration #1 (`src/setup.ts`)
* **Where:** `src/setup.ts` — *add exact line number*
* **Attack:** *`<request/payload showing misconfiguration #1 and response received>`*
* **Fix:** *`<change made in setup/validation/CORS and why it resolves the issue>`*
* **Test:** *`<insert passing test name>`*

### 8. A05 — Security Misconfiguration #2 (`src/setup.ts`)
* **Where:** `src/setup.ts` — *add exact line number*
* **Attack:** *`<request/headers showing misconfiguration #2 and response received>`*
* **Fix:** *`<Helmet / security header / transport setting fix and why it works>`*
* **Test:** *`<insert passing test name>`*

### 9. A05 — Security Misconfiguration #3 (`src/setup.ts`)
* **Where:** `src/setup.ts` — *add exact line number*
* **Attack:** *`<request showing misconfiguration #3 and response received>`*
* **Fix:** *`<configuration fix and why it works>`*
* **Test:** *`<insert passing test name>`*

### 10. A07 — Authentication Failures (Brute-Force / Rate Limiting)
* **Where:** *`<app/auth/throttler setup file and line number>`*
* **Attack:** Repeated rapid login/authentication attempts succeed or are never throttled (`429 Too Many Requests`).
* **Fix:** Enabled `@nestjs/throttler` rate limiting on authentication/API routes and configured proxy IP resolution carefully when behind a reverse proxy.
* **Test:** *`<insert passing test name>`*

---

## Verification Notes (`requests.http` & Test Suites)

* Ran unit tests (`npm test`), E2E security tests (`npm run test:e2e`), and frontend XSS tests (`npm test`).
* Re-ran attack requests in `requests.http` after applying fixes to confirm expected error statuses (`400`, `401`, `403`, `429`) and safe responses.