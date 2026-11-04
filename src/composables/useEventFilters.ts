import { computed, ref, type Ref } from "vue";
import type { CampusEvent, Category } from "../types";

export function useEventFilters(events: Ref<CampusEvent[]>) {
  const search = ref("");
  const category = ref<Category | "all">("all");

  const visible = computed(() => {
    const q = search.value.trim().toLowerCase();
    return events.value.filter(e =>
      (category.value === "all" || e.category === category.value) &&
      (q === "" || e.title.toLowerCase().includes(q) || e.location.toLowerCase().includes(q)),
    );
  });

  return { search, category, visible };
}