import { vi } from "vitest";
import type { CampusEvent } from "../src/types";
import events from "./fixtures/events.json";

export const sampleEvents = events as CampusEvent[];

// A fake fetch: `routes` maps "METHOD /path" to a response body, a status code for errors,
// a function of the request body, or a whole Response.
// Every call is recorded so tests can check what the app sent.
export function mockFetch(routes: Record<string, unknown>) {
  const calls: { method: string; path: string; body?: unknown; headers: Record<string, string> }[] = [];
  const fn = vi.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const path = new URL(url).pathname + new URL(url).search;
    const body = typeof init.body === "string" ? JSON.parse(init.body) : init.body;
    calls.push({ method, path, body, headers: (init.headers ?? {}) as Record<string, string> });
    const key = Object.keys(routes).find(k => k === `${method} ${path}` || k === `${method} ${path.split("?")[0]}`);
    if (!key) return new Response("not found", { status: 404, statusText: "Not Found" });
    const value = routes[key];
    // A Response gives full control, e.g. a 409 with the API's own message
    if (value instanceof Response) return value.clone();
    if (typeof value === "number") {
      // The same error shape as NestJS
      return Response.json({ statusCode: value, message: `Error ${value}` }, { status: value, statusText: "Error" });
    }
    if (typeof value === "function") return Response.json(value(body));
    return Response.json(value);
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}

export const dara = { id: 3, email: "dara@example.edu", name: "Dara", role: "STUDENT" as const };
export const organiser = { id: 1, email: "organiser@example.edu", name: "Sokha", role: "ORGANISER" as const };

// The same JSON error body as NestJS, with a status and a message
export function apiError(statusCode: number, message: string): Response {
  return Response.json({ statusCode, message }, { status: statusCode, statusText: "Error" });
}

// GET /events answers with a page since week 11
export function pageOf<T>(items: T[], extra: { total?: number; page?: number; pageSize?: number } = {}) {
  return { items, total: extra.total ?? items.length, page: extra.page ?? 1, pageSize: extra.pageSize ?? 6 };
}
