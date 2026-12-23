import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useEventsStore } from "../src/stores/events";
import { useBookingsStore } from "../src/stores/bookings";
import { mockFetch, pageOf, sampleEvents } from "./helpers";

beforeEach(() => setActivePinia(createPinia()));

describe("events store", () => {
  it("fetchPage goes loading -> success, keeps the page's events and the total", async () => {
    const calls = mockFetch({ "GET /events": pageOf(sampleEvents.slice(0, 2), { total: 6, pageSize: 2 }) });
    const store = useEventsStore();
    expect(store.status).toBe("idle");
    const p = store.fetchPage({ search: "", category: "workshop", page: 1, pageSize: 2 });
    expect(store.status).toBe("loading");
    await p;
    expect(calls[0]!.path).toBe("/events?category=workshop&page=1&pageSize=2"); // no empty search=
    expect(store.status).toBe("success");
    expect(store.pageEvents.map(e => e.id)).toEqual([1, 2]);
    expect(store.total).toBe(6);
    expect(store.pageCount).toBe(3);
    expect(store.byId(2)?.title).toBe("Git Workshop"); // also in the cache for the detail page
  });

  it("fetchPage goes to error with the API's message when it fails", async () => {
    mockFetch({ "GET /events": 500 });
    const store = useEventsStore();
    await store.fetchPage({});
    expect(store.status).toBe("error");
    expect(store.error).toBe("Error 500");
    expect(store.pageEvents).toEqual([]);
  });

  it("only the latest request counts, even if an older answer arrives later", async () => {
    // "la" answers slowly, "lab" answers at once
    let releaseSlow!: () => void;
    const slow = new Promise<void>(r => (releaseSlow = r));
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("search=la&")) await slow;
      const items = url.includes("search=lab&") ? [sampleEvents[1]!] : sampleEvents;
      return Response.json(pageOf(items));
    }));
    const store = useEventsStore();
    const first = store.fetchPage({ search: "la", page: 1 });
    await store.fetchPage({ search: "lab", page: 1 });
    releaseSlow();
    await first;
    expect(store.pageEvents.map(e => e.title)).toEqual(["Git Workshop"]);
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
    const { id: _id, booked: _booked, organiserId: _organiserId, imageUrl: _imageUrl, ...input } = sampleEvents[0]!;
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
      "GET /bookings": [{ id: 9, eventId: 2, userId: 3, seats: 3, createdAt: "", event: { id: 2, title: "Git Workshop", startsAt: "" } }],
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
