<script setup lang="ts">
import type { CampusEvent } from "../types";
import EventCard from "./EventCard.vue";

// Only shows the events it is given: searching and paging happen on the server (week 11)
defineProps<{ events: CampusEvent[] }>();
</script>

<template>
  <div class="grid">
    <EventCard v-for="e in events" :key="e.id" :event="e" />
  </div>
</template>

<style scoped>
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px; }
</style>
