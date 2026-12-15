import { defineConfig, devices } from "@playwright/test";

// Allow a dedicated port when another worktree already serves 3000.
const port = Number(process.env.PLAYWRIGHT_PORT ?? 3000);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "list" : "html",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run build && npm run start",
    url: baseURL,
    // A custom port means a dedicated run: never adopt a stranger's server.
    reuseExistingServer:
      !process.env.CI && process.env.PLAYWRIGHT_PORT === undefined,
    timeout: 180_000,
    // The e2e suite exercises the offline guide: the server must start
    // without a Nexus key even when the developer's shell has one exported.
    env: {
      ...(process.env as Record<string, string>),
      NEXUS_API_KEY: "",
      PORT: String(port),
    },
  },
});
