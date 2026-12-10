import { beforeEach, describe, expect, it } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useAuthStore } from "../src/stores/auth";
import { setAuthToken } from "../src/api/http";
import { eventsApi } from "../src/api/events";
import { dara, mockFetch, organiser } from "./helpers";

beforeEach(() => {
  localStorage.clear();
  setAuthToken(null);
  setActivePinia(createPinia());
});

describe("auth store", () => {
  it("login keeps the token and the user, and saves the token in localStorage", async () => {
    const calls = mockFetch({ "POST /auth/login": { accessToken: "t0k3n", user: dara } });
    const auth = useAuthStore();
    expect(auth.isLoggedIn).toBe(false);
    await auth.login({ email: "dara@example.edu", password: "student-pass" });
    expect(calls[0]!.body).toEqual({ email: "dara@example.edu", password: "student-pass" });
    expect(auth.isLoggedIn).toBe(true);
    expect(auth.isOrganiser).toBe(false);
    expect(auth.user?.name).toBe("Dara");
    expect(localStorage.getItem("campus-events-token")).toBe("t0k3n");
  });

  it("after login every request carries the Authorization header", async () => {
    const calls = mockFetch({
      "POST /auth/login": { accessToken: "t0k3n", user: organiser },
      "GET /events": [],
    });
    await useAuthStore().login({ email: "organiser@example.edu", password: "x" });
    await eventsApi.list();
    expect(calls[1]!.headers.Authorization).toBe("Bearer t0k3n");
  });

  it("a wrong password shows the API's message and stays logged out", async () => {
    mockFetch({ "POST /auth/login": 401 });
    const auth = useAuthStore();
    await expect(auth.login({ email: "dara@example.edu", password: "nope" })).rejects.toThrow("Error 401");
    expect(auth.isLoggedIn).toBe(false);
  });

  it("register creates the account, then logs in", async () => {
    const calls = mockFetch({
      "POST /auth/register": { ...dara, id: 4, name: "Lina" },
      "POST /auth/login": { accessToken: "new", user: { ...dara, id: 4, name: "Lina" } },
    });
    const auth = useAuthStore();
    await auth.register({ name: "Lina", email: "lina@example.edu", password: "a-long-password" });
    expect(calls.map(c => c.path)).toEqual(["/auth/register", "/auth/login"]);
    expect(auth.user?.name).toBe("Lina");
  });

  it("restore asks the API who the saved token belongs to", async () => {
    localStorage.setItem("campus-events-token", "saved");
    const calls = mockFetch({ "GET /auth/me": organiser });
    const auth = useAuthStore();
    await auth.restore();
    expect(calls[0]!.headers.Authorization).toBe("Bearer saved");
    expect(auth.isOrganiser).toBe(true);
  });

  it("an expired token (401) logs the user out", async () => {
    localStorage.setItem("campus-events-token", "expired");
    mockFetch({ "GET /auth/me": 401 });
    const auth = useAuthStore();
    await auth.restore();
    expect(auth.isLoggedIn).toBe(false);
    expect(localStorage.getItem("campus-events-token")).toBeNull();
  });

  it("logout forgets the token", async () => {
    mockFetch({ "POST /auth/login": { accessToken: "t0k3n", user: dara } });
    const auth = useAuthStore();
    await auth.login({ email: "dara@example.edu", password: "x" });
    auth.logout();
    expect(auth.isLoggedIn).toBe(false);
    expect(localStorage.getItem("campus-events-token")).toBeNull();
  });
});
