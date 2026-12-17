import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { decodeRgb, type DecodedRgb } from "../src/calibrate";
import { labToSrgb8, srgb8ToLab } from "../src/color";
import {
  MAX_BUDGET_BYTES,
  evaluateMaterial,
  evaluateMonument,
  gateAlbedoLuminance,
  gateColorDeltaE,
  gateNormalOpenGl,
  gatePhysicalRoughness,
  gatePotAndBudget,
  gateSeamlessTiling,
  seamScore,
} from "../src/eval";
import { packMaterial, writeManifest, writePackedMaterial } from "../src/pack";
import { materialsYamlPath, outMonumentDir } from "../src/paths";
import {
  EvalReportSchema,
  SEMANTIC_MATERIAL_IDS,
  loadMaterialsManifest,
  type MaterialSpec,
} from "../src/schema";
import { syncHeritageTextures } from "../src/sync";
import { horizontalGradient, solidImage } from "./helpers";

const manifest = loadMaterialsManifest(materialsYamlPath("chua-mot-cot"));
const baseSpec = manifest.materials[0]!;

function withSpec(overrides: Partial<MaterialSpec>): MaterialSpec {
  return { ...baseSpec, ...overrides };
}

function mapsOf(
  albedo: DecodedRgb,
  normal: DecodedRgb,
  orm: DecodedRgb,
): { albedo: DecodedRgb; normal: DecodedRgb; orm: DecodedRgb; bytes: { albedo: number; normal: number; orm: number } } {
  return {
    albedo,
    normal,
    orm,
    bytes: { albedo: albedo.data.length, normal: normal.data.length, orm: orm.data.length },
  };
}

const FLAT_NORMAL = solidImage(8, 8, [128, 128, 255]);
const MID_ALBEDO = solidImage(8, 8, [128, 128, 128]);
const MID_GREY_LAB = srgb8ToLab([128, 128, 128]);
const GOOD_ORM = solidImage(8, 8, [255, 204, 0]);

describe("Gate 1 — albedo luminance", () => {
  it("passes a mid-grey albedo inside [45, 240]", () => {
    const gate = gateAlbedoLuminance(MID_ALBEDO);
    expect(gate.ok).toBe(true);
    expect(gate.metrics.inRangeFraction).toBe(1);
  });

  it("passes boundary values 45 and 240", () => {
    expect(gateAlbedoLuminance(solidImage(4, 4, [45, 45, 45])).ok).toBe(true);
    expect(gateAlbedoLuminance(solidImage(4, 4, [240, 240, 240])).ok).toBe(true);
  });

  it("fails on crushed black shadows (< 30 sRGB)", () => {
    const gate = gateAlbedoLuminance(solidImage(8, 8, [10, 10, 10]));
    expect(gate.ok).toBe(false);
    expect(gate.metrics.deadFraction).toBe(1);
  });

  it("fails on blown highlights (> 240 sRGB)", () => {
    const gate = gateAlbedoLuminance(solidImage(8, 8, [250, 250, 250]));
    expect(gate.ok).toBe(false);
    expect(gate.metrics.blownFraction).toBe(1);
  });

  it("fails when more than 0.5% of pixels are dead", () => {
    const image = solidImage(10, 10, [128, 128, 128]);
    for (let index = 0; index < 3 * 3; index += 1) {
      image.data[index * 3] = 5;
      image.data[index * 3 + 1] = 5;
      image.data[index * 3 + 2] = 5;
    }
    const gate = gateAlbedoLuminance(image);
    expect(gate.ok).toBe(false);
    expect(gate.metrics.deadFraction).toBeCloseTo(0.09, 2);
  });
});

describe("Gate 2 — seamless tiling", () => {
  it("passes a uniform image with zero seam deviation", () => {
    expect(seamScore(MID_ALBEDO)).toBe(0);
    const gate = gateSeamlessTiling(MID_ALBEDO, FLAT_NORMAL, { tileable: true });
    expect(gate.ok).toBe(true);
    expect(gate.metrics.worst).toBe(0);
  });

  it("fails when the left and right albedo edges do not match", () => {
    const broken = solidImage(8, 8, [128, 128, 128]);
    for (let y = 0; y < 8; y += 1) {
      const left = y * 8 * 3;
      const right = (y * 8 + 7) * 3;
      broken.data[left] = 0;
      broken.data[left + 1] = 0;
      broken.data[left + 2] = 0;
      broken.data[right] = 255;
      broken.data[right + 1] = 255;
      broken.data[right + 2] = 255;
    }
    const gate = gateSeamlessTiling(broken, FLAT_NORMAL, { tileable: true });
    expect(gate.ok).toBe(false);
    expect(Number(gate.metrics.albedoSeam)).toBeGreaterThan(0.06);
  });

  it("fails when the normal map has a seam", () => {
    const brokenNormal = solidImage(8, 8, [128, 128, 255]);
    for (let x = 0; x < 8; x += 1) {
      const bottom = ((7 * 8 + x) * 3);
      brokenNormal.data[bottom] = 250;
      brokenNormal.data[bottom + 1] = 250;
    }
    const gate = gateSeamlessTiling(MID_ALBEDO, brokenNormal, { tileable: true });
    expect(gate.ok).toBe(false);
    expect(Number(gate.metrics.normalSeam)).toBeGreaterThan(0.06);
  });

  it("skips non-tileable materials", () => {
    const broken = horizontalGradient(8, 8);
    const gate = gateSeamlessTiling(broken, broken, { tileable: false });
    expect(gate.ok).toBe(true);
    expect(gate.metrics.skipped).toBe(true);
  });
});

