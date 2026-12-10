# Campus Events API contract (week 8)

Base URL: `http://localhost:3000`. All bodies are JSON. Errors use Nest's format:
`{ "statusCode": 400, "message": ["..."], "error": "Bad Request" }`.

Routes marked 🔒 need the header `Authorization: Bearer <accessToken>` (401 without a valid one).
Routes marked 🔒 ORGANISER also need that role (403 otherwise).

## Resources

**User**: `id`, `email` (unique, stored lower case), `name` (2–100 chars), `role` (`STUDENT` | `ORGANISER`),
`createdAt`. The password hash is never returned.

**Event**: `id` (int), `title` (3–100 chars), `category` (`talk` | `workshop` | `social` | `sport`),
`startsAt` (ISO 8601), `location` (1–100 chars), `capacity` (int 1–1000), `booked` (int, set by the server),
`description` (≤ 500 chars, optional), `organiserId` (set by the server from the token).

**Booking**: `id` (int), `eventId` (int), `userId` (set by the server from the token), `seats` (int 1–4), `createdAt`.

## Endpoints

| Method | Path | Auth | Body | Success | Errors |
| --- | --- | --- | --- | --- | --- |
| POST | `/auth/register` | | email, password (8–72 chars), name | 201 User (always STUDENT) | 400 (also for a `role` field), 409 email taken, 429 |
| POST | `/auth/login` | | email, password | 200 `{ accessToken, user }` | 400, 401, 429 after 5 attempts a minute |
| GET | `/auth/me` | 🔒 | | 200 User | 401 |
| GET | `/events?category=&search=` | | | 200 Event[] sorted by `startsAt` | 400 bad category |
| GET | `/events/:id` | | | 200 Event | 400, 404 |
| POST | `/events` | 🔒 ORGANISER | title, category, startsAt, location, capacity, description? | 201 Event | 400, 401, 403 |
| PATCH | `/events/:id` | 🔒 ORGANISER, owner | any Event field the client may set | 200 Event | 400, 401, 403 not yours, 404 |
| DELETE | `/events/:id` | 🔒 ORGANISER, owner | | 204 | 401, 403, 404 |
| GET | `/bookings` | 🔒 | | 200 my Booking[] newest first | 401 |
| GET | `/bookings/:id` | 🔒 owner | | 200 Booking | 401, 403 not yours, 404 |
| POST | `/events/:id/bookings` | 🔒 | seats | 201 Booking, event's `booked` increases | 400, 401, 404, 409 not enough seats |
| DELETE | `/bookings/:id` | 🔒 owner | | 204, seats given back | 401, 403 not yours, 404 |

Tokens expire after 1 hour. Every response carries the helmet security headers; unexpected errors return only `{ statusCode: 500, message: "Internal server error" }`. Not in this version (added later): pagination (week 11).
