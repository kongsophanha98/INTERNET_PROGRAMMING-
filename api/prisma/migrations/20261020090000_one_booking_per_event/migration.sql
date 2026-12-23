-- DropIndex
DROP INDEX "Booking_userId_idx";

-- CreateIndex
CREATE UNIQUE INDEX "Booking_userId_eventId_key" ON "Booking"("userId", "eventId");

