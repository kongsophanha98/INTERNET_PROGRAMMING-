import { request } from "./http";
import type { CampusEvent, EventInput } from "../types";

// The NestJS API sorts by date itself and refuses fields it does not know (like json-server's _sort)
export const eventsApi = {
  list: () => request<CampusEvent[]>("/events"),
  get: (id: number) => request<CampusEvent>(`/events/${id}`),
  create: (input: EventInput) =>
    request<CampusEvent>("/events", { method: "POST", body: JSON.stringify(input) }),
};
