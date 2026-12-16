# Week 10 Answers

## 1. Two bugs a fake `PrismaService` cannot find and the tests that find them
A fake `PrismaService` only returns hardcoded or mocked results, so it cannot catch database-enforced constraints such as a `P2002` unique violation or `onDelete: Cascade` behavior. It also cannot catch HTTP-level issues like missing route guards, broken DTO validation pipes, or wrong status codes and serialization. End-to-end (E2E) tests against a real PostgreSQL database and live NestJS app find these bugs.

## 2. Why E2E tests use their own database, reset before every test, and run one file at a time
Using a separate test database keeps test writes from modifying or wiping development or production data. Resetting state before every test prevents leftover rows from causing order-dependent passes or failures across test cases. Running one file at a time avoids concurrent writes, locks, and deadlocks when multiple test suites hit the same database.

## 3. Why "find first, then create" fails on a double click while a unique constraint works
When two requests arrive at the same time, both can run the lookup before either inserts a row, see no existing booking, and both proceed to create a booking. A composite unique constraint on `(userId, eventId)` in PostgreSQL enforces uniqueness atomically at write time so the second insert is rejected with `P2002`. The service then catches `P2002` and returns a `409` `ConflictException`.

## 4. Does 100% test coverage for a service mean zero bugs?
No—100% coverage only shows every line or branch executed at least once, not that every boundary condition or business rule was checked. For example, a test can cover a seat-availability check using an event with plenty of seats left and still miss an off-by-one comparison bug when booking the exact last seat.

## 5. Why checking what the user sees and what the app sends to the API is better than checking component variables
Asserting on rendered UI output and outbound API requests tests real user behavior and the contract with the backend. Component internal variables are implementation details that can be renamed or restructured during refactoring without changing how the feature works. Testing against user-visible state and API calls keeps tests reliable and tied to actual requirements.