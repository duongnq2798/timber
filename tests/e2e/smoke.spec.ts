import { mkdirSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * The 3D annotations live in the React Three Fiber overlay beside the canvas.
 * The PartsList buttons carry the same accessible names, so scene selectors are
 * scoped to the canvas container and never match the list.
 */
function scene(page: Page) {
  // drei <Html> renders annotation labels as siblings of the canvas wrapper,
  // both under the scene root, so scope to that shared parent. The PartsList
  // reuses the same accessible names, hence the scoping.
  return page.locator("div:has(> div > canvas)").locator("..");
}

function sceneLabel(page: Page, name: string) {
  return scene(page).getByRole("button", { name });
}

function guide(page: Page) {
  return page.getByRole("region", { name: "Hướng dẫn viên" });
}

/**
 * The guide collapses to a pill; its card (and question form) only exists once
 * expanded. At the desktop test viewport it starts expanded, so this is a
 * no-op there.
 */
async function openGuide(page: Page) {
  const pill = guide(page).getByRole("button", {
    name: "Hỏi hướng dẫn viên",
    exact: true,
  });
  if (await pill.isVisible()) {
    await pill.click();
  }
}

/** Collapse the guide card so it cannot overlap the timeline's right end. */
async function closeGuide(page: Page) {
  const collapse = guide(page).getByRole("button", { name: "Thu gọn" });
  if (await collapse.isVisible()) {
    await collapse.click();
  }
}

function explodeButton(page: Page) {
  return page.getByRole("button", { name: /^(Tách kết cấu|Lắp lại)$/ });
}

/**
 * The scene is a dynamically imported WebGL chunk. Software rendering in CI
 * (SwiftShader, no GPU) can take several seconds to compile the shaders, so
 * behaviour tests wait generously; only the load-time test below asserts a
 * latency budget.
 */
async function awaitCanvas(page: Page) {
  await expect(page.locator("canvas")).toBeVisible({ timeout: 60_000 });
}

/**
 * The explode toggle is disabled until the "Dựng chùa" build finishes. Under
 * reduced motion the build starts complete, but wait explicitly so the tests
 * do not depend on that shortcut (and would still pass with the animation on).
 */
async function awaitBuildFinished(page: Page) {
  await expect(explodeButton(page)).toBeEnabled({ timeout: 60_000 });
}

test("loads quickly, renders the canvas and logs no console errors", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));

  const started = Date.now();
  await page.goto("/");
  // The 5 s budget is the spec's first-load target on broadband: the document
  // and its bundle. Creating the WebGL context and compiling the scene's
  // shaders is GPU work and takes longer on a software renderer, so the canvas
  // gets the generous wait above instead of counting against page load.
  await expect(page.locator("main")).toBeVisible();
  expect(Date.now() - started).toBeLessThan(5_000);
  await awaitCanvas(page);

  expect(errors).toEqual([]);
});

test("exploded labels open the cited part panel and it closes", async ({
  page,
}) => {
  await page.goto("/");
  await awaitCanvas(page);
  await awaitBuildFinished(page);

  await explodeButton(page).click();
  await expect(explodeButton(page)).toHaveAttribute("aria-pressed", "true");

  const pillarLabel = sceneLabel(page, "Cột đá");
  await expect(pillarLabel).toBeVisible({ timeout: 30_000 });
  await pillarLabel.click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("4 m", { exact: true })).toBeVisible();

  await dialog.getByRole("button", { name: "Đóng" }).click();
  await expect(dialog).toBeHidden();
});

test("rapid explode toggles settle on the last click", async ({ page }) => {
  await page.goto("/");
  await awaitCanvas(page);
  await awaitBuildFinished(page);

  const toggle = explodeButton(page);
  const pillarLabel = sceneLabel(page, "Cột đá");

  // Five DOM clicks in one task: the point is that the app's state settles,
  // not that Playwright's actionability checks are fast.
  await toggle.evaluate((element) => {
    for (let click = 0; click < 5; click += 1) {
      (element as HTMLElement).click();
    }
  });

  // Five toggles end exploded; give the 0.8 s animation time to settle.
  await page.waitForTimeout(1_500);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(pillarLabel).toBeVisible({ timeout: 30_000 });

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(sceneLabel(page, "Cột đá")).toHaveCount(0);
});

