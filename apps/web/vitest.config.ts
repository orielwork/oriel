import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    name: "web",
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // jsdom driven through user-event is the slowest suite here, and turbo runs it beside four
    // other packages, so 5s of wall clock buys too little CPU to be a reliable signal.
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
