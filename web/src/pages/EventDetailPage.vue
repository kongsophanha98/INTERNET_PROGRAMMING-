<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useEventsStore } from "../stores/events";
import { useBookingsStore } from "../stores/bookings";
import { useAuthStore } from "../stores/auth";
import { formatDate, seatsLeft } from "../format";
import type { BookingInput, CampusEvent } from "../types";
import BookingForm from "../components/BookingForm.vue";
import StatusMessage from "../components/StatusMessage.vue";
import ImageUpload from "../components/ImageUpload.vue";
import { apiUrl } from "../api/http";

// With `props: true` in the route, the :id param arrives as a prop (a string)
const props = defineProps<{ id: string }>();
const router = useRouter();
const route = useRoute();
const auth = useAuthStore();
const events = useEventsStore();
const bookings = useBookingsStore();

const loadError = ref<string | null>(null);
const bookError = ref<string | null>(null);
const pending = ref(false);
const eventId = computed(() => Number(props.id));
// Read from the store so the seat count updates after booking
const event = computed<CampusEvent | undefined>(() => events.byId(eventId.value));
const left = computed(() => (event.value ? seatsLeft(event.value) : 0));
// Only the event's own organiser sees the upload control (the API checks again)
const isOwner = computed(() => !!event.value && auth.user?.id === event.value.organiserId);

async function load() {
  loadError.value = null;
  try {
    await events.fetchOne(eventId.value);
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : "Could not load the event.";
  }
}
// The same component is reused when only the :id changes, so watch it
watch(eventId, load, { immediate: true });

async function onBook(input: BookingInput) {
  if (!event.value) return;
  pending.value = true;
  bookError.value = null;
  try {
    await bookings.book(event.value, input);
    router.push({ name: "my-bookings" });
  } catch (e) {
    bookError.value = e instanceof Error ? e.message : "Booking failed.";
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <RouterLink to="/">&larr; All events</RouterLink>

  <StatusMessage v-if="loadError" kind="error" :message="loadError" @retry="load" />
  <StatusMessage v-else-if="!event" kind="loading" />
  <article v-else class="detail">
    <p class="category">{{ event.category }}</p>
    <img v-if="event.imageUrl" :src="apiUrl(event.imageUrl)" alt="" class="picture" width="800" height="400" />
    <h1>{{ event.title }}</h1>
    <p class="meta">{{ formatDate(event.startsAt) }} · {{ event.location }}</p>
    <!-- {{ }} always shows text, never HTML. pre-line keeps the organiser's line breaks
         without v-html, so a description like <img onerror=...> cannot run code (XSS). -->
    <p class="description">{{ event.description }}</p>

    <h2>Book</h2>
    <p v-if="left === 0" class="badge">This event is full.</p>
    <p v-else-if="!auth.isLoggedIn">
      {{ left }} seat{{ left === 1 ? "" : "s" }} left.
      <RouterLink :to="{ name: 'login', query: { redirect: route.fullPath } }">Log in to book</RouterLink>
    </p>
    <template v-else>
      <p>{{ left }} seat{{ left === 1 ? "" : "s" }} left.</p>
      <p v-if="bookError" class="error" role="alert">{{ bookError }}</p>
      <BookingForm :seats-left="left" :pending="pending" @submit="onBook" />
    </template>

    <ImageUpload v-if="isOwner" :upload="file => events.uploadImage(event!.id, file)" />
  </article>
</template>

<style scoped>
.detail { background: white; border-radius: 10px; padding: 24px; margin-top: 12px; }
.category { text-transform: uppercase; font-size: 0.75rem; color: #3178c6; margin: 0; }
h1 { margin: 4px 0; }
.meta { color: #6b7280; }
.picture { width: 100%; height: auto; aspect-ratio: 2 / 1; object-fit: cover; border-radius: 8px; }
.description { white-space: pre-line; }
.error, .badge { color: #d73a49; font-weight: 600; }
</style>
