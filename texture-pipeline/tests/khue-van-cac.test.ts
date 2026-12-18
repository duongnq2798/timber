import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  KHUE_VAN_CAC_CROP_BOXES,
  KHUE_VAN_CAC_REFERENCE_IMAGE_PATH,
} from "../scripts/crop-refs";
import { labToSrgb8 } from "../src/color";
import { evaluateMaterial } from "../src/eval";
import {
  materialsYamlPath,
  refCropsDir,
  sculptsYamlPath,
} from "../src/paths";
import {
  ALL_SEMANTIC_MATERIAL_IDS,
  EvalReportSchema,
  SemanticMaterialIdSchema,
  TextureManifestSchema,
  loadMaterialsManifest,
  parseMaterialsManifest,
  requiredMaterialIds,
} from "../src/schema";
import { loadSculptsManifest } from "../src/sculpt-schema";
import { solidImage } from "./helpers";

const KVC_IDS = [
  "lacquer_red",
  "lime_plaster",
  "terracotta_tile",
  "limestone",
  "brick_tread",
  "lim_wood",
];

describe("khue-van-cac materials.yaml", () => {
  it("declares the six Khuê Văn Các slots including lacquer_red", () => {
    const manifest = loadMaterialsManifest(materialsYamlPath("khue-van-cac"));
    expect(manifest.monument).toBe("khue-van-cac");
    expect(manifest.materials.map((material) => material.id).sort()).toEqual(
      [...KVC_IDS].sort(),
    );
    expect(requiredMaterialIds("khue-van-cac")).toEqual(KVC_IDS);
  });

  it("defines lacquer_red as deep red dielectric lacquer wood", () => {
    const manifest = loadMaterialsManifest(materialsYamlPath("khue-van-cac"));
    const lacquer = manifest.materials.find((m) => m.id === "lacquer_red");
    expect(lacquer).toBeDefined();
    expect(lacquer?.targetLab).toEqual([34, 24, 16]);
    expect(lacquer?.roughnessRange).toEqual([0.55, 0.72]);
    expect(lacquer?.metalness).toBe(0);
    expect(lacquer?.source.kind).toBe("polyhaven");
    expect(lacquer?.source.assetId).toBe("dark_wooden_planks");
  });

  it("cuts a ref crop for every declared material from the real photo", () => {
    const manifest = loadMaterialsManifest(materialsYamlPath("khue-van-cac"));
    const cropFiles = new Set(KHUE_VAN_CAC_CROP_BOXES.map((box) => box.file));
    expect(existsSync(KHUE_VAN_CAC_REFERENCE_IMAGE_PATH)).toBe(true);
    for (const material of manifest.materials) {
      const refCrop = material.source.refCrop;
      expect(refCrop, material.id).toBeDefined();
      expect(cropFiles.has(refCrop as string), material.id).toBe(true);
      expect(existsSync(path.join(refCropsDir("khue-van-cac"), refCrop as string))).toBe(
        true,
      );
    }
  });

  it("rejects a khue-van-cac manifest missing lacquer_red", () => {
    const raw = readFileSync(materialsYamlPath("khue-van-cac"), "utf8");
    const withoutLacquer = raw.replace(/  - id: lacquer_red[\s\S]*?(?=  - id: lime_plaster)/, "");
    expect(() => parseMaterialsManifest(withoutLacquer)).toThrow(
      /missing semantic material "lacquer_red"/,
    );
  });

  it("accepts lacquer_red as a semantic id and keeps the legacy seven intact", () => {
    expect(SemanticMaterialIdSchema.parse("lacquer_red")).toBe("lacquer_red");
    expect(ALL_SEMANTIC_MATERIAL_IDS).toContain("lacquer_red");
    const chuaMotCot = loadMaterialsManifest(materialsYamlPath("chua-mot-cot"));
    expect(chuaMotCot.materials).toHaveLength(7);
    expect(chuaMotCot.materials.map((material) => material.id)).not.toContain(
      "lacquer_red",
    );
  });
});

