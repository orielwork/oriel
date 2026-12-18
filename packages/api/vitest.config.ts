import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    name: "api",
    include: ["src/**/*.test.ts"],
  },
});
