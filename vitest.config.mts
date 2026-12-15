import { defineConfig } from "vitest/config";
import { resolve } from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    setupFiles: ["./tests/check-target.ts"],
    testTimeout: 30000,
    exclude: ["tests/e2e/**", "node_modules/**"],
  },
});
