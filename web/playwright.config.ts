import { defineConfig, devices } from "@playwright/test";

/** Smoke tests against the stub model, a real Gateway and the built UI (`npm run test:e2e`). */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 45_000,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://127.0.0.1:18766",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "node e2e/serve.mjs",
    url: "http://127.0.0.1:18766/api/sessions",
    timeout: 120_000,
    reuseExistingServer: false,
    stdout: "pipe",
  },
});
