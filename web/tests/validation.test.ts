import { describe, expect, it } from "vitest";
import { hasErrors, validateBooking, validateEvent, validateLogin, validateRegister } from "../src/validation";
import type { EventInput } from "../src/types";

describe("validateBooking", () => {
  const ok = { seats: 2 };

  it("accepts a valid booking", () => {
    expect(validateBooking(ok, 10)).toEqual({});
  });
  it("requires between 1 and 4 seats", () => {
    expect(validateBooking({ ...ok, seats: 0 }, 10).seats).toBe("Book at least 1 seat.");
    expect(validateBooking({ ...ok, seats: 5 }, 10).seats).toBe("You can book at most 4 seats.");
    expect(validateBooking({ ...ok, seats: 1.5 }, 10).seats).toBeDefined();
  });
  it("cannot book more seats than are left", () => {
    expect(validateBooking({ ...ok, seats: 2 }, 1).seats).toBe("You can book at most 1 seat.");
  });
});

describe("validateLogin and validateRegister", () => {
  const ok = { name: "Lina", email: "lina@example.edu", password: "a-long-password" };

  it("accepts valid input", () => {
    expect(validateLogin(ok)).toEqual({});
    expect(validateRegister(ok)).toEqual({});
  });
  it("login needs an email and a password", () => {
    expect(validateLogin({ email: "lina@", password: "" })).toEqual({
      email: "Enter a valid email address.",
      password: "Enter your password.",
    });
  });
  it("register needs a name and a password of 8 to 72 characters, like the API", () => {
    expect(validateRegister({ ...ok, name: "L" }).name).toBeDefined();
    expect(validateRegister({ ...ok, password: "short" }).password).toBe("Use at least 8 characters.");
    expect(validateRegister({ ...ok, password: "x".repeat(73) }).password).toBe("Use at most 72 characters.");
  });
});

describe("validateEvent", () => {
  const now = new Date("2026-10-01T00:00:00Z");
  const ok: EventInput = {
    title: "Pitch Night", category: "social", startsAt: "2026-11-20T18:00:00.000Z",
    location: "Hall", capacity: 50, description: "",
  };

  it("accepts a valid event", () => {
    expect(validateEvent(ok, now)).toEqual({});
  });
  it("rejects a short title, empty location and bad capacity", () => {
    const errors = validateEvent({ ...ok, title: "Hi", location: " ", capacity: 0 }, now);
    expect(Object.keys(errors).sort()).toEqual(["capacity", "location", "title"]);
  });
  it("requires a date in the future", () => {
    expect(validateEvent({ ...ok, startsAt: "" }, now).startsAt).toBe("Choose a date and time.");
    expect(validateEvent({ ...ok, startsAt: "2026-09-01T10:00:00Z" }, now).startsAt).toBe("The event must be in the future.");
  });
  it("hasErrors tells whether an errors object is empty", () => {
    expect(hasErrors({})).toBe(false);
    expect(hasErrors({ title: "x" })).toBe(true);
  });
});