test("dragging the timeline to 1049 shows its note and 1954 disables explode", async ({
  page,
}) => {
  // The default desktop viewport already leaves the 2026 end of the timeline
  // clear of the right card; a larger viewport only multiplies the software
  // renderer's cost.
  await page.goto("/");
  await awaitCanvas(page);
  await closeGuide(page);

  const slider = page.getByRole("slider", { name: "Dòng thời gian" });
  const box = await slider.boundingBox();
  expect(box).not.toBeNull();

  // Drag from the 2026 end to the 1049 end in one quick motion.
  const y = box!.y + box!.height / 2;
  await page.mouse.move(box!.x + box!.width - 2, y);
  await page.mouse.down();
  await page.mouse.move(box!.x + 2, y, { steps: 6 });
  await page.mouse.up();

  await expect(page.getByText("1049", { exact: true })).toBeVisible();
  // The undocumented-form note lives in the caption's disclosure, which starts
  // closed in V5d.
  await page.locator("summary").filter({ hasText: "1049" }).click();
  await expect(
    page.getByText(/không có tư liệu đo đạc/),
  ).toBeVisible();

  await page.getByRole("button", { name: /^1954/ }).click();
  await expect(page.getByText("1954", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tách kết cấu" })).toBeDisabled();
});

test("switching to English mid-view keeps the era and translates the UI", async ({
  page,
}) => {
  await page.goto("/");
  await awaitCanvas(page);
  await awaitBuildFinished(page);
  await closeGuide(page);

  await page.getByRole("button", { name: /^1955/ }).click();
  await explodeButton(page).click();
  const pillarLabel = sceneLabel(page, "Cột đá");
  await expect(pillarLabel).toBeVisible({ timeout: 30_000 });
  await pillarLabel.click();
  await expect(page.getByRole("dialog")).toBeVisible();

  // The info sheet covers the top-right toggle on desktop; keyboard users can
  // still reach it (the dialog is non-modal), so activate it that way.
  await page.getByRole("button", { name: "EN" }).press("Enter");

  await expect(page.getByText("1955", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("slider", { name: "Timeline" }),
  ).toBeVisible();
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "Stone pillar" }),
  ).toBeVisible();
  await expect(
    page.getByRole("dialog").getByRole("button", { name: "Close" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Reassemble" }),
  ).toBeVisible();
});

test("the guide answers from the fallback when Nexus is unset", async ({
  page,
}) => {
  await page.goto("/");
  await awaitCanvas(page);

  const answer = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/guide") &&
      response.request().method() === "POST",
  );

  const panel = guide(page);
  await openGuide(page);
  await panel
    .getByLabel("Hỏi về Chùa Một Cột…")
    .fill("Chùa được xây năm nào?");
  await panel.getByRole("button", { name: "Gửi câu hỏi" }).click();

  const response = await answer;
  expect(response.status()).toBe(200);
  expect(response.headers()["x-guide-source"]).toBe("fallback");
  await expect(panel.getByText(/1049/).first()).toBeVisible();
});

test("has no serious or critical accessibility violations", async ({
  page,
}) => {
  await page.goto("/");
  await awaitCanvas(page);
  await page.waitForTimeout(500);

  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );

  expect(
    blocking.map((violation) => `${violation.id}: ${violation.help}`),
  ).toEqual([]);
});

// The captures document the high-quality scene, so this test opts out of the
// touch device the other tests use to start on the low tier.
test.describe("screenshots", () => {
  test.use({ hasTouch: false });

  test("captures screenshots at the three supported widths", async ({
    page,
  }) => {
    const directory = path.join(process.cwd(), "docs", "screenshots");
    mkdirSync(directory, { recursive: true });

    const viewports = [
      { width: 1440, height: 900, name: "desktop-1440x900.png" },
      { width: 1024, height: 768, name: "tablet-1024x768.png" },
      { width: 390, height: 844, name: "mobile-390x844.png" },
    ];

    for (const viewport of viewports) {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto("/");
      await awaitCanvas(page);
      await page.screenshot({ path: path.join(directory, viewport.name) });
    }
  });
});
