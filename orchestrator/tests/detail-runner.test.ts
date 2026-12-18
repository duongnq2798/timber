import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_DETAIL_COST_USD,
  DEFAULT_MAX_NANO_BANANA_CALLS,
  bakeOptionsForItem,
  detailTextureTarget,
  loadDetailManifest,
  runDetailStage,
} from "../src/detail/runner";
import {
  bakeReliefPbr,
  buildOrthographicReliefPrompt,
  loadSharp,
} from "../src/detail/pbr-baker";
import { DetailManifestSchema, type DetailManifestItem } from "../src/detail/types";

const FAKE_KEY = "AIzaSyTestKeyForUnitTestsOnly0123456789";
const MONUMENT = "test-monument";

function syntheticRgb(width: number, height: number): Buffer {
  const buffer = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 3;
      // Dark backdrop on the top/bottom 15%, a bright patterned band in between.
      const inBand = y > height * 0.15 && y < height * 0.85;
      const wave = 120 + Math.round(60 * Math.sin((x / width) * Math.PI * 8));
      const value = inBand ? wave : 8;
      buffer[i] = value;
      buffer[i + 1] = value;
      buffer[i + 2] = value;
    }
  }
  return buffer;
}

async function syntheticPng(width = 64, height = 64): Promise<Buffer> {
  const sharp = loadSharp();
  return sharp(syntheticRgb(width, height), { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

function baseItem(overrides: Partial<DetailManifestItem> = {}): DetailManifestItem {
  return {
    id: "test-frieze",
    partId: "galleryFloor",
    titleVi: "Diềm gỗ chạm lộng",
    titleEn: "Carved gallery frieze",
    missingFromRef: "Stage 5 gallery fascia is plain timber",
    tier: "modular_relief",
    referencePhotoIds: ["photo-1"],
    instanceCount: 4,
    instanced: true,
    castShadow: false,
    estimatedTriangles: 48,
    targetFaceNotes: "four gallery fascia faces",
    textures: [
      `public/textures/heritage/${MONUMENT}/details/test-frieze-albedo.webp`,
      `public/textures/heritage/${MONUMENT}/details/test-frieze-normal.webp`,
      `public/textures/heritage/${MONUMENT}/details/test-frieze-roughness.webp`,
    ],
    triangles: 48,
    verifiedAgainstRef: true,
    ...overrides,
  };
}

function plaqueItem(): DetailManifestItem {
  return baseItem({
    id: "test-plaque",
    partId: "upperWalls",
    titleVi: "Hoành phi",
    titleEn: "Hoành phi plaque",
    tier: "plaque_decal",
    instanceCount: 1,
    instanced: false,
    estimatedTriangles: 24,
    textures: [`public/textures/heritage/${MONUMENT}/details/test-plaque-albedo.webp`],
    triangles: 24,
  });
}

function heroItem(): DetailManifestItem {
  return baseItem({
    id: "test-lantern",
    partId: "sunWindows",
    titleVi: "Đèn lồng",
    titleEn: "Hanging lantern",
    tier: "hero_sculpt",
    instanceCount: 1,
    instanced: false,
    estimatedTriangles: 320,
    textures: [],
    triangles: 320,
  });
}

function makeManifest(items: DetailManifestItem[]) {
  return DetailManifestSchema.parse({
    monument: MONUMENT,
    version: "1.0.0",
    finishTab: "heritage",
    maxAddedTriangles: 25000,
    items,
  });
}

function makeRepo(items: DetailManifestItem[]): string {
  const repoRoot = mkdtempSync(join(tmpdir(), "detail-runner-"));
  const manifestDir = join(repoRoot, "data", "monuments");
  mkdirSync(manifestDir, { recursive: true });
  writeFileSync(
    join(manifestDir, `${MONUMENT}.detail.json`),
    JSON.stringify(makeManifest(items), null, 2),
  );
  return repoRoot;
}

function writeFile(file: string, content: Buffer | string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function imageFetch(calls: Array<{ url: string; headers: Record<string, string>; body: string }>) {
  return async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push({
      url: String(input),
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: String(init?.body ?? ""),
    });
    const png = await syntheticPng();
    return new Response(
      JSON.stringify({
        candidates: [
          { content: { parts: [{ inlineData: { mimeType: "image/png", data: png.toString("base64") } }] } },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };
}

const forbiddenFetch = async (): Promise<Response> => {
  throw new Error("fetch must not be called");
};

describe("bakeReliefPbr", () => {
  it("bakes albedo, normal and roughness WebP maps from a synthetic relief", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pbr-bake-"));
    const input = join(dir, "input.png");
    writeFileSync(input, await syntheticPng(128, 128));
    const result = await bakeReliefPbr(input, join(dir, "out"), "relief", {
      width: 64,
      height: 32,
      cropDarkBackdrop: true,
      materialKind: "wood",
    });
    expect(result.width).toBe(64);
    expect(result.height).toBe(32);
    expect(result.files.map((f) => f.kind)).toEqual(["albedo", "normal", "roughness"]);
    for (const file of result.files) {
      expect(existsSync(file.path)).toBe(true);
      expect(file.bytes).toBeGreaterThan(0);
      expect(file.path.endsWith(`-${file.kind}.webp`)).toBe(true);
    }
    expect(result.totalBytes).toBeGreaterThan(0);
    const meta = await loadSharp()(join(dir, "out", "relief-albedo.webp")).metadata();
    expect(meta.width).toBe(64);
    expect(meta.height).toBe(32);
  });

  it("keeps the top opaque rail at alpha 255 and pierces dark areas below it", async () => {
    const sharp = loadSharp();
    const width = 100;
    const height = 100;
    const raw = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 3;
        // Everything dark, except a bright block at row 60 (x 40..60).
        const bright = y === 60 && x >= 40 && x <= 60;
        const value = bright ? 200 : 5;
        raw[i] = value;
        raw[i + 1] = value;
        raw[i + 2] = value;
      }
    }
    const dir = mkdtempSync(join(tmpdir(), "pbr-alpha-"));
    const input = await sharp(raw, { raw: { width, height, channels: 3 } }).png().toBuffer();
    const result = await bakeReliefPbr(input, dir, "frieze", {
      width,
      height,
      alphaLumaThreshold: 30,
      opaqueTopFraction: 0.22,
    });
    const albedoFile = result.files.find((f) => f.kind === "albedo")!.path;
    const { data, info } = await sharp(albedoFile)
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    const alphaAt = (x: number, y: number): number => data[(y * width + x) * 4 + 3] ?? -1;
    // Row 5 is inside the solid top rail (22% of 100 = 22 rows): alpha forced to 255 even though dark.
    expect(alphaAt(10, 5)).toBe(255);
    expect(alphaAt(10, 21)).toBe(255);
    // Row 50 is below the rail and dark: pierced to alpha 0.
    expect(alphaAt(10, 50)).toBe(0);
    // Row 60 bright block: opaque.
    expect(alphaAt(50, 60)).toBe(255);
  });

  it("calibrates roughness lower for lacquer_gold than plaster", async () => {
    const sharp = loadSharp();
    const dir = mkdtempSync(join(tmpdir(), "pbr-rough-"));
    const input = await syntheticPng(64, 64);
    const plaster = await bakeReliefPbr(input, join(dir, "a"), "p", { width: 32, height: 32, materialKind: "plaster" });
    const gold = await bakeReliefPbr(input, join(dir, "b"), "g", { width: 32, height: 32, materialKind: "lacquer_gold" });
    const mean = async (file: string): Promise<number> => {
      const raw = await sharp(file).greyscale().raw().toBuffer();
      return raw.reduce((sum, v) => sum + v, 0) / raw.length;
    };
    const plasterMean = await mean(plaster.files.find((f) => f.kind === "roughness")!.path);
    const goldMean = await mean(gold.files.find((f) => f.kind === "roughness")!.path);
    expect(goldMean).toBeLessThan(plasterMean);
  });

  it("leaves the albedo as 3-channel RGB when no alpha threshold is set", async () => {
    const sharp = loadSharp();
    const dir = mkdtempSync(join(tmpdir(), "pbr-rgb-"));
    const result = await bakeReliefPbr(await syntheticPng(32, 32), dir, "solid", { width: 16, height: 16 });
    const albedo = result.files.find((f) => f.kind === "albedo")!.path;
    const meta = await sharp(albedo).metadata();
    expect(meta.channels).toBe(3);
  });
});

describe("buildOrthographicReliefPrompt", () => {
  it("demands a flat orthographic relief with no text, people or perspective", () => {
    const spec = baseItem();
    const prompt = buildOrthographicReliefPrompt(spec, "Khuê Văn Các");
    expect(prompt).toContain("Khuê Văn Các");
    expect(prompt).toContain(spec.titleEn);
    expect(prompt).toContain(spec.missingFromRef);
    expect(prompt).toMatch(/100% orthographic frontal elevation/i);
    expect(prompt).toMatch(/zero perspective/i);
    expect(prompt).toMatch(/no text, no letters, no calligraphy/i);
    expect(prompt).toMatch(/no people/i);
    expect(prompt).toMatch(/diffuse/i);
  });
});

describe("runner helpers", () => {
  it("derives the texture base name and output dir from the albedo texture", () => {
    const target = detailTextureTarget(baseItem(), MONUMENT);
    expect(target.baseName).toBe("test-frieze");
    expect(target.outDir).toBe(`public/textures/heritage/${MONUMENT}/details`);
  });

  it("picks pierced lacquer options for friezes and solid plaster for pillars", () => {
    expect(bakeOptionsForItem(baseItem()).alphaLumaThreshold).toBe(30);
    expect(bakeOptionsForItem(baseItem()).materialKind).toBe("lacquer_gold");
    const pillar = bakeOptionsForItem(baseItem({ id: "pillar-relief-panels" }));
    expect(pillar.alphaLumaThreshold).toBeUndefined();
    expect(pillar.materialKind).toBe("plaster");
  });

  it("loads and validates the manifest from disk and errors when missing", () => {
    const repoRoot = makeRepo([baseItem()]);
    expect(loadDetailManifest(repoRoot, MONUMENT).monument).toBe(MONUMENT);
    expect(() => loadDetailManifest(repoRoot, "no-such-monument")).toThrow(/not found/);
  });
});

describe("runDetailStage", () => {
  it("dry-run plans Nano Banana calls with cost and calls no API", async () => {
    const repoRoot = makeRepo([baseItem(), heroItem()]);
    const report = await runDetailStage({
      monument: MONUMENT,
      repoRoot,
      dryRun: true,
      apiKey: FAKE_KEY,
      fetchImpl: forbiddenFetch,
      loadEnv: false,
    });
    expect(report.dryRun).toBe(true);
    expect(report.plannedCalls).toBe(1);
    expect(report.nanoBananaCalls).toBe(0);
    expect(report.estimatedCostUsd).toBeGreaterThan(0);
    const relief = report.items.find((i) => i.id === "test-frieze")!;
    expect(relief.status).toBe("planned_call");
    expect(relief.aspectRatio).toBe("21:9");
    expect(relief.imageSize).toBe("1K");
    expect(relief.estimatedCostUsd).toBeGreaterThan(0);
    expect(report.items.find((i) => i.id === "test-lantern")?.status).toBe("delegated_hero_sculpt");
    expect(report.ok).toBe(false);
    expect(report.gates.find((g) => g.id === "D4_asset_paths")?.passed).toBe(false);
  });

  it("dry-run reports cache hits at $0 and passes all four gates when textures exist", async () => {
    const repoRoot = makeRepo([baseItem(), plaqueItem(), heroItem()]);
    const sharp = loadSharp();
    const png = await sharp(syntheticRgb(64, 64), { raw: { width: 64, height: 64, channels: 3 } })
      .webp()
      .toBuffer();
    for (const item of [baseItem(), plaqueItem()]) {
      for (const texture of item.textures) writeFile(join(repoRoot, texture), png);
    }
    const report = await runDetailStage({
      monument: MONUMENT,
      repoRoot,
      dryRun: true,
      apiKey: FAKE_KEY,
      fetchImpl: forbiddenFetch,
      loadEnv: false,
    });
    expect(report.plannedCalls).toBe(0);
    expect(report.nanoBananaCalls).toBe(0);
    expect(report.estimatedCostUsd).toBe(0);
    expect(report.cacheHits).toBe(1);
    expect(report.items.find((i) => i.id === "test-frieze")?.status).toBe("cache_hit");
    expect(report.items.find((i) => i.id === "test-plaque")?.status).toBe("plaque_deterministic");
    expect(report.items.find((i) => i.id === "test-lantern")?.status).toBe("delegated_hero_sculpt");
    expect(report.gates.every((g) => g.passed)).toBe(true);
    expect(report.ok).toBe(true);
  });

  it("live mode calls Nano Banana once, caches the raw image, bakes PBR maps and passes gates", async () => {
    const repoRoot = makeRepo([baseItem(), plaqueItem(), heroItem()]);
    const png = await loadSharp()(syntheticRgb(32, 32), { raw: { width: 32, height: 32, channels: 3 } })
      .webp()
      .toBuffer();
    writeFile(join(repoRoot, plaqueItem().textures[0]!), png);
    const calls: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
    const report = await runDetailStage({
      monument: MONUMENT,
      repoRoot,
      apiKey: FAKE_KEY,
      fetchImpl: imageFetch(calls),
      loadEnv: false,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.headers["x-goog-api-key"]).toBe(FAKE_KEY);
    expect(calls[0]!.url).not.toContain(FAKE_KEY);
    const body = JSON.parse(calls[0]!.body) as {
      generationConfig: { responseModalities: string[]; imageConfig: Record<string, string> };
    };
    expect(body.generationConfig.responseModalities).toEqual(["IMAGE"]);
    expect(body.generationConfig.imageConfig.imageSize).toBe("1K");

    expect(report.nanoBananaCalls).toBe(1);
    expect(report.estimatedCostUsd).toBeGreaterThan(0);
    const relief = report.items.find((i) => i.id === "test-frieze")!;
    expect(relief.status).toBe("generated");
    expect(relief.cacheFile).toBe(`orchestrator/cache/details/${MONUMENT}/test-frieze.png`);
    expect(existsSync(join(repoRoot, relief.cacheFile!))).toBe(true);
    for (const texture of baseItem().textures) {
      expect(existsSync(join(repoRoot, texture)), texture).toBe(true);
    }
    expect(report.gates.every((g) => g.passed)).toBe(true);
    expect(report.ok).toBe(true);
  });

  it("live mode bakes from a cached raw image without calling the API", async () => {
    const repoRoot = makeRepo([baseItem(), plaqueItem(), heroItem()]);
    const png = await loadSharp()(syntheticRgb64(), { raw: { width: 64, height: 64, channels: 3 } })
      .webp()
      .toBuffer();
    writeFile(join(repoRoot, plaqueItem().textures[0]!), png);
    writeFile(
      join(repoRoot, "orchestrator", "cache", "details", MONUMENT, "test-frieze.png"),
      await syntheticPng(),
    );
    const report = await runDetailStage({
      monument: MONUMENT,
      repoRoot,
      apiKey: FAKE_KEY,
      fetchImpl: forbiddenFetch,
      loadEnv: false,
    });
    expect(report.nanoBananaCalls).toBe(0);
    const relief = report.items.find((i) => i.id === "test-frieze")!;
    expect(relief.status).toBe("cache_hit");
    expect(relief.textures).toHaveLength(3);
    expect(report.gates.every((g) => g.passed)).toBe(true);
  });

  it("blocks the call when maxNanoBananaCalls is exceeded", async () => {
    const repoRoot = makeRepo([baseItem()]);
    const report = await runDetailStage({
      monument: MONUMENT,
      repoRoot,
      apiKey: FAKE_KEY,
      fetchImpl: forbiddenFetch,
      maxNanoBananaCalls: 0,
      loadEnv: false,
    });
    expect(report.nanoBananaCalls).toBe(0);
    expect(report.items[0]?.status).toBe("budget_exceeded");
    expect(report.ok).toBe(false);
    expect(report.issues.some((issue) => issue.includes("budget exceeded"))).toBe(true);
  });

  it("blocks the call when maxDetailCostUsd is exceeded", async () => {
    const repoRoot = makeRepo([baseItem()]);
    const report = await runDetailStage({
      monument: MONUMENT,
      repoRoot,
      apiKey: FAKE_KEY,
      fetchImpl: forbiddenFetch,
      maxDetailCostUsd: 0.01,
      loadEnv: false,
    });
    expect(report.nanoBananaCalls).toBe(0);
    expect(report.items[0]?.status).toBe("budget_exceeded");
    expect(report.ok).toBe(false);
  });

  it("never calls Nano Banana for plaque_decal and reports missing deterministic assets", async () => {
    const repoRoot = makeRepo([plaqueItem()]);
    const report = await runDetailStage({
      monument: MONUMENT,
      repoRoot,
      dryRun: true,
      apiKey: FAKE_KEY,
      fetchImpl: forbiddenFetch,
      loadEnv: false,
    });
    const plaque = report.items[0]!;
    expect(plaque.tier).toBe("plaque_decal");
    expect(plaque.status).toBe("plaque_missing_assets");
    expect(plaque.note).toMatch(/never AI/);
    expect(report.plannedCalls).toBe(0);
  });

  it("uses the default budget constants of 6 calls and $0.60", async () => {
    const repoRoot = makeRepo([heroItem()]);
    const report = await runDetailStage({
      monument: MONUMENT,
      repoRoot,
      dryRun: true,
      loadEnv: false,
    });
    expect(report.budget.maxNanoBananaCalls).toBe(DEFAULT_MAX_NANO_BANANA_CALLS);
    expect(report.budget.maxDetailCostUsd).toBe(DEFAULT_MAX_DETAIL_COST_USD);
  });

  it("attaches a Stage 0 reference photo when the manifest cites a real photo id", async () => {
    const repoRoot = makeRepo([baseItem({ referencePhotoIds: ["real-photo-id"] })]);
    writeFile(
      join(repoRoot, "texture-pipeline", "SOURCES", MONUMENT, "ref-photos", "real.jpg"),
      await syntheticPng(),
    );
    writeFile(
      join(repoRoot, "texture-pipeline", "SOURCES", MONUMENT, "ref-photos", "MANIFEST.json"),
      JSON.stringify({
        photos: [
          {
            id: "real-photo-id",
            localPath: `texture-pipeline/SOURCES/${MONUMENT}/ref-photos/real.jpg`,
          },
        ],
      }),
    );
    const calls: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
    const report = await runDetailStage({
      monument: MONUMENT,
      repoRoot,
      apiKey: FAKE_KEY,
      fetchImpl: imageFetch(calls),
      loadEnv: false,
    });
    expect(report.items[0]?.referencePhotoPath).toContain("real.jpg");
    const body = JSON.parse(calls[0]!.body) as {
      contents: Array<{ parts: Array<Record<string, unknown>> }>;
    };
    expect(body.contents[0]?.parts).toHaveLength(2);
    expect(body.contents[0]?.parts[1]).toHaveProperty("inlineData.mimeType", "image/jpeg");
  });
});

function syntheticRgb64(): Buffer {
  return syntheticRgb(64, 64);
}
