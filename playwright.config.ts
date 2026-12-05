import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";
import { e2eEnv, E2E_PORT } from "./tests/e2e/env";

/**
 * Browser tests for the main journeys (tests/e2e). They run against their own database, never the
 * one in .env: E2E_DATABASE_URL, or DATABASE_URL with the database name changed to beautydesk_e2e.
 * The server command first empties that database, runs the migrations and seeds the demo data
 * (tests/e2e/reset-db.ts); locally an already running server on the port is reused as it is.
 *
 *   npm run test:e2e            build, start on port 3100 and run every test
 *   npx playwright test --ui    pick and watch tests
 */
export default defineConfig({
  testDir: "./tests/e2e",
  // one shared database: run the journeys one after another
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: `http://localhost:${E2E_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npx tsx tests/e2e/reset-db.ts && npx next build && npx next start -p ${E2E_PORT}`,
    url: `http://localhost:${E2E_PORT}`,
    env: e2eEnv(),
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
