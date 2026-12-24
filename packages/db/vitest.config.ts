import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    name: "db",
    include: ["src/**/*.test.ts"],
    // Two starts racing for one SQLite file wait on each other's write lock through four
    // migrations, which outlasts the 5s default when turbo is testing every package at once.
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
