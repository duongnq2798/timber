import { defineConfig, devices } from "@playwright/test";

// Allow a dedicated port when another worktree already serves 3000.
const port = Number(process.env.PLAYWRIGHT_PORT ?? 3000);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // Each worker runs a software-rendered WebGL scene; several of them on one
  // machine starve each other's main thread. One worker at a time keeps the
  // suite deterministic, and the longer timeout covers shader compilation on
  // a GPU-less runner.
  workers: process.env.CI ? 1 : undefined,
  timeout: process.env.CI ? 120_000 : 60_000,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "list" : "html",
  use: {
    baseURL,
    trace: "on-first-retry",
    // The scene stops its idle orbit and part animations under this
    // preference; without it, screen-space labels drift every frame and
    // Playwright can never call them "stable" enough to click.
    reducedMotion: "reduce",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        // A touch-capable device reports a coarse pointer, so the scene starts
        // on its low quality tier instead of compiling the high-tier shaders
        // under SwiftShader. The dock layout is width-based, so the desktop UI
        // under test is unchanged. The screenshot test opts back into the high
        // tier so the committed captures keep their quality.
        hasTouch: true,
      },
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
