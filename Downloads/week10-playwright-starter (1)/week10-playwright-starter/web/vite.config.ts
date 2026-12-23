/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: "jsdom",
    // npm run test:cov, then open coverage/index.html
    coverage: { include: ["src/**/*.{ts,vue}"], exclude: ["src/main.ts"], reporter: ["text", "html"] },
  },
});
