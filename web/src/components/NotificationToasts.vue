<script setup lang="ts">
import { storeToRefs } from "pinia";
import { useNotificationsStore } from "../stores/notifications";

const store = useNotificationsStore();
const { toasts } = storeToRefs(store);
</script>

<template>
  <!-- aria-live: screen readers read a new message out without moving the focus -->
  <div class="toasts" role="status" aria-live="polite">
    <div v-for="t in toasts" :key="t.id" class="toast">
      <RouterLink :to="{ name: 'event-detail', params: { id: t.eventId } }">{{ t.text }}</RouterLink>
      <button type="button" aria-label="Dismiss" @click="store.dismiss(t.id)">×</button>
    </div>
  </div>
</template>

<style scoped>
.toasts { position: fixed; right: 16px; bottom: 16px; display: flex; flex-direction: column; gap: 8px; z-index: 10; }
.toast { background: #1b1b1f; color: white; padding: 10px 14px; border-radius: 8px; display: flex; gap: 12px; align-items: center; box-shadow: 0 4px 12px rgb(0 0 0 / 0.2); }
.toast a { color: #f7df1e; }
.toast button { background: none; border: none; color: white; font-size: 1.2rem; padding: 0 4px; cursor: pointer; }
</style>