describe("lacquer_red eval gates", () => {
  const manifest = loadMaterialsManifest(materialsYamlPath("khue-van-cac"));
  const spec = manifest.materials.find((m) => m.id === "lacquer_red")!;
  const size = 512;
  const target = labToSrgb8(spec.targetLab ?? [34, 24, 16]);
  const midRough = Math.round(
    ((spec.roughnessRange[0] + spec.roughnessRange[1]) / 2) * 255,
  );

  it("passes all six gates on clean maps inside the declared bounds", () => {
    const result = evaluateMaterial(
      spec,
      {
        albedo: solidImage(size, size, target),
        normal: solidImage(size, size, [128, 128, 255]),
        orm: solidImage(size, size, [255, midRough, 0]),
        bytes: { albedo: 1024, normal: 1024, orm: 1024 },
      },
      { totalMapBytes: 3072 },
    );
    expect(result.ok).toBe(true);
    expect(result.gates).toHaveLength(6);
    expect(result.gates.every((gate) => gate.ok)).toBe(true);
  });

  it("fails the roughness gate when lacquer reads glossy plastic", () => {
    const result = evaluateMaterial(
      spec,
      {
        albedo: solidImage(size, size, target),
        normal: solidImage(size, size, [128, 128, 255]),
        orm: solidImage(size, size, [255, Math.round(0.3 * 255), 0]),
        bytes: { albedo: 1024, normal: 1024, orm: 1024 },
      },
      { totalMapBytes: 3072 },
    );
    expect(result.ok).toBe(false);
    const roughness = result.gates.find((gate) => gate.gate === "physical_roughness");
    expect(roughness?.ok).toBe(false);
  });
});

describe("khue-van-cac manifests with six materials", () => {
  it("accepts six-material eval reports and texture manifests", () => {
    const report = EvalReportSchema.parse({
      monument: "khue-van-cac",
      generatedAt: new Date().toISOString(),
      ok: true,
      totalMapBytes: 100,
      maxBudgetBytes: 5242880,
      materials: KVC_IDS.map((id) => ({ id, ok: true, gates: [] })),
    });
    expect(report.materials).toHaveLength(6);
    const textureManifest = TextureManifestSchema.parse({
      monument: "khue-van-cac",
      generatedAt: new Date().toISOString(),
      materials: KVC_IDS.map((id) => ({
        id,
        tileSizeM: 1,
        resolution: 512,
        tileable: true,
        antiTiling: false,
        roughnessRange: [0.5, 0.9],
        metalness: 0,
        maps: {
          albedo: `${id}_albedo.webp`,
          normal: `${id}_normal.webp`,
          orm: `${id}_orm.webp`,
        },
      })),
    });
    expect(textureManifest.materials).toHaveLength(6);
  });

  it("rejects duplicate material ids in a six-material report", () => {
    expect(() =>
      EvalReportSchema.parse({
        monument: "khue-van-cac",
        generatedAt: new Date().toISOString(),
        ok: true,
        totalMapBytes: 100,
        maxBudgetBytes: 5242880,
        materials: [...KVC_IDS, "lim_wood"].map((id) => ({
          id,
          ok: true,
          gates: [],
        })),
      }),
    ).toThrow(/duplicate semantic material/);
  });
});

describe("khue-van-cac sculpts.yaml", () => {
  it("declares the roofOrnaments crest within the 450 KB budget", () => {
    const manifest = loadSculptsManifest(sculptsYamlPath("khue-van-cac"));
    expect(manifest.monument).toBe("khue-van-cac");
    expect(manifest.maxOutputBytes).toBeLessThanOrEqual(460800);
    expect(manifest.sculpts).toHaveLength(1);
    const sculpt = manifest.sculpts[0]!;
    expect(sculpt.id).toBe("roofOrnaments");
    expect(sculpt.sourceFile).toBe("roofOrnaments.glb");
    expect(sculpt.material).toBe("lime_plaster");
    expect(sculpt.placement).toEqual({
      kind: "ridge",
      targetLengthM: 1.754,
      minYM: 8.15,
    });
  });
});
