import { defineConfig, devices } from "@playwright/test";

process.loadEnvFile(".env.local");
if (
  process.env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54321" ||
  process.env.NEXT_PUBLIC_APP_URL !== "http://localhost:3196" ||
  process.env.MP_PLATFORM_ACCESS_TOKEN ||
  process.env.MP_CLIENT_SECRET
) {
  throw new Error(
    "Playwright requiere el entorno aislado de tests/staging/env.mjs",
  );
}

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 45_000,
  retries: 0,
  // Single worker: serialises all tests against the dev server so it never
  // gets overloaded and login timeouts become a non-issue.
  workers: 1,
  reporter: [["list"]],
  // Contadores de S2 (rate_limit_hits) que dejan los tests
  globalTeardown: "./tests/e2e/setup/teardown.ts",
  use: {
    baseURL: "http://localhost:3196",
    headless: true,
  },
  projects: [
    // ── 1. Auth setup (runs first, once) ──────────────────────────────────
    {
      name: "setup",
      testMatch: /setup\/auth\.setup\.ts/,
    },
    // ── 2. Main test suite (depends on setup, inherits auth cookie) ────────
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        storageState: "tests/e2e/setup/.auth.json",
      },
      dependencies: ["setup"],
    },
  ],
  webServer: {
    command: process.env.PROD_CHECK
      ? "pnpm build && pnpm start --port 3196 --hostname localhost"
      : "pnpm dev --port 3196 --hostname localhost",
    url: "http://localhost:3196/login",
    reuseExistingServer: false,
    timeout: process.env.PROD_CHECK ? 240_000 : 90_000,
    env: {
      NODE_ENV: process.env.PROD_CHECK ? "production" : "development",
      // Los complejos de prueba (040) se ven en el inicio, el buscador, la lista y los torneos solo en local (nunca en Vercel)
      SHOW_TEST_VENUES: "1",
    },
  },
});
