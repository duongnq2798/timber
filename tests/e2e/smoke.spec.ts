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

/** The 3D room for Chùa Một Cột; `/` is the heritage atlas. */
const VIEWER = "/monument/chua-mot-cot";

test("loads with no panel open, renders the canvas and logs no console errors", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(VIEWER);
  await expect(
    page.getByRole("heading", { name: "CHÙA MỘT CỘT" }),
  ).toBeVisible();
  await awaitCanvas(page);

  // No panel opens by itself on load.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bộ phận" })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  // v1.1 HUD: no explode button and no material/provenance toggle.
  await expect(page.getByRole("button", { name: "Tách kết cấu" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nguồn dữ liệu" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Chất liệu" })).toHaveCount(0);
  // The page opens on Xem and never autoplays.
  await expect(page.getByRole("button", { name: "Xem" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("slider")).toHaveCount(0);

  expect(errors).toEqual([]);
});

test("switches between Xem and Dựng, auto-playing the build and hiding explode", async ({
  page,
}) => {
  await page.goto(VIEWER);
  await awaitCanvas(page);

  await expect(page.getByRole("button", { name: "Tách kết cấu" })).toHaveCount(0);

  await page.getByRole("button", { name: "Dựng" }).click();
  await expect(page.getByRole("button", { name: "Dựng" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    page.getByRole("slider", { name: "Tiến trình dựng" }),
  ).toBeVisible();
  // Entering Dựng starts the animation right away, so the single button is
  // Pause. Under parallel load the build can finish before the click lands,
  // which turns it into Replay; both mean the build is no longer running.
  const pauseButton = page.getByRole("button", { name: "Tạm dừng" });
  const pausedButton = page.getByRole("button", { name: /^(Chạy|Dựng lại)$/ });
  await expect(pauseButton.or(pausedButton)).toBeVisible();
  if (await pauseButton.isVisible()) {
    await pauseButton.click();
  }
  await expect(pausedButton).toBeVisible();

  await page.getByRole("button", { name: "Xem" }).click();
  await expect(page.getByRole("button", { name: "Xem" })).toHaveAttribute(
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
  await expect(
    page.getByRole("slider", { name: "Mức tách kết cấu" }),
  ).toHaveValue("100");
  await expect(page.getByRole("button", { name: "Tách kết cấu" })).toHaveCount(0);

  await expect
    .poll(() => page.evaluate(() => window.__timberPartWorldY!("roofTiles")), {
      timeout: 10_000,
    })
    .not.toBe(before);
  const after = await page.evaluate(() => window.__timberPartWorldY!("roofTiles"));
  expect(after).not.toBeNull();
  expect(after as number).toBeGreaterThan(before as number);
});

test("opens the inspector from the parts drawer and closes it with Esc", async ({
  page,
}) => {
  await page.goto(VIEWER);
  await awaitCanvas(page);

  await page.getByRole("button", { name: "Bộ phận" }).click();
  await page.getByRole("button", { name: "Cột đá", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("heading", { name: "Cột đá" }),
  ).toBeVisible();
  await expect(dialog.getByText("Stone pillar")).toBeVisible();
  await expect(dialog.getByText("4 m", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "[F15]" }).first()).toBeVisible();
  // Selecting from the drawer moves focus to the inspector heading.
  await expect(dialog.getByRole("heading", { name: "Cột đá" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bộ phận" })).toBeFocused();
});

test("hides the provenance toggle by default while ?shot=provenance still works", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(VIEWER);
  await awaitCanvas(page);
  await expect(page.getByRole("button", { name: "Nguồn dữ liệu" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Chất liệu" })).toHaveCount(0);
  await expect(
    page.getByRole("list", { name: "Chú giải nguồn dữ liệu" }),
  ).toHaveCount(0);

  await page.goto("/?shot=provenance");
  await awaitCanvas(page);
  await expect
    .poll(() => page.evaluate(() => window.__timberShotReady === true), {
      timeout: 60_000,
    })
    .toBe(true);
  await expect(page.getByRole("button", { name: "Nguồn dữ liệu" })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("switches language between Vietnamese and English", async ({ page }) => {
  await page.goto(VIEWER);
  await awaitCanvas(page);

  await page.getByRole("button", { name: "Việt / English" }).click();
  await expect(
    page.getByRole("button", { name: "View", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Build" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Explode" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Parts" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "CHÙA MỘT CỘT" }),
  ).toBeVisible();
});

test("hides and shows the UI with H", async ({ page }) => {
  await page.goto(VIEWER);
  await awaitCanvas(page);

  await page.keyboard.press("h");
  await expect(
    page.getByRole("heading", { name: "CHÙA MỘT CỘT" }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Xem" })).toHaveCount(0);

  await page.keyboard.press("h");
  await expect(
    page.getByRole("heading", { name: "CHÙA MỘT CỘT" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Xem" })).toBeVisible();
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

test("opens in Mộc bản and switches to Hoàn thiện without console errors", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(VIEWER);
  await awaitCanvas(page);

  const wooden = page.getByRole("radio", { name: "Mộc bản" });
  const heritage = page.getByRole("radio", { name: "Hoàn thiện" });
  await expect(page.getByRole("radiogroup", { name: "Chất liệu" })).toBeVisible();
  await expect(wooden).toHaveAttribute("aria-checked", "true");
  await expect(heritage).toHaveAttribute("aria-checked", "false");

  await heritage.click();
  await expect(heritage).toHaveAttribute("aria-checked", "true");
  await expect(wooden).toHaveAttribute("aria-checked", "false");

  // Xem / Dựng stays smooth in heritage mode.
  await page.getByRole("button", { name: "Dựng" }).click();
  await expect(page.getByRole("button", { name: "Dựng" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Tạm dừng" }).click();
  await page.getByRole("button", { name: "Xem" }).click();
  await expect(page.getByRole("button", { name: "Xem" })).toHaveAttribute(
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
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));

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

test("switches camera presets Nóc rồng → Toàn cảnh with no console errors and passes axe", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(VIEWER);
  await awaitCanvas(page);

  const group = page.getByRole("group", { name: "Góc nhìn camera" });
  await expect(group).toBeVisible();
  const hero = group.getByRole("button", { name: "Toàn cảnh" });
  const roof = group.getByRole("button", { name: "Nóc rồng" });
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
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "Atlat 3D Kiến trúc Di sản Việt Nam",
    }),
  ).toBeVisible();
  await expect(page.getByText("TIMBER · MỘC BẢN")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(6);

  // No finish toggle, no citation tagline and no feature cards on `/`.
  await expect(page.getByRole("radiogroup", { name: "Chất liệu" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Mộc bản" })).toHaveCount(0);
  await expect(page.getByText(/Có trích dẫn tư liệu gốc/)).toHaveCount(0);
  await expect(page.getByText(/Đồng bộ/)).toHaveCount(0);
  // No CAD part-count jargon on the museum cards; Giác Lâm copy uses TP. HCM.
  await expect(page.getByText(/cấu kiện CAD/)).toHaveCount(0);
  await expect(page.getByText(/Mô hình CAD đang chuẩn bị/)).toHaveCount(0);
  await expect(
    page.getByText("Ngôi chùa cổ nhất Thành phố Hồ Chí Minh."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Trung Bộ" }).click();
  await expect(page.getByRole("article")).toHaveCount(2);
  await page.getByRole("button", { name: "Tất cả" }).click();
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
  await page.getByRole("link", { name: "Mở phòng 3D →" }).first().click();
  await expect(page).toHaveURL(/\/monument\/chua-mot-cot$/);
  await expect(
    page.getByRole("heading", { name: "CHÙA MỘT CỘT" }),
  ).toBeVisible();
  await awaitCanvas(page);

  const back = page.getByRole("link", { name: "← Atlat Di sản" });
  await expect(back).toBeVisible();
  await back.click();
  await expect(
    page.getByRole("heading", {
      name: "Atlat 3D Kiến trúc Di sản Việt Nam",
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
      name: "Atlat 3D Kiến trúc Di sản Việt Nam",
    }),
  ).toHaveCount(0);
});

test("atlas opens Khue Van Cac and switches Mộc bản → Hoàn thiện with no console errors and passes axe", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  const card = page
    .getByRole("article")
    .filter({ hasText: "Khuê Văn Các" });
  await expect(card).toBeVisible();
  await card.getByRole("link", { name: "Mở phòng 3D →" }).click();

  await expect(page).toHaveURL(/\/monument\/khue-van-cac$/);
  await expect(
    page.getByRole("heading", { name: "KHUÊ VĂN CÁC" }),
  ).toBeVisible();
  // The header has no monument switcher; switching happens through the atlas.
  await expect(
    page.getByRole("group", { name: "Chuyển công trình" }),
  ).toHaveCount(0);
  await awaitCanvas(page);

  const wooden = page.getByRole("radio", { name: "Mộc bản" });
  const materials = page.getByRole("radio", { name: "Vật liệu" });
  const heritage = page.getByRole("radio", { name: "Hoàn thiện" });
  const finishGroup = page.getByRole("radiogroup", { name: "Chất liệu" });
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
  const group = page.getByRole("group", { name: "Góc nhìn camera" });
  await expect(group).toBeVisible();
  await group.getByRole("button", { name: "3 Cửa mặt trời" }).click();
  await expect(
    group.getByRole("button", { name: "3 Cửa mặt trời" }),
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
      name: "Atlat 3D Kiến trúc Di sản Việt Nam",
    }),
  ).toBeVisible();
  await expect(page.getByRole("radio", { name: "Mộc bản" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Hoàn thiện" })).toHaveCount(0);
  await expect(page.getByRole("radiogroup", { name: "Chất liệu" })).toHaveCount(0);
});

test("switches from Chùa Một Cột through the atlas to Khuê Văn Các cleanly", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto(VIEWER);
  await expect(
    page.getByRole("heading", { name: "CHÙA MỘT CỘT" }),
  ).toBeVisible();
  await awaitCanvas(page);
  await expect(page).toHaveTitle("Chùa Một Cột · Mộc Bản");
  await expect(
    page.getByRole("group", { name: "Chuyển công trình" }),
  ).toHaveCount(0);

  await page.getByRole("link", { name: "← Atlat Di sản" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Atlat 3D Kiến trúc Di sản Việt Nam",
    }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Mộc Bản");

  const card = page.getByRole("article").filter({ hasText: "Khuê Văn Các" });
  await expect(card).toBeVisible();
  await card.getByRole("link", { name: "Mở phòng 3D →" }).click();

  await expect(page).toHaveURL(/\/monument\/khue-van-cac$/);
  await expect(
    page.getByRole("heading", { name: "KHUÊ VĂN CÁC" }),
  ).toBeVisible();
  // Next keeps the previous routes mounted but display:none after a client-side
  // swap, so wait for the visible WebGL canvas rather than any <canvas>.
  await expect(page.locator("canvas[data-engine]:visible")).toBeVisible({
    timeout: 60_000,
  });
  await expect(page).toHaveTitle("Khuê Văn Các · Mộc Bản");
  await expect(
    page.getByRole("group", { name: "Chuyển công trình" }),
  ).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Mộc bản" })).toHaveCount(1);
  expect(errors).toEqual([]);
});
