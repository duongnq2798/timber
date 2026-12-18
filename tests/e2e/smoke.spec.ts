import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * The scene is a dynamically imported WebGL chunk. Software rendering in CI
 * (SwiftShader, no GPU) can take several seconds to compile the shaders, so
 * behaviour tests wait generously.
 */
async function awaitCanvas(page: Page) {
  await expect(page.locator("canvas")).toBeVisible({ timeout: 60_000 });
}

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

/** The 3D room for Chùa Một Cột; `/` is the heritage atlas. */
const VIEWER = "/monument/chua-mot-cot";

test("loads with no panel open, renders the canvas and logs no console errors", async ({
  page,
}) => {
  const errors = collectErrors(page);

  await page.goto(VIEWER);
  await expect(
    page.getByRole("heading", { name: "CHÙA MỘT CỘT" }),
  ).toBeVisible();
  await awaitCanvas(page);

  // No panel opens by itself on load.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The Parts / Bộ phận menu is gone; parts are selected directly in 3D.
  await expect(page.getByRole("button", { name: "Parts" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Parts" })).toHaveCount(0);
  // v5.0 HUD: no explode button; the Material / Provenance toggle stays out of
  // the viewer header.
  await expect(page.getByRole("button", { name: "Explode" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Material" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Provenance" })).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Provenance legend" })).toHaveCount(0);
  // The page opens on View and never autoplays.
  await expect(page.getByRole("button", { name: "View", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("slider")).toHaveCount(0);

  expect(errors).toEqual([]);
});

test("switches between View and Build, auto-playing the build and hiding explode", async ({
  page,
}) => {
  await page.goto(VIEWER);
  await awaitCanvas(page);

  await expect(page.getByRole("button", { name: "Explode" })).toHaveCount(0);

  await page.getByRole("button", { name: "Build" }).click();
  await expect(page.getByRole("button", { name: "Build" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    page.getByRole("slider", { name: "Build progress" }),
  ).toBeVisible();
  // Entering Build starts the animation right away, so the single button is
  // Pause. Under parallel load the build can finish before the click lands,
  // which turns it into Replay; both mean the build is no longer running.
  const pauseButton = page.getByRole("button", { name: "Pause" });
  const pausedButton = page.getByRole("button", { name: /^(Play|Replay)$/ });
  await expect(pauseButton.or(pausedButton)).toBeVisible();
  if (await pauseButton.isVisible()) {
    await pauseButton.click();
  }
  await expect(pausedButton).toBeVisible();

  await page.getByRole("button", { name: "View", exact: true }).click();
  await expect(page.getByRole("button", { name: "View", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("slider")).toHaveCount(0);
});

test("?shot=exploded still explodes the parts to 100% without an explode button", async ({
  page,
}) => {
  await page.goto(VIEWER);
  await awaitCanvas(page);
  await expect
    .poll(
      () =>
        page.evaluate(() => window.__timberPartWorldY?.("roofTiles") ?? null),
      { timeout: 30_000 },
    )
    .not.toBeNull();
  const before = await page.evaluate(() => window.__timberPartWorldY!("roofTiles"));
  expect(before).not.toBeNull();

  await page.goto("/?shot=exploded");
  await awaitCanvas(page);
  await expect
    .poll(() => page.evaluate(() => window.__timberShotReady === true), {
      timeout: 60_000,
    })
    .toBe(true);
  // The shot contract forces the Vietnamese UI for deterministic captures.
  await expect(
    page.getByRole("slider", { name: "Mức tách kết cấu" }),
  ).toHaveValue("100");
  await expect(page.getByRole("button", { name: "Explode" })).toHaveCount(0);

  await expect
    .poll(() => page.evaluate(() => window.__timberPartWorldY!("roofTiles")), {
      timeout: 10_000,
    })
    .not.toBe(before);
  const after = await page.evaluate(() => window.__timberPartWorldY!("roofTiles"));
  expect(after).not.toBeNull();
  expect(after as number).toBeGreaterThan(before as number);
});

test("opens the inspector from a 3D part click and closes it with Esc", async ({
  page,
}) => {
  await page.goto(VIEWER);
  await awaitCanvas(page);
  await expect(page.getByRole("button", { name: "Parts" })).toHaveCount(0);

  // Frame the stone pillar with the camera preset, then click it directly in
  // the 3D canvas at the centre of the clear band between the chrome insets.
  const views = page.getByRole("group", { name: "Camera views" });
  const pillarView = views.getByRole("button", { name: "Stone pillar" });
  await pillarView.click();
  await expect(pillarView).toHaveAttribute("aria-pressed", "true");
  // The preset glides for 1100 ms; let the camera settle before clicking.
  await page.waitForTimeout(1400);

  const point = await page.evaluate(() => {
    const top = document.querySelector('[data-viewer-top-chrome="true"]');
    const footer = document.querySelector('[data-viewer-footer="true"]');
    if (top === null || footer === null) {
      return null;
    }
    return {
      x: window.innerWidth / 2,
      y: (top.getBoundingClientRect().bottom + footer.getBoundingClientRect().top) / 2,
    };
  });
  expect(point).not.toBeNull();
  if (point === null) {
    throw new Error("viewer chrome insets are not measurable");
  }
  await page.mouse.click(point.x, point.y);

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("heading", { name: "Stone pillar" }),
  ).toBeVisible();
  await expect(dialog.getByText("Cột đá")).toBeVisible();
  await expect(dialog.getByText("4 m", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "[F15]" }).first()).toBeVisible();
  // Selecting a part moves focus to the inspector heading.
  await expect(dialog.getByRole("heading", { name: "Stone pillar" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("omits the provenance toggle from the viewer and keeps ?shot=provenance working", async ({
  page,
}) => {
  const errors = collectErrors(page);

  await page.goto(VIEWER);
  await awaitCanvas(page);
  await expect(page.getByRole("button", { name: "Material" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Provenance" })).toHaveCount(0);
  await expect(
    page.getByRole("list", { name: "Provenance legend" }),
  ).toHaveCount(0);

  await page.goto("/?shot=provenance");
  await awaitCanvas(page);
  await expect
    .poll(() => page.evaluate(() => window.__timberShotReady === true), {
      timeout: 60_000,
    })
    .toBe(true);
  await expect(
    page.getByRole("button", { name: "Nguồn dữ liệu" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("list", { name: "Chú giải nguồn dữ liệu" }),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("opens in English by default and switches language between English and Vietnamese", async ({
  page,
}) => {
  await page.goto(VIEWER);
  await awaitCanvas(page);

  await expect(
    page.getByRole("button", { name: "View", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Build" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Parts" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "About" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "CHÙA MỘT CỘT" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Việt / English" }).click();
  await expect(
    page.getByRole("button", { name: "Xem", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Dựng" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bộ phận" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Thông tin" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Explode" })).toHaveCount(0);

  await page.getByRole("button", { name: "Việt / English" }).click();
  await expect(
    page.getByRole("button", { name: "View", exact: true }),
  ).toBeVisible();
});

test("hides and shows the UI with H", async ({ page }) => {
  await page.goto(VIEWER);
  await awaitCanvas(page);

  await page.keyboard.press("h");
  await expect(
    page.getByRole("heading", { name: "CHÙA MỘT CỘT" }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "View", exact: true })).toHaveCount(0);

  await page.keyboard.press("h");
  await expect(
    page.getByRole("heading", { name: "CHÙA MỘT CỘT" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "View", exact: true })).toBeVisible();
});

test("has no serious or critical accessibility violations", async ({
  page,
}) => {
  await page.goto(VIEWER);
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

test("opens in Woodblock and switches to Finished without console errors", async ({
  page,
}) => {
  const errors = collectErrors(page);

  await page.goto(VIEWER);
  await awaitCanvas(page);

  const wooden = page.getByRole("radio", { name: "Woodblock" });
  const heritage = page.getByRole("radio", { name: "Finished" });
  await expect(page.getByRole("radiogroup", { name: "Finish" })).toBeVisible();
  await expect(wooden).toHaveAttribute("aria-checked", "true");
  await expect(heritage).toHaveAttribute("aria-checked", "false");

  await heritage.click();
  await expect(heritage).toHaveAttribute("aria-checked", "true");
  await expect(wooden).toHaveAttribute("aria-checked", "false");

  // View / Build stays smooth in heritage mode.
  await page.getByRole("button", { name: "Build" }).click();
  await expect(page.getByRole("button", { name: "Build" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Pause" }).click();
  await page.getByRole("button", { name: "View", exact: true }).click();
  await expect(page.getByRole("button", { name: "View", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await wooden.click();
  await expect(wooden).toHaveAttribute("aria-checked", "true");
  expect(errors).toEqual([]);
});

test("?shot=lookdev renders the nine-sphere lookdev lab and becomes shot-ready", async ({
  page,
}) => {
  const errors = collectErrors(page);

  await page.goto("/?shot=lookdev");
  await awaitCanvas(page);
  await expect
    .poll(() => page.evaluate(() => window.__timberShotReady === true), {
      timeout: 60_000,
    })
    .toBe(true);
  await expect(page.getByRole("heading", { name: "CHÙA MỘT CỘT" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("switches camera presets Ridge ornament → Overview with no console errors and passes axe", async ({
  page,
}) => {
  const errors = collectErrors(page);

  await page.goto(VIEWER);
  await awaitCanvas(page);

  const group = page.getByRole("group", { name: "Camera views" });
  await expect(group).toBeVisible();
  const hero = group.getByRole("button", { name: "Overview" });
  const roof = group.getByRole("button", { name: "Ridge ornament" });
  await expect(hero).toHaveAttribute("aria-pressed", "true");

  await roof.click();
  await expect(roof).toHaveAttribute("aria-pressed", "true");
  await expect(hero).toHaveAttribute("aria-pressed", "false");

  await hero.click();
  await expect(hero).toHaveAttribute("aria-pressed", "true");
  await expect(roof).toHaveAttribute("aria-pressed", "false");

  await page.waitForTimeout(500);
  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );
  expect(
    blocking.map((violation) => `${violation.id}: ${violation.help}`),
  ).toEqual([]);
  expect(errors).toEqual([]);
});

test("atlas home shows the clean masthead, map and six monument cards", async ({
  page,
}) => {
  const errors = collectErrors(page);

  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "3D Atlas of Vietnamese Heritage Architecture",
    }),
  ).toBeVisible();
  await expect(page.getByText("TIMBER · MỘC BẢN")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(6);

  // No finish toggle, no citation tagline and no feature cards on `/`.
  await expect(page.getByRole("radiogroup", { name: "Finish" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Woodblock" })).toHaveCount(0);
  await expect(page.getByText(/Có trích dẫn tư liệu gốc/)).toHaveCount(0);
  await expect(page.getByText(/Đồng bộ/)).toHaveCount(0);
  // No CAD part-count jargon on the museum cards; Giác Lâm copy uses TP. HCM.
  await expect(page.getByText(/CAD parts/)).toHaveCount(0);
  await expect(page.getByText(/CAD model in preparation/)).toHaveCount(0);
  await expect(
    page.getByText("The oldest pagoda in Ho Chi Minh City."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Central" }).click();
  await expect(page.getByRole("article")).toHaveCount(2);
  await page.getByRole("button", { name: "All" }).click();
  await expect(page.getByRole("article")).toHaveCount(6);

  await page.waitForTimeout(300);
  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );
  expect(
    blocking.map((violation) => `${violation.id}: ${violation.help}`),
  ).toEqual([]);
  expect(errors).toEqual([]);
});

test("atlas card footers align on the same row regardless of description length", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");

  const firstFooter = page.locator(
    '[data-monument="chua-mot-cot"] [data-atlas-card-footer="true"]',
  );
  const secondFooter = page.locator(
    '[data-monument="khue-van-cac"] [data-atlas-card-footer="true"]',
  );
  await expect(firstFooter).toBeVisible();
  await expect(secondFooter).toBeVisible();

  const firstBox = await firstFooter.boundingBox();
  const secondBox = await secondFooter.boundingBox();
  if (firstBox === null || secondBox === null) {
    throw new Error("atlas card footers have no bounding box");
  }
  expect(Math.abs(firstBox.y - secondBox.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(firstBox.height - secondBox.height)).toBeLessThanOrEqual(1);
});

test("atlas opens a live 3D room and the back link returns to the atlas", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Open 3D room →" }).first().click();
  await expect(page).toHaveURL(/\/monument\/chua-mot-cot$/);
  await expect(
    page.getByRole("heading", { name: "CHÙA MỘT CỘT" }),
  ).toBeVisible();
  await awaitCanvas(page);

  const back = page.getByRole("link", { name: "← Heritage Atlas" });
  await expect(back).toBeVisible();
  await back.click();
  await expect(
    page.getByRole("heading", {
      name: "3D Atlas of Vietnamese Heritage Architecture",
    }),
  ).toBeVisible();
});

test("?shot= on / still opens the 3D viewer directly", async ({ page }) => {
  await page.goto("/?shot=hero");
  await awaitCanvas(page);
  await expect(
    page.getByRole("heading", { name: "CHÙA MỘT CỘT" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "3D Atlas of Vietnamese Heritage Architecture",
    }),
  ).toHaveCount(0);
});

test("atlas opens Khue Van Cac and switches Woodblock → Finished with no console errors and passes axe", async ({
  page,
}) => {
  const errors = collectErrors(page);

  await page.goto("/");
  const card = page
    .getByRole("article")
    .filter({ hasText: "Khuê Văn Các" });
  await expect(card).toBeVisible();
  await card.getByRole("link", { name: "Open 3D room →" }).click();

  await expect(page).toHaveURL(/\/monument\/khue-van-cac$/);
  await expect(
    page.getByRole("heading", { name: "KHUÊ VĂN CÁC" }),
  ).toBeVisible();
  // The header has no monument switcher; switching happens through the atlas.
  await expect(
    page.getByRole("group", { name: "Switch monument" }),
  ).toHaveCount(0);
  await awaitCanvas(page);

  const wooden = page.getByRole("radio", { name: "Woodblock" });
  const materials = page.getByRole("radio", { name: "Materials" });
  const heritage = page.getByRole("radio", { name: "Finished" });
  const finishGroup = page.getByRole("radiogroup", { name: "Finish" });
  await expect(finishGroup).toBeVisible();
  await expect(finishGroup.getByRole("radio")).toHaveCount(3);
  await expect(wooden).toHaveAttribute("aria-checked", "true");
  await expect(materials).toHaveAttribute("aria-checked", "false");
  await expect(heritage).toHaveAttribute("aria-checked", "false");

  await materials.click();
  await expect(materials).toHaveAttribute("aria-checked", "true");
  await expect(wooden).toHaveAttribute("aria-checked", "false");
  await expect(heritage).toHaveAttribute("aria-checked", "false");

  await heritage.click();
  await expect(heritage).toHaveAttribute("aria-checked", "true");
  await expect(materials).toHaveAttribute("aria-checked", "false");
  await expect(wooden).toHaveAttribute("aria-checked", "false");

  // All four Khue Van Cac camera presets exist and switch cleanly.
  const group = page.getByRole("group", { name: "Camera views" });
  await expect(group).toBeVisible();
  await group.getByRole("button", { name: "3 Sun windows" }).click();
  await expect(
    group.getByRole("button", { name: "3 Sun windows" }),
  ).toHaveAttribute("aria-pressed", "true");

  await wooden.click();
  await expect(wooden).toHaveAttribute("aria-checked", "true");

  await page.waitForTimeout(500);
  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );
  expect(
    blocking.map((violation) => `${violation.id}: ${violation.help}`),
  ).toEqual([]);
  expect(errors).toEqual([]);
});

test("atlas home has the short Mộc Bản title and no finish toggle", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Mộc Bản");
  await expect(
    page.getByRole("heading", {
      name: "3D Atlas of Vietnamese Heritage Architecture",
    }),
  ).toBeVisible();
  await expect(page.getByRole("radio", { name: "Woodblock" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Finished" })).toHaveCount(0);
  await expect(page.getByRole("radiogroup", { name: "Finish" })).toHaveCount(0);
});

test("switches from Chùa Một Cột through the atlas to Khuê Văn Các cleanly", async ({
  page,
}) => {
  const errors = collectErrors(page);

  await page.goto(VIEWER);
  await expect(
    page.getByRole("heading", { name: "CHÙA MỘT CỘT" }),
  ).toBeVisible();
  await awaitCanvas(page);
  await expect(page).toHaveTitle("One Pillar Pagoda · Mộc Bản");
  await expect(
    page.getByRole("group", { name: "Switch monument" }),
  ).toHaveCount(0);

  await page.getByRole("link", { name: "← Heritage Atlas" }).click();
  await expect(
    page.getByRole("heading", {
      name: "3D Atlas of Vietnamese Heritage Architecture",
    }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Mộc Bản");

  const card = page.getByRole("article").filter({ hasText: "Khuê Văn Các" });
  await expect(card).toBeVisible();
  await card.getByRole("link", { name: "Open 3D room →" }).click();

  await expect(page).toHaveURL(/\/monument\/khue-van-cac$/);
  await expect(
    page.getByRole("heading", { name: "KHUÊ VĂN CÁC" }),
  ).toBeVisible();
  // Next keeps the previous routes mounted but display:none after a client-side
  // swap, so wait for the visible WebGL canvas rather than any <canvas>.
  await expect(page.locator("canvas[data-engine]:visible")).toBeVisible({
    timeout: 60_000,
  });
  await expect(page).toHaveTitle("Constellation of Literature Pavilion · Mộc Bản");
  await expect(
    page.getByRole("group", { name: "Switch monument" }),
  ).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Woodblock" })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test.describe("mobile 390x844", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("atlas home fits the phone in English with no horizontal overflow", async ({
    page,
  }) => {
    const errors = collectErrors(page);

    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        name: "3D Atlas of Vietnamese Heritage Architecture",
      }),
    ).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(6);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test("viewer keeps the top chrome clear of the 3D stage and switches the three finish tabs", async ({
    page,
  }) => {
    const errors = collectErrors(page);

    await page.goto("/monument/khue-van-cac");
    await expect(
      page.getByRole("heading", { name: "KHUÊ VĂN CÁC" }),
    ).toBeVisible();
    await awaitCanvas(page);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);

    const layout = await page.evaluate(() => {
      const top = document.querySelector('[data-viewer-top-chrome="true"]');
      const nav = document.querySelector('[data-viewer-nav-row="true"]');
      const header = document.querySelector('[data-viewer-header="true"]');
      const footer = document.querySelector('[data-viewer-footer="true"]');
      if (top === null || nav === null || header === null || footer === null) {
        return null;
      }
      const topRect = top.getBoundingClientRect();
      const navRect = nav.getBoundingClientRect();
      const headerRect = header.getBoundingClientRect();
      const footerRect = footer.getBoundingClientRect();
      return {
        topHeight: topRect.bottom - topRect.top,
        headerBelowNav: headerRect.top >= navRect.bottom - 0.5,
        stageGap: footerRect.top - topRect.bottom,
      };
    });
    expect(layout).not.toBeNull();
    expect(layout?.topHeight).toBeLessThanOrEqual(135);
    expect(layout?.headerBelowNav).toBe(true);
    expect(layout?.stageGap).toBeGreaterThanOrEqual(260);

    const wooden = page.getByRole("radio", { name: "Woodblock" });
    const materials = page.getByRole("radio", { name: "Materials" });
    const finished = page.getByRole("radio", { name: "Finished" });
    await expect(page.getByRole("radiogroup", { name: "Finish" })).toBeVisible();
    await expect(wooden).toHaveAttribute("aria-checked", "true");

    await materials.click();
    await expect(materials).toHaveAttribute("aria-checked", "true");
    await expect(wooden).toHaveAttribute("aria-checked", "false");

    await finished.click();
    await expect(finished).toHaveAttribute("aria-checked", "true");
    await expect(materials).toHaveAttribute("aria-checked", "false");

    expect(errors).toEqual([]);
  });

  test("About sheet wraps its intro text and sits above the mode bar", async ({
    page,
  }) => {
    await page.goto("/monument/khue-van-cac");
    await awaitCanvas(page);
    await page.getByRole("button", { name: "About" }).click();

    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    const metrics = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      const intro = dialog?.querySelector("p");
      const footer = document.querySelector('[data-viewer-footer="true"]');
      if (dialog === null || intro == null || footer === null) {
        return null;
      }
      const dialogRect = dialog.getBoundingClientRect();
      const footerRect = footer.getBoundingClientRect();
      return {
        scrollWidth: intro.scrollWidth,
        clientWidth: intro.clientWidth,
        sheetAboveFooter: dialogRect.bottom <= footerRect.top + 0.5,
      };
    });
    expect(metrics).not.toBeNull();
    expect(metrics?.scrollWidth).toBeLessThanOrEqual(
      (metrics?.clientWidth ?? 0) + 2,
    );
    expect(metrics?.sheetAboveFooter).toBe(true);
  });
});

test.describe("mobile 375x667 (iPhone SE)", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("About sheet fits the narrow phone without clipped text", async ({
    page,
  }) => {
    const errors = collectErrors(page);

    await page.goto("/monument/khue-van-cac");
    await awaitCanvas(page);
    await expect(page.getByRole("button", { name: "Parts" })).toHaveCount(0);

    await page.getByRole("button", { name: "About" }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    const about = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      const intro = dialog?.querySelector("p");
      const footer = document.querySelector('[data-viewer-footer="true"]');
      if (dialog === null || intro == null || footer === null) {
        return null;
      }
      return {
        scrollWidth: intro.scrollWidth,
        clientWidth: intro.clientWidth,
        sheetAboveFooter:
          dialog.getBoundingClientRect().bottom <=
          footer.getBoundingClientRect().top + 0.5,
      };
    });
    expect(about).not.toBeNull();
    expect(about?.scrollWidth).toBeLessThanOrEqual((about?.clientWidth ?? 0) + 2);
    expect(about?.sheetAboveFooter).toBe(true);

    await sheet.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
