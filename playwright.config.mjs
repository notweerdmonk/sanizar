import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://localhost:4321",
    headless: true,
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: "node tests/e2e/servers.mjs",
    url: "http://localhost:4321",
    reuseExistingServer: false,
    timeout: 30000,
  },
});
