import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createMemoryHistory } from "vue-router";
import { makeRouter } from "../src/router";
import App from "../src/App.vue";
import { setAuthToken } from "../src/api/http";
import { dara, mockFetch, sampleEvents } from "./helpers";

beforeEach(() => {
  localStorage.clear();
  setAuthToken(null);
});

async function mountApp(path = "/") {
  // The router guard reads the auth store, so Pinia must exist before the first navigation
  const pinia = createPinia();
  setActivePinia(pinia);
  const router = makeRouter(createMemoryHistory());
  router.push(path);
  await router.isReady();
  const w = mount(App, { global: { plugins: [pinia, router] } });
  return { w, router };
}

describe("EventsPage (through the whole app)", () => {
  it("shows loading, then the events with links to their detail page", async () => {
    mockFetch({ "GET /events": sampleEvents });
    const { w } = await mountApp();
    expect(w.text()).toContain("Loading...");
    await flushPromises();
    expect(w.findAll("article")).toHaveLength(6);
    expect(w.find("article a").attributes("href")).toBe("/events/1");
  });

  it("filters the list with the search box", async () => {
    mockFetch({ "GET /events": sampleEvents });
    const { w } = await mountApp();
    await flushPromises();
    await w.find("input[type=search]").setValue("lab");
    expect(w.findAll("article")).toHaveLength(2);
  });

  it("shows an error with a retry button that loads again", async () => {
    const routes: Record<string, unknown> = { "GET /events": 503 };
    mockFetch(routes);
    const { w } = await mountApp();
    await flushPromises();
    expect(w.find("[role=alert]").text()).toContain("503");
    routes["GET /events"] = sampleEvents;
    await w.find("[role=alert] button").trigger("click");
    await flushPromises();
    expect(w.findAll("article")).toHaveLength(6);
  });

  it("asks a logged-out user to log in before booking", async () => {
    mockFetch({ "GET /events/2": sampleEvents[1] });
    const { w } = await mountApp("/events/2");
    await flushPromises();
    expect(w.find("form").exists()).toBe(false);
    expect(w.find("article a[href^='/login']").text()).toBe("Log in to book");
  });

  it("logs in, comes back to the event, books a seat and lands on My bookings", async () => {
    const saved: object[] = []; // a tiny fake database for bookings
    const calls = mockFetch({
      "POST /auth/login": { accessToken: "t0k3n", user: dara },
      "GET /events": sampleEvents,
      "GET /events/2": () => ({ ...sampleEvents[1]!, booked: 27 + saved.length }),
      "GET /bookings": () => saved,
      "POST /events/2/bookings": (b: { seats: number }) => {
        saved.push({ id: 1, eventId: 2, userId: 3, createdAt: "", ...b });
        return saved[0];
      },
    });
    const { w, router } = await mountApp("/login?redirect=/events/2");
    await vi.waitFor(() => expect(w.find("input[name=email]").exists()).toBe(true));
    await w.find("input[name=email]").setValue("dara@example.edu");
    await w.find("input[name=password]").setValue("student-pass");
    await w.find("form").trigger("submit");
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe("/events/2"));
    await flushPromises();
    expect(w.text()).toContain("Dara"); // in the header
    expect(w.text()).toContain("3 seats left.");

    await w.find("form").trigger("submit"); // 1 seat
    // the My bookings page is lazy-loaded, so wait for the navigation to finish
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe("my-bookings"));
    await flushPromises();
    expect(w.text()).toContain("My bookings (1)");
    expect(w.text()).toContain("Git Workshop");
    const booking = calls.find(c => c.method === "POST" && c.path === "/events/2/bookings")!;
    expect(booking.headers.Authorization).toBe("Bearer t0k3n");
  });
});
