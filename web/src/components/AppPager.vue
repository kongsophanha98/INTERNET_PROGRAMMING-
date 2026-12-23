<script setup lang="ts">
defineProps<{ page: number; pageCount: number }>();
defineEmits<{ go: [page: number] }>();
</script>

<template>
  <nav class="pager" aria-label="Pages">
    <button type="button" :disabled="page <= 1" @click="$emit('go', page - 1)">Previous</button>
    <span aria-live="polite">Page {{ page }} of {{ pageCount }}</span>
    <button type="button" :disabled="page >= pageCount" @click="$emit('go', page + 1)">Next</button>
  </nav>
</template>

<style scoped>
.pager { display: flex; gap: 12px; align-items: center; justify-content: center; margin: 24px 0; }
</style>
