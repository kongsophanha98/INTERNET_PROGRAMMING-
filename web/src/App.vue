<script setup lang="ts">
import { storeToRefs } from "pinia";
import { useRouter } from "vue-router";
import { useAuthStore } from "./stores/auth";
import { useBookingsStore } from "./stores/bookings";
import NotificationToasts from "./components/NotificationToasts.vue";

const auth = useAuthStore();
const { user, isLoggedIn, isOrganiser } = storeToRefs(auth);
const bookings = useBookingsStore();
const { totalSeats } = storeToRefs(bookings);
const router = useRouter();

function logout() {
  auth.logout();
  bookings.clear();
  router.push("/");
}
</script>

<template>
  <header class="top">
    <nav>
      <RouterLink to="/" class="brand">Campus Events</RouterLink>
      <RouterLink v-if="isLoggedIn" to="/my-bookings">My bookings<span v-if="totalSeats"> ({{ totalSeats }})</span></RouterLink>
      <RouterLink v-if="isOrganiser" to="/events/new">New event</RouterLink>
    </nav>
    <div class="user">
      <template v-if="isLoggedIn">
        <span>{{ user?.name }}</span>
        <button class="secondary" @click="logout">Log out</button>
      </template>
      <RouterLink v-else to="/login">Log in</RouterLink>
    </div>
  </header>
  <main>
    <RouterView />
  </main>
  <NotificationToasts />
</template>

<style scoped>
.top { background: #1b1b1f; color: white; padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
nav { display: flex; gap: 16px; align-items: center; }
nav a, .user a { color: #e5e7eb; text-decoration: none; }
nav a.router-link-exact-active { color: #f7df1e; }
.brand { font-weight: 700; font-size: 1.1rem; }
.user { display: flex; gap: 12px; align-items: center; }
.secondary { background: #374151; }
</style>
