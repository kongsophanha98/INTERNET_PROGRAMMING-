<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import { useRoute, useRouter, type LocationQueryRaw } from "vue-router";
import { useEventsStore } from "../stores/events";
import type { Category, EventQuery, SortField } from "../types";
import EventList from "../components/EventList.vue";
import AppPager from "../components/AppPager.vue";
import StatusMessage from "../components/StatusMessage.vue";

const PAGE_SIZE = 6;
const SORTS: Record<string, { sort: SortField; order: "asc" | "desc"; label: string }> = {
  soonest: { sort: "startsAt", order: "asc", label: "Soonest first" },
  latest: { sort: "startsAt", order: "desc", label: "Latest first" },
  title: { sort: "title", order: "asc", label: "Title A–Z" },
  newest: { sort: "createdAt", order: "desc", label: "Recently added" },
};

const store = useEventsStore();
const { pageEvents, total, page, pageCount, status, error } = storeToRefs(store);
const route = useRoute();
const router = useRouter();

// The URL is the single source of truth for the list: /?search=lab&category=workshop&page=2
// So the back button, a refresh and a shared link all show the same page.
const text = (v: unknown) => (typeof v === "string" ? v : "");
const sortKey = computed(() => (text(route.query.sort) in SORTS ? text(route.query.sort) : "soonest"));
const query = computed<EventQuery>(() => ({
  search: text(route.query.search),
  category: (text(route.query.category) || undefined) as Category | undefined,
  sort: SORTS[sortKey.value]!.sort,
  order: SORTS[sortKey.value]!.order,
  page: Number(route.query.page) || 1,
  pageSize: PAGE_SIZE,
}));
const load = () => store.fetchPage(query.value);
watch(query, load, { immediate: true });

// Changing a filter goes back to page 1; empty values leave the URL
function update(changes: LocationQueryRaw) {
  const next: LocationQueryRaw = { ...route.query, page: undefined, ...changes };
  for (const k of Object.keys(next)) if (next[k] === "" || next[k] === undefined || next[k] === 1) delete next[k];
  router.replace({ query: next });
}

// Wait until the user stops typing for 300 ms before asking the server
const searchText = ref(text(route.query.search));
let timer: ReturnType<typeof setTimeout> | undefined;
watch(searchText, value => {
  clearTimeout(timer);
  timer = setTimeout(() => update({ search: value.trim() }), 300);
});
</script>

<template>
  <h1>Upcoming events</h1>
  <p v-if="route.query.denied" class="notice" role="alert">Only organisers can create events.</p>

  <div class="filters">
    <input v-model="searchText" type="search" placeholder="Search title or location" aria-label="Search" />
    <select :value="query.category ?? ''" aria-label="Category" @change="update({ category: ($event.target as HTMLSelectElement).value })">
      <option value="">All categories</option>
      <option value="talk">Talks</option>
      <option value="workshop">Workshops</option>
      <option value="social">Social</option>
      <option value="sport">Sport</option>
    </select>
    <select :value="sortKey" aria-label="Sort" @change="update({ sort: ($event.target as HTMLSelectElement).value === 'soonest' ? undefined : ($event.target as HTMLSelectElement).value })">
      <option v-for="(s, key) in SORTS" :key="key" :value="key">{{ s.label }}</option>
    </select>
  </div>

  <StatusMessage v-if="status === 'error'" kind="error" :message="error ?? undefined" @retry="load" />
  <StatusMessage v-else-if="status !== 'success'" kind="loading" />
  <p v-else-if="total === 0" class="empty">No events match your search.</p>
  <template v-else>
    <p class="count">{{ total }} event{{ total === 1 ? "" : "s" }}</p>
    <EventList :events="pageEvents" />
    <AppPager v-if="pageCount > 1" :page="page" :page-count="pageCount" @go="p => update({ page: p })" />
  </template>
</template>

<style scoped>
.notice { background: #fff8c5; padding: 8px 12px; border-radius: 6px; }
.filters { display: flex; gap: 8px; flex-wrap: wrap; }
.filters input { flex: 1; min-width: 200px; }
.count { color: #6b7280; }
.empty { padding: 32px; text-align: center; background: white; border-radius: 10px; }
</style>
