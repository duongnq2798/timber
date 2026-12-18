import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  buildComponentDetailAuditPrompt,
  DEFAULT_MAX_DETAIL_TRIANGLES,
  evaluateDetailManifest,
  parseComponentDetailPlan,
} from "../src/detail/audit";
import {
  DetailManifestSchema,
  type DetailManifest,
  type DetailManifestItem,
} from "../src/detail/types";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..");
const manifestPath = join(repoRoot, "data", "monuments", "khue-van-cac.detail.json");

function baseItem(overrides: Partial<DetailManifestItem> = {}): DetailManifestItem {
  return {
    id: "item-1",
    partId: "pillars",
    titleVi: "Phù điêu trụ",
    titleEn: "Pillar relief",
    missingFromRef: "Stage 5 pillars are plain plaster",
    tier: "modular_relief",
    referencePhotoIds: ["photo-1"],
    instanceCount: 16,
    instanced: true,
    castShadow: false,
    estimatedTriangles: 192,
    targetFaceNotes: "all four pillar faces",
    textures: [],
    triangles: 192,
    verifiedAgainstRef: true,
    ...overrides,
  };
}

function baseManifest(items: DetailManifestItem[]): DetailManifest {
  return {
    monument: "khue-van-cac",
    version: "1.0.0",
    finishTab: "heritage",
    maxAddedTriangles: DEFAULT_MAX_DETAIL_TRIANGLES,
    items,
  };
}

function planJson(): string {
  return JSON.stringify({
    monument: "khue-van-cac",
    stage: "component_detail",
    generatedAt: "2026-12-18T00:00:00.000Z",
    components: [
      {
        id: "hoanh-phi-plaques",
        partId: "upperWalls",
        titleVi: "Hoành phi",
        titleEn: "Hoành phi plaques",
        missingFromRef: "plain red walls",
        tier: "plaque_decal",
        referencePhotoIds: ["photo-1"],
        instanceCount: 2,
        instanced: false,
        castShadow: false,
        estimatedTriangles: 24,
        targetFaceNotes: "front and back upper walls",
      },
    ],
  });
}

describe("buildComponentDetailAuditPrompt", () => {
  it("names the monument, partId and reference photo labels", () => {
    const prompt = buildComponentDetailAuditPrompt("khue-van-cac", "pillars", [
      "kvc-photo-pillar-relief-front",
      "kvc-photo-pillar-relief-oblique",
    ]);
    expect(prompt).toContain("khue-van-cac");
    expect(prompt).toContain('"pillars"');
    expect(prompt).toContain("kvc-photo-pillar-relief-front");
    expect(prompt).toContain("kvc-photo-pillar-relief-oblique");
  });

  it("describes all three tiers and bans Meshy for Hán-Nôm characters", () => {
    const prompt = buildComponentDetailAuditPrompt("khue-van-cac", "upperWalls", ["photo-1"]);
    expect(prompt).toContain("plaque_decal");
    expect(prompt).toContain("modular_relief");
    expect(prompt).toContain("hero_sculpt");
    expect(prompt).toContain("NEVER use Meshy 3D");
    expect(prompt).toContain('"instanced": true');
    expect(prompt).toContain('"castShadow": false');
  });

  it("handles an empty reference photo list without crashing", () => {
    const prompt = buildComponentDetailAuditPrompt("khue-van-cac", "pillars", []);
    expect(prompt).toContain("(none supplied)");
  });
});

describe("parseComponentDetailPlan", () => {
  it("parses a bare JSON object", () => {
    const plan = parseComponentDetailPlan(planJson());
    expect(plan.monument).toBe("khue-van-cac");
    expect(plan.stage).toBe("component_detail");
    expect(plan.components).toHaveLength(1);
    expect(plan.components[0]?.tier).toBe("plaque_decal");
  });

  it("parses a markdown ```json fence with surrounding prose", () => {
    const raw = `Here is the plan:\n\`\`\`json\n${planJson()}\n\`\`\`\nDone.`;
    const plan = parseComponentDetailPlan(raw);
    expect(plan.components[0]?.id).toBe("hoanh-phi-plaques");
  });

  it("rejects invalid JSON", () => {
    expect(() => parseComponentDetailPlan("not json at all")).toThrow(/not valid JSON/);
  });

  it("rejects a plan that fails schema validation", () => {
    const bad = JSON.parse(planJson());
    bad.components[0].referencePhotoIds = [];
    expect(() => parseComponentDetailPlan(JSON.stringify(bad))).toThrow(/failed validation/);
  });
});

