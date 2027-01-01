import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Live updates take up to 30 seconds, so those tests need longer than usual.
  timeout: 120_000,
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 375, height: 780 },
    hasTouch: true,
    baseURL: "http://localhost:3100",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node tests/support/demo.mjs start",
    env: { PORT: "3100" },
    url: "http://localhost:3100",
    timeout: 60_000,
  },
});
