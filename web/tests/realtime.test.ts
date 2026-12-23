import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { nextTick } from "vue";
import { startRealtime, type RealtimeSocket } from "../src/realtime";
import { useEventsStore } from "../src/stores/events";
import { useAuthStore } from "../src/stores/auth";
import { useNotificationsStore } from "../src/stores/notifications";
import { setAuthToken } from "../src/api/http";
import { dara, mockFetch, sampleEvents } from "./helpers";

// A fake socket: the test plays the server by calling emit()
class FakeSocket implements RealtimeSocket {
  handlers = new Map<string, (m: never) => void>();
  disconnected = false;
  constructor(public token: string | null) {}
  on(type: string, handler: (m: never) => void) {
    this.handlers.set(type, handler);
    return this as never;
  }
  disconnect() {
    this.disconnected = true;
    return this as never;
  }
  emit(type: string, message: unknown) {
    this.handlers.get(type)?.(message as never);
  }
}

let sockets: FakeSocket[];
let stop: () => void;

beforeEach(() => {
  localStorage.clear();
  setAuthToken(null);
  setActivePinia(createPinia());
  sockets = [];
  stop = startRealtime(token => {
    const s = new FakeSocket(token);
    sockets.push(s);
    return s;
  });
});
afterEach(() => stop());

describe("realtime", () => {
  it("connects at once, without a token when logged out", () => {
    expect(sockets).toHaveLength(1);
    expect(sockets[0]!.token).toBeNull();
  });

  it("a 'seats' message updates the event everywhere it is shown", () => {
    const events = useEventsStore();
    events.replace(sampleEvents[1]!); // Git Workshop, 27 booked
    sockets[0]!.emit("seats", { eventId: 2, booked: 30, capacity: 30 });
    expect(events.byId(2)?.booked).toBe(30);
    // An event we never loaded is simply ignored
    sockets[0]!.emit("seats", { eventId: 99, booked: 1, capacity: 5 });
    expect(events.byId(99)).toBeUndefined();
  });

  it("logging in reconnects with the token, logging out without it", async () => {
    mockFetch({ "POST /auth/login": { accessToken: "t0k3n", user: dara } });
    const auth = useAuthStore();
    await auth.login({ email: dara.email, password: "x" });
    await nextTick();
    expect(sockets).toHaveLength(2);
    expect(sockets[0]!.disconnected).toBe(true);
    expect(sockets[1]!.token).toBe("t0k3n");

    auth.logout();
    await nextTick();
    expect(sockets[2]!.token).toBeNull();
  });

  it("a notification shows as a toast that goes away by itself", () => {
    vi.useFakeTimers();
    const notifications = useNotificationsStore();
    sockets[0]!.emit("notification", { eventId: 2, text: "dara@example.edu booked 2 seat(s) for Git Workshop" });
    expect(notifications.toasts.map(t => t.text)).toEqual(["dara@example.edu booked 2 seat(s) for Git Workshop"]);
    vi.advanceTimersByTime(6000);
    expect(notifications.toasts).toEqual([]);
    vi.useRealTimers();
  });
});
