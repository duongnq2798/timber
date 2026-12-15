#!/usr/bin/env node
/**
 * Fixed-camera screenshots for the visual review.
 *
 * Usage:
 *   node scripts/shot.mjs [task]        # task defaults to "v3a"
 *
 * It reuses a dev server on SHOT_BASE_URL (default http://localhost:3000) or
 * starts one, then writes docs/shots/<task>-desktop.png (1280x800) and
 * docs/shots/<task>-mobile.png (390x844) and prints the paths.
 */
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const task = process.argv[2] ?? "v3a";
const port = Number(process.env.SHOT_PORT ?? 3000);
const baseUrl = process.env.SHOT_BASE_URL ?? `http://localhost:${port}`;
const outDir = path.join(root, "docs", "shots");

const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
];

async function reachable(url) {
  try {
    const response = await fetch(url, { method: "HEAD" });
    return response.status < 500;
  } catch {
    return false;
  }
}

async function waitForServer(url, timeoutMs = 120_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await reachable(url)) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

async function main() {
  await mkdir(outDir, { recursive: true });

  let server;
  if (!(await reachable(baseUrl))) {
    console.log(`Starting dev server on port ${port}…`);
    server = spawn("npm", ["run", "dev", "--", "--port", String(port)], {
      cwd: root,
      stdio: "inherit",
      detached: true,
    });
    if (!(await waitForServer(baseUrl))) {
      throw new Error(`Dev server did not answer at ${baseUrl}`);
    }
  }

  const browser = await chromium.launch({
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });

  try {
    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: 1,
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      await page.goto(baseUrl, { waitUntil: "load", timeout: 90_000 });
      await page.waitForSelector("canvas", { timeout: 90_000 });
      // Let the accumulated shadows and the effect composer settle.
      await page.waitForTimeout(8000);
      const file = path.join(outDir, `${task}-${viewport.name}.png`);
      // Software WebGL (SwiftShader) is slow to compile shaders and converge the
      // accumulated shadows, so allow a generous capture window.
      await page.screenshot({
        path: file,
        timeout: 180_000,
        animations: "disabled",
      });
      console.log(`saved ${path.relative(root, file)}`);
      await context.close();
    }
  } finally {
    await browser.close();
    if (server?.pid !== undefined) {
      try {
        process.kill(-server.pid, "SIGTERM");
      } catch {
        // The server may already have exited.
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
