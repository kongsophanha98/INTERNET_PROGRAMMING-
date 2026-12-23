import { request } from "./http";
import type { Booking, BookingInput } from "../types";

export const bookingsApi = {
  // Only the logged-in user's bookings, newest first
  list: () => request<Booking[]>("/bookings"),
  create: (eventId: number, input: BookingInput) =>
    request<Booking>(`/events/${eventId}/bookings`, { method: "POST", body: JSON.stringify(input) }),
  remove: (id: number) => request<void>(`/bookings/${id}`, { method: "DELETE" }),
};
