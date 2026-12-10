import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createMemoryHistory } from "vue-router";
import { makeRouter } from "../src/router";
import App from "../src/App.vue";
import { setAuthToken } from "../src/api/http";
import { mockFetch, sampleEvents } from "./helpers";

beforeEach(() => {
  localStorage.clear();
  setAuthToken(null);
});

// Week 9: an organiser writes HTML into the description. Every visitor must see it as text.
describe("XSS in an event description", () => {
  const attack = 'Free pizza!\nBring a friend <img src="x" onerror="window.hacked = true">';

  it("shows the description as text, never as HTML", async () => {
    mockFetch({ "GET /events/1": { ...sampleEvents[0], description: attack } });
    const pinia = createPinia();
    setActivePinia(pinia);
    const router = makeRouter(createMemoryHistory());
    router.push("/events/1");
    await router.isReady();
    const w = mount(App, { global: { plugins: [pinia, router] } });
    await flushPromises();

    const description = w.find("article .description");
    expect(description.text()).toContain('<img src="x"');
    expect(w.find("article img").exists()).toBe(false);
    expect((window as unknown as { hacked?: boolean }).hacked).toBeUndefined();
  });
});
