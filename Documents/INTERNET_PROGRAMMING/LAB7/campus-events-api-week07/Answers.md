# Week 7 Answers

## 1. Why does Booking have an eventId column but Event has no bookingIds column?

A database column holds one value, so the "many" side of a one-to-many relation stores the link: each booking row has an `eventId` that points to its one event. If Event had a `bookingIds` column it would need a list in a single cell, which breaks the relational model and is hard to keep correct. The "many" side (Booking) holds the foreign key, and Prisma's `bookings Booking[]` on Event is only a virtual field that runs a query through that `eventId`, not a real column.

## 2. Why keep `booked` when COUNT and SUM over bookings could compute it? What must the code do so it never becomes wrong?

Keeping `booked` makes reads fast and simple, because listing events does not need to aggregate the bookings table every time. It also gives the booking transaction a single value to check and update atomically. To keep it correct, every change to bookings must change `booked` in the same transaction: creating a booking increments it, and deleting a booking decrements it. If either write fails, both are rolled back, so the counter and the bookings never disagree.

## 3. What is the difference between `prisma migrate dev` and `prisma generate`? Which one changes the database?

`prisma migrate dev` compares the schema with the migration history, writes a new SQL migration file and runs it, so it changes the database structure. `prisma generate` only rebuilds the typed Prisma Client in `src/generated` from the schema so the code has correct types, and it does not touch the database. Only `migrate dev` changes the database.

## 4. A page lists 20 events with their bookings. One version runs 1 query, another runs 21. Name the problem and show how `include` fixes it.

This is the N+1 query problem: one query loads the 20 events and then one extra query per event loads its bookings, giving 1 + 20 = 21 round trips to the database. Using `include` lets Prisma load the related rows together with the events:

```ts
this.prisma.event.findMany({ include: { bookings: true } });
```

Prisma then fetches all events and all their bookings in a fixed small number of queries, no matter how many events there are.

## 5. Two students book the last seat at the same moment. Why can the read-check-update version sell two seats, and why can the conditional `updateMany` not?

In the read-check-update version, both requests first read the event and both see `booked` below `capacity` (for example 79 of 80). Both pass the JavaScript check, because neither has written yet, and then both run the update, so 81 seats are sold and the capacity is exceeded. The check was made on old data, and the data changed between the read and the write. With the conditional `updateMany`, the condition `booked <= capacity - seats` is part of the same SQL `UPDATE` statement, and PostgreSQL locks the row while it runs. The first request updates the row, and the second request then re-evaluates the condition on the new value, matches 0 rows and gets `count = 0`, so the API returns 409 and only one seat is sold.