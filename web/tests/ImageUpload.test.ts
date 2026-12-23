import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { createMemoryHistory } from "vue-router";
import ImageUpload from "../src/components/ImageUpload.vue";
import { makeRouter } from "../src/router";
import App from "../src/App.vue";
import { setAuthToken } from "../src/api/http";
import { useAuthStore } from "../src/stores/auth";
import { dara, mockFetch, organiser, sampleEvents } from "./helpers";

// jsdom cannot pick a file for us, so set input.files by hand and fire "change"
async function choose(w: ReturnType<typeof mount>, file: File) {
  const input = w.find("input[type=file]");
  Object.defineProperty(input.element, "files", { value: [file], configurable: true });
  await input.trigger("change");
  await flushPromises();
}
const png = (bytes = 100) => new File([new Uint8Array(bytes)], "photo.png", { type: "image/png" });

describe("ImageUpload", () => {
  it("uploads a PNG and says so", async () => {
    const upload = vi.fn().mockResolvedValue({});
    const w = mount(ImageUpload, { props: { upload } });
    const file = png();
    await choose(w, file);
    expect(upload).toHaveBeenCalledWith(file);
    expect(w.find("[role=status]").text()).toBe("Picture saved.");
  });

  it.each([
    [new File(["%PDF"], "cv.pdf", { type: "application/pdf" }), "Choose a PNG, JPEG or WebP picture."],
    [png(2 * 1024 * 1024 + 1), "The picture must be 2 MB or smaller."],
  ])("refuses %s before sending anything", async (file, message) => {
    const upload = vi.fn();
    const w = mount(ImageUpload, { props: { upload } });
    await choose(w, file);
    expect(upload).not.toHaveBeenCalled();
    expect(w.find("[role=alert]").text()).toBe(message);
  });

  it("shows the API's message when the server refuses the file", async () => {
    const upload = vi.fn().mockRejectedValue(new Error("Validation failed (expected type is image/png)"));
    const w = mount(ImageUpload, { props: { upload } });
    await choose(w, png());
    expect(w.find("[role=alert]").text()).toContain("Validation failed");
  });
});

describe("the picture on the event page", () => {
  beforeEach(() => {
    localStorage.clear();
    setAuthToken(null);
  });

  async function openAs(user: typeof dara | typeof organiser) {
    const calls = mockFetch({
      "POST /auth/login": { accessToken: "t0k3n", user },
      "GET /events/1": { ...sampleEvents[0]!, organiserId: 1, imageUrl: "/uploads/a.png" },
      "POST /events/1/image": { ...sampleEvents[0]!, organiserId: 1, imageUrl: "/uploads/b.png" },
    });
    const pinia = createPinia();
    setActivePinia(pinia);
    await useAuthStore().login({ email: user.email, password: "x" });
    const router = makeRouter(createMemoryHistory());
    router.push("/events/1");
    await router.isReady();
    const w = mount(App, { global: { plugins: [pinia, router] } });
    await flushPromises();
    return { w, calls };
  }

  it("a student sees the picture but no upload control", async () => {
    const { w } = await openAs(dara);
    expect(w.find("article img").attributes("src")).toBe("http://localhost:3000/uploads/a.png");
    expect(w.find("input[type=file]").exists()).toBe(false);
  });

  it("the event's organiser uploads a new picture as multipart form data", async () => {
    const { w, calls } = await openAs(organiser);
    await choose(w, png());
    const post = calls.find(c => c.method === "POST" && c.path === "/events/1/image")!;
    expect(post.headers["Content-Type"]).toBeUndefined(); // the browser sets the boundary
    expect(w.find("article img").attributes("src")).toBe("http://localhost:3000/uploads/b.png");
  });
});
