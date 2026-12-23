import { beforeEach, describe, expect, it } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useEventsStore } from "../src/stores/events";
import { useBookingsStore } from "../src/stores/bookings";
import { mockFetch, sampleEvents } from "./helpers";

beforeEach(() => setActivePinia(createPinia()));

describe("events store", () => {
  it("fetchAll goes loading -> success and stores the events", async () => {
    mockFetch({ "GET /events": sampleEvents });
    const store = useEventsStore();
    expect(store.status).toBe("idle");
    const p = store.fetchAll();
    expect(store.status).toBe("loading");
    await p;
    expect(store.status).toBe("success");
    expect(store.events).toHaveLength(6);
    expect(store.byId(2)?.title).toBe("Git Workshop");
  });

  it("fetchAll goes to error with the API's message when it fails", async () => {
    mockFetch({ "GET /events": 500 });
    const store = useEventsStore();
    await store.fetchAll();
    expect(store.status).toBe("error");
    expect(store.error).toBe("Error 500");
    expect(store.events).toEqual([]);
  });

  it("fetchOne uses the cache; refresh always calls the API", async () => {
    const calls = mockFetch({ "GET /events/5": sampleEvents[4] });
    const store = useEventsStore();
    expect((await store.fetchOne(5)).title).toBe("Vue in Practice");
    await store.fetchOne(5);
    expect(calls).toHaveLength(1);
    await store.refresh(5);
    expect(calls).toHaveLength(2);
  });

  it("create sends only the form fields (the API refuses booked or organiserId)", async () => {
    const calls = mockFetch({ "POST /events": (b: object) => ({ id: 7, booked: 0, organiserId: 1, ...b }) });
    const store = useEventsStore();
    const { id, booked, organiserId, ...input } = sampleEvents[0]!;
    const created = await store.create(input);
    expect(calls[0]).toMatchObject({ method: "POST", path: "/events" });
    expect(calls[0]!.body).not.toHaveProperty("booked");
    expect(created.id).toBe(7);
    expect(store.events).toHaveLength(1);
  });
});

describe("bookings store", () => {
  const event = sampleEvents[1]!; // Git Workshop: 30 seats, 27 booked

  it("book sends one POST with only the seats, then reloads the event", async () => {
    const calls = mockFetch({
      "POST /events/2/bookings": (b: { seats: number }) => ({ id: 1, eventId: 2, userId: 3, ...b }),
      "GET /events/2": { ...event, booked: 29 },
    });
    const events = useEventsStore();
    events.replace(event);
    const store = useBookingsStore();

    await store.book(event, { seats: 2 });

    expect(calls.map(c => `${c.method} ${c.path}`)).toEqual(["POST /events/2/bookings", "GET /events/2"]);
    expect(calls[0]!.body).toEqual({ seats: 2 });
    expect(events.byId(2)?.booked).toBe(29);
    expect(store.totalSeats).toBe(2);
  });

  it("book refuses more seats than are left, without calling the API", async () => {
    const calls = mockFetch({});
    const store = useBookingsStore();
    await expect(store.book(event, { seats: 4 })).rejects.toThrow("Not enough seats");
    expect(calls).toHaveLength(0);
  });

  it("shows the API's message when the booking is refused", async () => {
    mockFetch({ "POST /events/2/bookings": 409 });
    const store = useBookingsStore();
    await expect(store.book(event, { seats: 1 })).rejects.toThrow("Error 409");
    expect(store.bookings).toEqual([]);
  });

  it("cancel deletes the booking and reloads the event", async () => {
    const calls = mockFetch({
      "GET /bookings": [{ id: 9, eventId: 2, userId: 3, seats: 3, createdAt: "" }],
      "DELETE /bookings/9": {},
      "GET /events/2": { ...event, booked: 24 },
    });
    useEventsStore().replace(event);
    const store = useBookingsStore();
    await store.fetchAll();
    await store.cancel(store.bookings[0]!);
    expect(calls.map(c => `${c.method} ${c.path}`)).toContain("DELETE /bookings/9");
    expect(useEventsStore().byId(2)?.booked).toBe(24);
    expect(store.bookings).toEqual([]);
  });
});
