import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    name: "worker",
    include: ["src/**/*.test.ts"],
  },
});
