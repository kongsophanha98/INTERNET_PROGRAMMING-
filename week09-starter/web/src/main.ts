import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import { makeRouter } from "./router";
import { useAuthStore } from "./stores/auth";
import "./style.css";

const app = createApp(App).use(createPinia());
// Find out who is logged in before the router's first guard runs, then show the app
useAuthStore()
  .restore()
  .finally(() => app.use(makeRouter()).mount("#app"));
