@'
# Week 8 — Explain It

## 1. `401` vs. `403` on Campus Events
A request to `GET /auth/me` without a valid Bearer token returns `401 Unauthorized` because the caller's identity cannot be verified. A request by a logged-in `STUDENT` (`dara@example.edu`) to `POST /events` returns `403 Forbidden` because the user is authenticated, but their role lacks permission for that action. In short, `401` means unauthenticated (missing/invalid credentials or token), while `403` means unauthorized for that action or resource.

## 2. Leaked `passwordHash` vs. Unsalted SHA-256
`passwordHash` stores an Argon2id hash containing a random salt, cost parameters, and derived hash bytes. An attacker cannot reverse it or log in with the hash string itself because Argon2 is one-way and computationally tuned to slow down brute-force attempts. With unsalted SHA-256 instead, attackers could use fast GPU hashing, precomputed lookup/rainbow tables, and spot identical passwords across users.

## 3. Tampered JWT Payload (`role` edited to `ORGANISER`)
Because the JWT signature signs the header and payload with `JWT_SECRET`, modifying `role` to `ORGANISER` invalidates the signature unless the attacker knows the secret. In `JwtAuthGuard` (`src/auth/jwt-auth.guard.ts`), `this.jwt.verifyAsync(token)` fails and throws an error (returning `401`), stopping the request before `request.user` is set or `RolesGuard` runs.

## 4. Why the API Must Re-Check Roles Beyond the Vue Guard
Vue router guards run in the client browser and only control navigation and UI rendering, so users can bypass them via browser tools, modified client code, or direct HTTP requests. The NestJS API enforces security on the server using `JwtAuthGuard`, `RolesGuard`, and service ownership checks on every request so unauthorized callers cannot mutate data directly.

## 5. `localStorage` Token vs. `httpOnly` Cookie Under XSS
If an XSS flaw runs JavaScript in the page, malicious scripts can read the token from `localStorage` and send it to an attacker-controlled server while it remains valid. An `httpOnly` cookie cannot be read via JavaScript (`document.cookie`), blocking direct token exfiltration via XSS, though cookie-based sessions require proper `SameSite` and CSRF protections.
'@ | Set-Content -Path ".\week08\ANSWERS.md" -Encoding UTF8