describe("Gate 3 — physical roughness and metalness", () => {
  const spec = withSpec({ roughnessRange: [0.68, 0.88], metalness: 0 });

  it("passes roughness inside the declared range with zero metalness", () => {
    const gate = gatePhysicalRoughness(GOOD_ORM, spec);
    expect(gate.ok).toBe(true);
    expect(gate.metrics.meanRoughness).toBeCloseTo(0.8, 2);
  });

  it("fails plastic-looking roughness below the range", () => {
    const orm = solidImage(8, 8, [255, 77, 0]);
    const gate = gatePhysicalRoughness(orm, spec);
    expect(gate.ok).toBe(false);
    expect(Number(gate.metrics.meanRoughness)).toBeLessThan(0.68);
  });

  it("fails when a dielectric picks up metalness", () => {
    const orm = solidImage(8, 8, [255, 204, 51]);
    const gate = gatePhysicalRoughness(orm, spec);
    expect(gate.ok).toBe(false);
    expect(gate.metrics.meanMetalness).toBeCloseTo(0.2, 2);
  });
});

describe("Gate 4 — normal map OpenGL +Y", () => {
  it("passes a flat +Z normal map with unit vectors", () => {
    const gate = gateNormalOpenGl(FLAT_NORMAL);
    expect(gate.ok).toBe(true);
    expect(gate.metrics.meanBlue).toBe(255);
    expect(gate.metrics.meanLength).toBeCloseTo(1, 2);
  });

  it("fails a DirectX-style normal pointing into -Z", () => {
    const gate = gateNormalOpenGl(solidImage(8, 8, [128, 128, 127]));
    expect(gate.ok).toBe(false);
    expect(Number(gate.metrics.meanBlue)).toBeLessThanOrEqual(128);
  });

  it("fails vectors whose length is far from 1", () => {
    const gate = gateNormalOpenGl(solidImage(8, 8, [0, 0, 255]));
    expect(gate.ok).toBe(false);
    expect(Number(gate.metrics.meanLength)).toBeGreaterThan(1.08);
  });
});

describe("Gate 5 — ground-truth colour distance", () => {
  it("passes when the albedo mean Lab matches targetLab", () => {
    const gate = gateColorDeltaE(MID_ALBEDO, {
      targetLab: MID_GREY_LAB,
      maxDeltaE: 18,
    });
    expect(gate.ok).toBe(true);
    expect(Number(gate.metrics.deltaE)).toBeLessThan(0.01);
  });

  it("fails when the albedo drifts far from the target hue", () => {
    const gate = gateColorDeltaE(MID_ALBEDO, {
      targetLab: [30, 40, -50],
      maxDeltaE: 18,
    });
    expect(gate.ok).toBe(false);
    expect(Number(gate.metrics.deltaE)).toBeGreaterThan(18);
  });

  it("uses the ref crop when one is provided and skips when no target exists", () => {
    const refCrop = solidImage(8, 8, [40, 40, 40]);
    const far = gateColorDeltaE(MID_ALBEDO, { refCrop, maxDeltaE: 18 });
    expect(far.ok).toBe(false);
    const same = gateColorDeltaE(MID_ALBEDO, { refCrop: MID_ALBEDO, maxDeltaE: 18 });
    expect(same.ok).toBe(true);
    const skipped = gateColorDeltaE(MID_ALBEDO, { maxDeltaE: 18 });
    expect(skipped.ok).toBe(true);
    expect(skipped.metrics.skipped).toBe(true);
  });
});

describe("Gate 6 — power-of-two and payload budget", () => {
  it("passes 512 and 1024 square maps inside 5 MB", () => {
    const gate = gatePotAndBudget({
      images: [
        { width: 512, height: 512 },
        { width: 1024, height: 1024 },
        { width: 512, height: 512 },
      ],
      totalMapBytes: 2 * 1024 * 1024,
    });
    expect(gate.ok).toBe(true);
  });

  it("fails non power-of-two or disallowed sizes", () => {
    const odd = gatePotAndBudget({
      images: [{ width: 500, height: 500 }],
      totalMapBytes: 1000,
    });
    expect(odd.ok).toBe(false);
    const small = gatePotAndBudget({
      images: [{ width: 256, height: 256 }],
      totalMapBytes: 1000,
    });
    expect(small.ok).toBe(false);
    const nonSquare = gatePotAndBudget({
      images: [{ width: 512, height: 1024 }],
      totalMapBytes: 1000,
    });
    expect(nonSquare.ok).toBe(false);
  });

  it("fails when the monument payload exceeds 5 MB", () => {
    const gate = gatePotAndBudget({
      images: [{ width: 512, height: 512 }],
      totalMapBytes: MAX_BUDGET_BYTES + 1,
    });
    expect(gate.ok).toBe(false);
    expect(gate.metrics.withinBudget).toBe(false);
  });
});

