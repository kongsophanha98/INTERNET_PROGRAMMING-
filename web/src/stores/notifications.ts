import { defineStore } from "pinia";
import { ref } from "vue";

export interface Toast {
  id: number;
  text: string;
  eventId: number;
}

// Messages the server pushed to this user. Each one disappears after a few seconds.
export const useNotificationsStore = defineStore("notifications", () => {
  const toasts = ref<Toast[]>([]);
  let nextId = 1;

  function push(n: { text: string; eventId: number }, ms = 6000) {
    const toast = { id: nextId++, ...n };
    toasts.value.push(toast);
    setTimeout(() => dismiss(toast.id), ms);
  }

  function dismiss(id: number) {
    toasts.value = toasts.value.filter(t => t.id !== id);
  }

  return { toasts, push, dismiss };
});
