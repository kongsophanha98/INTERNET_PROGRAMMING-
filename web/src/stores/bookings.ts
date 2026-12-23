import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { bookingsApi } from "../api/bookings";
import { ApiError } from "../api/http";
import { seatsLeft } from "../format";
import type { Booking, BookingInput, CampusEvent } from "../types";
import { useEventsStore } from "./events";

export const useBookingsStore = defineStore("bookings", () => {
  const bookings = ref<Booking[]>([]);
  const loading = ref(false);
  const totalSeats = computed(() => bookings.value.reduce((n, b) => n + b.seats, 0));

  async function fetchAll() {
    loading.value = true;
    try {
      bookings.value = await bookingsApi.list();
    } finally {
      loading.value = false;
    }
  }

  // One request now: the API checks the seats and updates the event in a transaction.
  // Then we fetch the event again to show its new seat count.
  async function book(event: CampusEvent, input: BookingInput): Promise<Booking> {
    if (input.seats > seatsLeft(event)) throw new ApiError(409, "Not enough seats left.");
    const booking = await bookingsApi.create(event.id, input);
    bookings.value.unshift({ ...booking, event: { id: event.id, title: event.title, startsAt: event.startsAt } });
    await useEventsStore().refresh(event.id);
    return booking;
  }

  async function cancel(booking: Booking) {
    await bookingsApi.remove(booking.id);
    bookings.value = bookings.value.filter(b => b.id !== booking.id);
    await useEventsStore().refresh(booking.eventId);
  }

  // After logout, forget the previous user's bookings
  function clear() {
    bookings.value = [];
  }

  return { bookings, loading, totalSeats, fetchAll, book, cancel, clear };
});