describe("evaluateDetailManifest", () => {
  it("passes a valid manifest and reports the total triangles", () => {
    const result = evaluateDetailManifest(baseManifest([baseItem()]));
    expect(result.ok).toBe(true);
    expect(result.totalTriangles).toBe(192);
    expect(result.issues).toEqual([]);
    expect(result.gates.map((g) => g.id)).toEqual([
      "D1_triangle_budget",
      "D2_instancing_and_shadow",
      "D3_reference_grounding",
      "D4_asset_paths",
    ]);
    expect(result.gates.every((g) => g.passed)).toBe(true);
  });

  it("fails D1 when total triangles exceed the 25,000 budget", () => {
    const result = evaluateDetailManifest(
      baseManifest([baseItem({ triangles: 30_000 })]),
    );
    expect(result.ok).toBe(false);
    expect(result.totalTriangles).toBe(30_000);
    expect(result.gates.find((g) => g.id === "D1_triangle_budget")?.passed).toBe(false);
    expect(result.issues.some((i) => i.includes("exceed budget"))).toBe(true);
  });

  it("honours a custom maxTriangles option", () => {
    const result = evaluateDetailManifest(baseManifest([baseItem({ triangles: 500 })]), {
      maxTriangles: 400,
    });
    expect(result.ok).toBe(false);
    expect(result.gates.find((g) => g.id === "D1_triangle_budget")?.passed).toBe(false);
  });

  it("fails D2 when multi-instance modular_relief is not instanced", () => {
    const result = evaluateDetailManifest(baseManifest([baseItem({ instanced: false })]));
    expect(result.ok).toBe(false);
    expect(result.gates.find((g) => g.id === "D2_instancing_and_shadow")?.passed).toBe(false);
    expect(result.issues.some((i) => i.includes("must be instanced"))).toBe(true);
  });

  it("fails D2 when modular_relief casts shadows", () => {
    const result = evaluateDetailManifest(baseManifest([baseItem({ castShadow: true })]));
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.includes("castShadow false"))).toBe(true);
  });

  it("fails D2 when a plaque_decal casts shadows", () => {
    const decal = baseItem({
      tier: "plaque_decal",
      instanceCount: 2,
      instanced: false,
      castShadow: true,
    });
    const result = evaluateDetailManifest(baseManifest([decal]));
    expect(result.ok).toBe(false);
    expect(result.gates.find((g) => g.id === "D2_instancing_and_shadow")?.passed).toBe(false);
    expect(result.issues.some((i) => i.includes("plaque_decal must have castShadow false"))).toBe(
      true,
    );
  });

  it("fails D3 when an item is not verified against references", () => {
    const result = evaluateDetailManifest(
      baseManifest([baseItem({ verifiedAgainstRef: false })]),
    );
    expect(result.ok).toBe(false);
    expect(result.gates.find((g) => g.id === "D3_reference_grounding")?.passed).toBe(false);
  });

  it("rejects an item that cites no reference photos at schema validation", () => {
    const manifest = baseManifest([baseItem()]);
    const item = { ...manifest.items[0]!, referencePhotoIds: [] };
    expect(() => evaluateDetailManifest({ ...manifest, items: [item] })).toThrow();
  });

  it("skips D4 when no baseDir is supplied", () => {
    const result = evaluateDetailManifest(
      baseManifest([baseItem({ textures: ["public/missing.webp"] })]),
    );
    expect(result.ok).toBe(true);
    expect(result.gates.find((g) => g.id === "D4_asset_paths")?.detail).toMatch(/skipped/);
  });

  it("checks texture and model paths on disk when baseDir is supplied", () => {
    const dir = mkdtempSync(join(tmpdir(), "detail-assets-"));
    mkdirSync(join(dir, "textures"), { recursive: true });
    writeFileSync(join(dir, "textures", "ok.webp"), "x");
    const good = baseManifest([
      baseItem({ textures: ["textures/ok.webp"], modelPath: "textures/ok.webp" }),
    ]);
    expect(evaluateDetailManifest(good, { baseDir: dir }).ok).toBe(true);

    const bad = baseManifest([
      baseItem({ textures: ["textures/ok.webp", "textures/missing.webp"] }),
    ]);
    const result = evaluateDetailManifest(bad, { baseDir: dir });
    expect(result.ok).toBe(false);
    expect(result.gates.find((g) => g.id === "D4_asset_paths")?.passed).toBe(false);
    expect(result.issues.some((i) => i.includes("textures/missing.webp"))).toBe(true);
  });
});

