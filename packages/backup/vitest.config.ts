import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    name: "backup",
    include: ["src/**/*.test.ts"],
  },
});
