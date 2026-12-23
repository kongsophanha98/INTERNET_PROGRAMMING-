import type { BookingInput, Credentials, EventInput, FormErrors, RegisterInput } from "./types";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MAX_SEATS_PER_BOOKING = 4;

export function validateBooking(form: BookingInput, seatsLeft: number): FormErrors<BookingInput> {
  const errors: FormErrors<BookingInput> = {};
  const max = Math.min(MAX_SEATS_PER_BOOKING, seatsLeft);
  if (!Number.isInteger(form.seats) || form.seats < 1) errors.seats = "Book at least 1 seat.";
  else if (form.seats > max) errors.seats = `You can book at most ${max} seat${max === 1 ? "" : "s"}.`;
  return errors;
}

export function validateEvent(form: EventInput, now = new Date()): FormErrors<EventInput> {
  const errors: FormErrors<EventInput> = {};
  if (form.title.trim().length < 3) errors.title = "Title must be at least 3 characters.";
  if (form.location.trim() === "") errors.location = "Location is required.";
  const starts = new Date(form.startsAt);
  if (form.startsAt === "" || Number.isNaN(starts.getTime())) errors.startsAt = "Choose a date and time.";
  else if (starts <= now) errors.startsAt = "The event must be in the future.";
  if (!Number.isInteger(form.capacity) || form.capacity < 1) errors.capacity = "Capacity must be a whole number of at least 1.";
  else if (form.capacity > 1000) errors.capacity = "Capacity cannot exceed 1000.";
  if (form.description.length > 500) errors.description = "Keep the description under 500 characters.";
  return errors;
}

// The same rules as RegisterDto and LoginDto in the API
export function validateLogin(form: Credentials): FormErrors<Credentials> {
  const errors: FormErrors<Credentials> = {};
  if (!EMAIL.test(form.email.trim())) errors.email = "Enter a valid email address.";
  if (form.password === "") errors.password = "Enter your password.";
  return errors;
}

export function validateRegister(form: RegisterInput): FormErrors<RegisterInput> {
  const errors: FormErrors<RegisterInput> = validateLogin(form);
  if (form.name.trim().length < 2) errors.name = "Enter your name (at least 2 characters).";
  if (form.password.length < 8) errors.password = "Use at least 8 characters.";
  else if (form.password.length > 72) errors.password = "Use at most 72 characters.";
  return errors;
}

export const hasErrors = (errors: object) => Object.keys(errors).length > 0;
