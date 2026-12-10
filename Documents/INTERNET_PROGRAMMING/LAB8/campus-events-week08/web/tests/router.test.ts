import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryHistory } from "vue-router";
import { createPinia, setActivePinia } from "pinia";
import { makeRouter } from "../src/router";
import { useAuthStore } from "../src/stores/auth";
import { setAuthToken } from "../src/api/http";
import { dara, mockFetch, organiser } from "./helpers";

beforeEach(() => {
  localStorage.clear();
  setAuthToken(null);
  setActivePinia(createPinia());
});

async function loginAs(user: typeof dara | typeof organiser) {
  mockFetch({ "POST /auth/login": { accessToken: "t", user } });
  await useAuthStore().login({ email: user.email, password: "x" });
}

describe("router", () => {
  it("matches the detail route and passes the id", async () => {
    const router = makeRouter(createMemoryHistory());
    await router.push("/events/3");
    expect(router.currentRoute.value.name).toBe("event-detail");
    expect(router.currentRoute.value.params.id).toBe("3");
  });

  it("sends unknown paths to the not-found page", async () => {
    const router = makeRouter(createMemoryHistory());
    await router.push("/nope/at/all");
    expect(router.currentRoute.value.name).toBe("not-found");
    await router.push("/events/abc");
    expect(router.currentRoute.value.name).toBe("not-found");
  });

  it("sends logged-out users to /login, remembering where they wanted to go", async () => {
    const router = makeRouter(createMemoryHistory());
    await router.push("/my-bookings");
    expect(router.currentRoute.value.name).toBe("login");
    expect(router.currentRoute.value.query.redirect).toBe("/my-bookings");
  });

  it("a logged-in student can see My bookings but not /events/new", async () => {
    await loginAs(dara);
    const router = makeRouter(createMemoryHistory());
    await router.push("/my-bookings");
    expect(router.currentRoute.value.name).toBe("my-bookings");
    await router.push("/events/new");
    expect(router.currentRoute.value.name).toBe("events");
    expect(router.currentRoute.value.query.denied).toBe("1");
  });

  it("an organiser can open /events/new", async () => {
    await loginAs(organiser);
    const router = makeRouter(createMemoryHistory());
    await router.push("/events/new");
    expect(router.currentRoute.value.name).toBe("event-new");
  });
});
