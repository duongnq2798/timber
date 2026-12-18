import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findBaseGeometryBlockers } from "../src/detail/audit.js";
import {
  DEFAULT_MAX_DETAIL_TRIANGLES,
  evaluateDetailManifest,
} from "../src/detail/audit.js";
import {
  DetailManifestSchema,
  EPISTEMIC_TIER_MATRIX,
  type DetailManifest,
  type DetailManifestItem,
} from "../src/detail/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..");
const realManifestPath = join(repoRoot, "data", "monuments", "khue-van-cac.detail.json");
const realPartManifestPath = join(repoRoot, "data", "monuments", "khue-van-cac.manifest.json");

function baseItem(overrides: Partial<DetailManifestItem> = {}): DetailManifestItem {
  return {
    id: "pillar-relief-panels",
    partId: "pillars",
    titleVi: "Phù điêu trụ",
    titleEn: "Pillar relief",
    missingFromRef: "Stage 5 pillars are plain plaster",
    tier: "modular_relief",
    referencePhotoIds: ["photo-1"],
    instanceCount: 2,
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

function observed(overrides: Partial<{ evidencePhotoIds: string[] }> = {}) {
  const expected = EPISTEMIC_TIER_MATRIX.observed_geometry;
  return {
    tier: "observed_geometry" as const,
    extendedMatrix: expected.extendedMatrix,
    crmDig: expected.crmDig,
    confidence: 0.9,
    evidencePhotoIds: overrides.evidencePhotoIds ?? ["photo-1"],
  };
}

function aiDetail() {
  const expected = EPISTEMIC_TIER_MATRIX.ai_detail;
  return {
    tier: "ai_detail" as const,
    extendedMatrix: expected.extendedMatrix,
    crmDig: expected.crmDig,
    confidence: 0.6,
    evidencePhotoIds: [],
  };
}

function gateOf(result: ReturnType<typeof evaluateDetailManifest>, id: string) {
  return result.gates.find((gate) => gate.id === id);
}

describe("D7_epistemic_provenance", () => {
  it("passes when every item's tier, Extended Matrix and CRMdig agree", () => {
    const result = evaluateDetailManifest(
      baseManifest([baseItem({ epistemicProvenance: aiDetail() })]),
    );
    const gate = gateOf(result, "D7_epistemic_provenance");
    expect(gate?.passed).toBe(true);
  });

  it("catches fixture 1: ai_detail on a Hán-Nôm plaque_decal", () => {
    const result = evaluateDetailManifest(
      baseManifest([
        baseItem({
          id: "hoanh-phi-plaques",
          tier: "plaque_decal",
          instanced: false,
          epistemicProvenance: aiDetail(),
        }),
      ]),
    );
    const gate = gateOf(result, "D7_epistemic_provenance");
    expect(gate?.passed).toBe(false);
    expect(gate?.detail).toMatch(/ai_detail is banned on Hán-Nôm plaque_decals/);
    expect(result.ok).toBe(false);
  });

  it("catches fixture 2: tier / Extended Matrix / CRMdig mismatch", () => {
    const mismatched = { ...aiDetail(), extendedMatrix: "US" as const, crmDig: "D11" as const };
    const result = evaluateDetailManifest(
      baseManifest([baseItem({ epistemicProvenance: mismatched })]),
    );
    const gate = gateOf(result, "D7_epistemic_provenance");
    expect(gate?.passed).toBe(false);
    expect(gate?.detail).toMatch(/must map to USVn\/D10, got US\/D11/);
  });

  it("catches fixture 3: observed_geometry without a bound evidence photo", () => {
    const result = evaluateDetailManifest(
      baseManifest([baseItem({ epistemicProvenance: observed({ evidencePhotoIds: [] }) })]),
    );
    const gate = gateOf(result, "D7_epistemic_provenance");
    expect(gate?.passed).toBe(false);
    expect(gate?.detail).toMatch(/observed_geometry requires at least one bound evidence photo/);
  });

  it("catches observed evidence photos that are not among the item's references", () => {
    const result = evaluateDetailManifest(
      baseManifest([
        baseItem({ epistemicProvenance: observed({ evidencePhotoIds: ["other-photo"] }) }),
      ]),
    );
    const gate = gateOf(result, "D7_epistemic_provenance");
    expect(gate?.passed).toBe(false);
    expect(gate?.detail).toMatch(/not among the item's referencePhotoIds/);
  });
});

describe("D8_instance_consistency", () => {
  it("passes when instances.length matches instanceCount and forks are named", () => {
    const result = evaluateDetailManifest(
      baseManifest([
        baseItem({
          template: { id: "tpl-a", forkThresholdMm: 15 },
          instances: [
            { id: "a-1", deviationMm: 2 },
            { id: "a-2", deviationMm: 22, variantId: "tpl-a-fork-2" },
          ],
        }),
      ]),
    );
    const gate = gateOf(result, "D8_instance_consistency");
    expect(gate?.passed).toBe(true);
  });

  it("catches instances.length !== instanceCount", () => {
    const result = evaluateDetailManifest(
      baseManifest([
        baseItem({
          instanceCount: 4,
          template: { id: "tpl-a", forkThresholdMm: 15 },
          instances: [
            { id: "a-1", deviationMm: 0 },
            { id: "a-2", deviationMm: 0 },
          ],
        }),
      ]),
    );
    const gate = gateOf(result, "D8_instance_consistency");
    expect(gate?.passed).toBe(false);
    expect(gate?.detail).toMatch(/instances.length 2 !== instanceCount 4/);
  });

  it("catches a deviation over forkThresholdMm without a variantId fork", () => {
    const result = evaluateDetailManifest(
      baseManifest([
        baseItem({
          template: { id: "tpl-a", forkThresholdMm: 15 },
          instances: [
            { id: "a-1", deviationMm: 30 },
            { id: "a-2", deviationMm: 0 },
          ],
        }),
      ]),
    );
    const gate = gateOf(result, "D8_instance_consistency");
    expect(gate?.passed).toBe(false);
    expect(gate?.detail).toMatch(/no variantId fork/);
  });

  it("catches an unphotographed face claiming observed_geometry", () => {
    const result = evaluateDetailManifest(
      baseManifest([
        baseItem({
          epistemicProvenance: observed(),
          template: { id: "tpl-a", forkThresholdMm: 15 },
          instances: [
            {
              id: "a-1",
              deviationMm: 0,
              provenanceOverride: observed({ evidencePhotoIds: [] }),
            },
            { id: "a-2", deviationMm: 0 },
          ],
        }),
      ]),
    );
    const gate = gateOf(result, "D8_instance_consistency");
    expect(gate?.passed).toBe(false);
    expect(gate?.detail).toMatch(
      /unphotographed face claims observed_geometry without a bound photo proof/,
    );
  });
});

describe("committed Khuê Văn Các provenance", () => {
  const detail = DetailManifestSchema.parse(JSON.parse(readFileSync(realManifestPath, "utf8")));
  const partManifest: {
    parts: Array<{
      id: string;
      paramKeys: string[];
      extraParamKeys?: string[];
      epistemicProvenance?: { tier: string };
    }>;
  } = JSON.parse(readFileSync(realPartManifestPath, "utf8"));

  it("passes D7 and D8 on the real detail manifest", () => {
    const result = evaluateDetailManifest(detail, { baseDir: repoRoot });
    const d7 = gateOf(result, "D7_epistemic_provenance");
    const d8 = gateOf(result, "D8_instance_consistency");
    expect(d7?.passed).toBe(true);
    expect(d8?.passed).toBe(true);
  });

  it("bans ai_detail on the Hán-Nôm plaques and couplets by commitment", () => {
    for (const item of detail.items) {
      if (item.tier === "plaque_decal") {
        expect(
          item.epistemicProvenance?.tier,
          `plaque_decal item ${item.id}`,
        ).not.toBe("ai_detail");
      }
    }
  });

  it("fixes the vacuous sourced bug: lowerBeams, galleryFloor and sunWindows carry real paradata", () => {
    const byId = new Map(partManifest.parts.map((part) => [part.id, part]));
    // These three parts have empty paramKeys (the old vacuous-"sourced" bug);
    // their knowledge state now comes from the declared epistemic tier.
    expect(byId.get("lowerBeams")?.paramKeys).toEqual([]);
    expect(byId.get("galleryFloor")?.paramKeys).toEqual([]);
    expect(byId.get("sunWindows")?.paramKeys).toEqual([]);
    expect(byId.get("lowerBeams")?.epistemicProvenance?.tier).toBe("architectural_inference");
    expect(byId.get("galleryFloor")?.epistemicProvenance?.tier).toBe("architectural_inference");
    expect(byId.get("sunWindows")?.epistemicProvenance?.tier).toBe("observed_geometry");
  });

  it("keeps D6 free of base-geometry blockers on the committed coverage", () => {
    expect(findBaseGeometryBlockers(detail.componentCoverage ?? [])).toEqual([]);
    const result = evaluateDetailManifest(detail, { baseDir: repoRoot });
    expect(gateOf(result, "D6_no_base_geometry_blocker")?.passed).toBe(true);
  });
});
