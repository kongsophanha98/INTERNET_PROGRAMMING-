<script setup lang="ts">
import { ref } from "vue";

// The same limits as the API. Checking here gives a quick message;
// the API still checks, because anyone can skip this page and call it directly.
const TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_BYTES = 2 * 1024 * 1024;

const props = defineProps<{ upload: (file: File) => Promise<unknown> }>();
const error = ref<string | null>(null);
const pending = ref(false);
const done = ref(false);

async function onChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  error.value = null;
  done.value = false;
  if (!file) return;
  if (!TYPES.includes(file.type)) {
    error.value = "Choose a PNG, JPEG or WebP picture.";
  } else if (file.size > MAX_BYTES) {
    error.value = "The picture must be 2 MB or smaller.";
  } else {
    pending.value = true;
    try {
      await props.upload(file);
      done.value = true;
    } catch (err) {
      error.value = err instanceof Error ? err.message : "Upload failed.";
    } finally {
      pending.value = false;
    }
  }
  input.value = ""; // so choosing the same file again fires change again
}
</script>

<template>
  <div class="upload">
    <label>
      Event picture (PNG, JPEG or WebP, up to 2 MB)
      <input type="file" name="image" accept="image/png,image/jpeg,image/webp" :disabled="pending" @change="onChange" />
    </label>
    <p v-if="pending">Uploading...</p>
    <p v-if="done" class="ok" role="status">Picture saved.</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.upload { border-top: 1px solid #e5e7eb; margin-top: 16px; padding-top: 16px; }
.ok { color: #2da44e; }
.error { color: #d73a49; font-weight: 600; }
</style>
