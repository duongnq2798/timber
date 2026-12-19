import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
const url = process.argv[2] ?? "http://127.0.0.1:3000",
  dir = process.argv[3] ?? "data/research/thap-rua/renders";
fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: [
    ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
    "--enable-webgl",
    "--ignore-gpu-blocklist",
  ],
});
const errors = [];
const ctx = await browser.newContext({
  deviceScaleFactor: 1.5,
  viewport: { width: 1100, height: 1060 },
  reducedMotion: "reduce",
});
const page = await ctx.newPage();
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text() + " " + m.location().url);
});
const loaded = new Set();
const checks = [];
page.on("response", (r) => {
  const path = new URL(r.url()).pathname;
  if (/^\/models\/thap-rua\/(heritage\/)?[A-Za-z0-9]+\.glb$/.test(path)) {
    checks.push(r.body().then(bytes => {
      if (!fs.readFileSync("public" + path).equals(bytes)) errors.push("Stale GLB " + path);
      loaded.add(path);
    }).catch(e => errors.push(e.message)));
  }
  if (r.status() >= 400) errors.push([r.status(), r.url()]);
});
const shot = async (name) =>
  page.screenshot({
    path: dir + "/" + name + ".jpg",
    type: "jpeg",
    quality: 96,
    ...(name.startsWith("dragon")
      ? { clip: { x: 740, y: 360, width: 440, height: 280 } }
      : {}),
  });
async function visit(path) {
  const res = await page.goto(url + path, {
    waitUntil: "domcontentloaded",
    timeout: 45000,
  });
  assert.equal(res.status(), 200);
  console.log(
    path,
    await page.title(),
    await page
      .locator('meta[property="og:image"]')
      .first()
      .getAttribute("content"),
  );
}
try {
  await visit("/monument/thap-rua?finish=heritage");
  await page.waitForFunction(
    () => window.__timberModelsReady && window.__timberDecorReady,
    null,
    { timeout: 50000 },
  );
  const device = await page
    .locator("canvas")
    .first()
    .evaluate((c) => {
      const g = c.getContext("webgl2");
      return g.getParameter(
        g.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL,
      );
    });
  console.log(device);
  assert.ok(device);
  assert.doesNotMatch(device, /SwiftShader|llvmpipe|software/i);
  await page.waitForTimeout(1200);
  await page.keyboard.press("h");
  await page.waitForTimeout(500);
  await shot("hero");
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -100);
  await page.waitForTimeout(1800);
  await shot("angle");
  const turn = async (dx, dy, name) => {
    await page.mouse.move(425, 160);
    await page.mouse.down();
    await page.mouse.move(425 + dx, 160 + dy, { steps: 12 });
    await page.mouse.up();
    await page.mouse.move(70, 40, { steps: 4 });
    await page.mouse.move(100, 30);
    await page.waitForTimeout(1350);
    await shot(name);
  };
  await turn(80, 5, "front");
  await turn(-264, 5, "side");
  await turn(347, 89, "high");
  for (let i = 0; i < 7; i++) await page.mouse.wheel(0, 100);
  await page.waitForTimeout(1200);
  await turn(0, 83, "shadow");
  await page.keyboard.press("h");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(400);
  await page
    .getByRole("group", { name: "Camera views" })
    .getByRole("button")
    .nth(1)
    .click({ timeout: 4000 });
  await page.waitForTimeout(1700);
  await page.keyboard.press("h");
  await page.waitForTimeout(650);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(550);
  await shot("roof");
  for (let i = 0; i < 5; i++) await page.mouse.wheel(0, -100);
  await page.waitForTimeout(1300);
  for (let i = 0; i < 4; i++) {
    await turn(225, 0, "dragon" + i);
  }
  await Promise.all(checks);
  assert(loaded.has("/models/thap-rua/heritage/roofFinials.glb"), "Missing heritage sculpt");
  assert(loaded.size >= 10, "Missing model parts");
  console.log("checked GLBs", loaded.size);
  console.log("checks complete");
} finally {
  console.log("errors", errors);
  if (errors.length) process.exitCode = 1;
  await browser.close();
}
