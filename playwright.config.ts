import { defineConfig, devices } from "@playwright/test";

const externalBaseUrl = process.env.E2E_BASE_URL;
const isCi = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./e2e",
  // CI starts with a cold Next.js dev cache, so first visits to a route can
  // take longer than a warm local run. Keep generous but bounded waits.
  timeout: isCi ? 120_000 : 90_000,
  expect: { timeout: isCi ? 30_000 : 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: externalBaseUrl ?? "http://localhost:3011",
    channel: "chrome",
    headless: true,
    actionTimeout: isCi ? 30_000 : 20_000,
    navigationTimeout: isCi ? 90_000 : 60_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  ...(externalBaseUrl
    ? {}
    : {
        webServer: {
          command: "npm run dev -- -p 3011",
          url: "http://localhost:3011",
          reuseExistingServer: true,
          timeout: 120_000,
        },
      }),
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], channel: "chrome" },
    },
  ],
});
