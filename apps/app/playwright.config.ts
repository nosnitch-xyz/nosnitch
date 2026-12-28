import { defineConfig } from "@playwright/test";

const url = "http://localhost:4175";

export default defineConfig({
  testDir: "e2e",
  outputDir: "node_modules/.playwright",
  fullyParallel: true,
  // By default, Playwright uses only half of the cores.
  workers: process.env.CI ? "100%" : undefined,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? "github" : "list",
  // Uses the installed Chrome, so there is no browser to download.
  use: { baseURL: url, channel: "chrome", actionTimeout: 10_000, trace: "retain-on-failure" },
  webServer: { command: "vite build && vite preview --port 4175 --strictPort", url },
});
