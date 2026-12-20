import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// An installed Chrome is used if there is one, otherwise the browser from "npx playwright install chromium".
const chrome =
  process.env.PLAYWRIGHT_CHROME ??
  (process.platform === "darwin"
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : "/usr/bin/google-chrome");
const port = 8205;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 40_000,
  expect: { timeout: 10_000 },
  workers: process.env.CI ? 2 : 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "retain-on-failure",
    contextOptions: { reducedMotion: "reduce" },
    serviceWorkers: "block", // it would fetch data/ behind the back of the tests
    launchOptions: {
      ...(existsSync(chrome) ? { executablePath: chrome } : {}),
      args: process.getuid?.() === 0 ? ["--no-sandbox"] : [],
    },
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } }, testIgnore: /phone/ },
    { name: "phone", use: devices["Pixel 7"], testMatch: /phone/ },
  ],
  webServer: {
    command: `node serve.js ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
  },
});
