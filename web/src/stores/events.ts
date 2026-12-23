import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { eventsApi } from "../api/events";
import type { CampusEvent, EventInput, EventQuery } from "../types";

export type Status = "idle" | "loading" | "error" | "success";

export const useEventsStore = defineStore("events", () => {
  // Every event we have seen, by any route: the detail page reuses them
  const events = ref<CampusEvent[]>([]);
  // The page the list shows: only ids, the events themselves are in `events`
  const pageIds = ref<number[]>([]);
  const total = ref(0);
  const page = ref(1);
  const pageSize = ref(10);
  const status = ref<Status>("idle");
  const error = ref<string | null>(null);

  const byId = computed(() => (id: number) => events.value.find(e => e.id === id));
  const pageEvents = computed(() =>
    pageIds.value.map(id => byId.value(id)).filter((e): e is CampusEvent => e !== undefined),
  );
  const pageCount = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)));

  // Typing "lab" sends 3 requests. If the answer for "la" arrives after the
  // answer for "lab", we must not show it: only the latest request counts.
  let latest = 0;

  async function fetchPage(query: EventQuery) {
    const mine = ++latest;
    status.value = "loading";
    error.value = null;
    try {
      const result = await eventsApi.list(query);
      if (mine !== latest) return; // a newer request was sent meanwhile
      result.items.forEach(replace);
      pageIds.value = result.items.map(e => e.id);
      total.value = result.total;
      page.value = result.page;
      pageSize.value = result.pageSize;
      status.value = "success";
    } catch (e) {
      if (mine !== latest) return;
      error.value = e instanceof Error ? e.message : "Something went wrong.";
      status.value = "error";
    }
  }

  // Use the cached event if we have it, otherwise ask the API
  async function fetchOne(id: number): Promise<CampusEvent> {
    const cached = byId.value(id);
    if (cached) return cached;
    const e = await eventsApi.get(id);
    replace(e);
    return e;
  }

  async function create(input: EventInput): Promise<CampusEvent> {
    const created = await eventsApi.create(input);
    replace(created);
    return created;
  }

  async function uploadImage(id: number, file: File): Promise<CampusEvent> {
    const updated = await eventsApi.uploadImage(id, file);
    replace(updated);
    return updated;
  }

  function replace(updated: CampusEvent) {
    const i = events.value.findIndex(e => e.id === updated.id);
    if (i === -1) events.value.push(updated);
    else events.value[i] = updated;
  }

  // A "seats" message from the server (week 12). Only events we have are updated;
  // the others will be fetched fresh when someone opens them.
  function applySeats(m: { eventId: number; booked: number }) {
    const event = byId.value(m.eventId);
    if (event) event.booked = m.booked;
  }

  // Always asks the API, skipping the cache: used after a booking changes the seat count
  async function refresh(id: number): Promise<CampusEvent> {
    const e = await eventsApi.get(id);
    replace(e);
    return e;
  }

  return {
    events, pageEvents, total, page, pageSize, pageCount, status, error,
    byId, fetchPage, fetchOne, create, uploadImage, replace, refresh, applySeats,
  };
});