describe("evaluateMaterial", () => {
  const spec = withSpec({
    tileable: true,
    roughnessRange: [0.68, 0.88],
    metalness: 0,
    maxDeltaE: 18,
    targetLab: MID_GREY_LAB,
  });

  it("passes all six gates for a clean synthetic material", () => {
    const result = evaluateMaterial(
      spec,
      mapsOf(
        solidImage(512, 512, [128, 128, 128]),
        solidImage(512, 512, [128, 128, 255]),
        solidImage(512, 512, [255, 204, 0]),
      ),
      { totalMapBytes: 200_000 },
    );
    expect(result.ok).toBe(true);
    expect(result.gates.map((gate) => gate.gate)).toEqual([
      "albedo_luminance",
      "seamless_tiling",
      "physical_roughness",
      "normal_opengl",
      "color_delta_e",
      "pot_budget",
    ]);
  });

  it("fails the material and names the failing gates", () => {
    const result = evaluateMaterial(
      spec,
      mapsOf(
        solidImage(8, 8, [10, 10, 10]),
        solidImage(8, 8, [128, 128, 127]),
        solidImage(8, 8, [255, 77, 0]),
      ),
      { totalMapBytes: MAX_BUDGET_BYTES + 1 },
    );
    expect(result.ok).toBe(false);
    const failed = result.gates.filter((gate) => !gate.ok).map((gate) => gate.gate);
    expect(failed).toEqual([
      "albedo_luminance",
      "physical_roughness",
      "normal_opengl",
      "color_delta_e",
      "pot_budget",
    ]);
  });
});

describe("evaluateMonument end to end", () => {
  const monument = "unit-eval-test";

  it("packs synthetic maps for all seven materials, evaluates and writes a valid report", async () => {
    const entries = [];
    for (const spec of manifest.materials) {
      const size = spec.resolution;
      const target = spec.targetLab ?? [50, 0, 0];
      const albedo = solidImage(size, size, labToSrgb8(target));
      const normal = solidImage(size, size, [128, 128, 255]);
      const ao = solidImage(size, size, [255, 255, 255]);
      const midpoint = (spec.roughnessRange[0] + spec.roughnessRange[1]) / 2;
      const roughness = solidImage(size, size, [
        Math.round(midpoint * 255),
        Math.round(midpoint * 255),
        Math.round(midpoint * 255),
      ]);
      const packed = await packMaterial(spec, { albedo, normal, ao, roughness });
      entries.push(writePackedMaterial(monument, spec, packed));
    }
    writeManifest(monument, entries);
    try {
      const report = await evaluateMonument(monument, {
        materialsPath: materialsYamlPath("chua-mot-cot"),
      });
      expect(report.ok).toBe(true);
      expect(report.materials).toHaveLength(SEMANTIC_MATERIAL_IDS.length);
      expect(EvalReportSchema.parse(report).ok).toBe(true);
      expect(existsSync(path.join(outMonumentDir(monument), "eval-report.json"))).toBe(true);
    } finally {
      rmSync(outMonumentDir(monument), { recursive: true, force: true });
    }
  });

  it("refuses to sync when eval-report.json is missing or not ok", () => {
    const monument = "unit-sync-test";
    const dir = outMonumentDir(monument);
    rmSync(dir, { recursive: true, force: true });
    expect(() => syncHeritageTextures(monument)).toThrow(/Missing/);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      path.join(dir, "eval-report.json"),
      JSON.stringify({
        monument,
        generatedAt: new Date().toISOString(),
        ok: false,
        totalMapBytes: 0,
        maxBudgetBytes: MAX_BUDGET_BYTES,
        materials: SEMANTIC_MATERIAL_IDS.map((id) => ({ id, ok: false, gates: [] })),
      }),
    );
    try {
      expect(() => syncHeritageTextures(monument)).toThrow(/not ok/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("decodeRgb", () => {
  it("decodes a WebP buffer to RGB pixels", async () => {
    const { encodeAlbedoWebp } = await import("../src/pack");
    const buffer = await encodeAlbedoWebp(solidImage(4, 4, [128, 128, 128]));
    const decoded = await decodeRgb(buffer);
    expect(decoded.width).toBe(4);
    expect(decoded.data.length).toBe(4 * 4 * 3);
  });
});