describe("khue-van-cac.detail.json manifest", () => {
  it("validates against DetailManifestSchema with all 5 component upgrades", () => {
    const raw = JSON.parse(readFileSync(manifestPath, "utf8"));
    const manifest = DetailManifestSchema.parse(raw);
    expect(manifest.monument).toBe("khue-van-cac");
    expect(manifest.finishTab).toBe("heritage");
    expect(manifest.items.map((i) => i.id)).toEqual([
      "pillar-relief-panels",
      "hoanh-phi-plaques",
      "cau-doi-couplets",
      "gallery-carved-frieze",
      "sun-window-lantern",
      "dau-dao-corner-finials",
    ]);
    const tiers = manifest.items.map((i) => i.tier);
    expect(tiers).toContain("modular_relief");
    expect(tiers).toContain("plaque_decal");
    expect(tiers).toContain("hero_sculpt");
  });

  it("passes the deterministic gates on disk and stays within the 25,000 triangle budget", () => {
    const raw = JSON.parse(readFileSync(manifestPath, "utf8"));
    const manifest = DetailManifestSchema.parse(raw);
    const result = evaluateDetailManifest(manifest, { baseDir: repoRoot });
    expect(result.ok).toBe(true);
    expect(result.totalTriangles).toBeLessThanOrEqual(DEFAULT_MAX_DETAIL_TRIANGLES);
    const assetGate = result.gates.find((g) => g.id === "D4_asset_paths");
    expect(assetGate?.passed).toBe(true);
    expect(assetGate?.detail).toBe("all referenced assets exist");
  });

  it("lists every manifest texture and finds each file on disk", () => {
    const raw = JSON.parse(readFileSync(manifestPath, "utf8"));
    const manifest = DetailManifestSchema.parse(raw);
    const textures = manifest.items.flatMap((item) => item.textures);
    expect(textures).toContain(
      "public/textures/heritage/khue-van-cac/details/hoanh-phi-emissive.webp",
    );
    expect(textures).toContain(
      "public/textures/heritage/khue-van-cac/details/cau-doi-left-emissive.webp",
    );
    expect(textures).toContain(
      "public/textures/heritage/khue-van-cac/details/cau-doi-right-emissive.webp",
    );
    for (const side of ["side-left", "side-right"]) {
      for (const map of ["albedo", "normal", "emissive"]) {
        expect(textures).toContain(
          `public/textures/heritage/khue-van-cac/details/cau-doi-${side}-${map}.webp`,
        );
      }
    }
    for (const texture of textures) {
      expect(existsSync(join(repoRoot, texture)), texture).toBe(true);
    }
  });

  it("records 8 câu đối boards (96 triangles) across all four faces", () => {
    const raw = JSON.parse(readFileSync(manifestPath, "utf8"));
    const manifest = DetailManifestSchema.parse(raw);
    const couplets = manifest.items.find((item) => item.id === "cau-doi-couplets");
    expect(couplets?.instanceCount).toBe(8);
    expect(couplets?.triangles).toBe(96);
    expect(couplets?.textures).toHaveLength(12);
  });
});
