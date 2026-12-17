import { describe, expect, it } from "vitest";
import { materialsYamlPath } from "../src/paths";
import {
  SEMANTIC_MATERIAL_IDS,
  loadMaterialsManifest,
  parseMaterialsManifest,
} from "../src/schema";

const VALID_YAML = `monument: chua-mot-cot
materials:
  - id: lim_wood
    label: Lim wood
    source: { kind: polyhaven, assetId: dark_wooden_planks }
    tileSizeM: 1.0
    resolution: 1024
    tileable: true
    antiTiling: false
    roughnessRange: [0.68, 0.88]
    metalness: 0
    maxDeltaE: 18
    targetLab: [32, 6, 10]
  - id: lime_plaster
    label: Lime plaster
    source: { kind: polyhaven, assetId: plastered_wall_02 }
    tileSizeM: 1.5
    resolution: 1024
    tileable: true
    antiTiling: true
    roughnessRange: [0.86, 0.96]
    metalness: 0
    maxDeltaE: 18
  - id: terracotta_tile
    label: Terracotta tile
    source: { kind: polyhaven, assetId: clay_roof_tiles_02 }
    tileSizeM: 1.0
    resolution: 1024
    tileable: true
    antiTiling: false
    roughnessRange: [0.78, 0.94]
    metalness: 0
    maxDeltaE: 18
  - id: limestone
    label: Limestone
    source: { kind: polyhaven, assetId: stone_tiles_02 }
    tileSizeM: 1.2
    resolution: 1024
    tileable: true
    antiTiling: true
    roughnessRange: [0.78, 0.92]
    metalness: 0
    maxDeltaE: 18
  - id: glazed_green
    label: Glazed green
    source: { kind: photo-crop, refCrop: glazed_green.jpg }
    tileSizeM: 0.5
    resolution: 512
    tileable: false
    antiTiling: false
    roughnessRange: [0.38, 0.54]
    metalness: 0
    maxDeltaE: 18
  - id: brick_tread
    label: Brick tread
    source: { kind: polyhaven, assetId: brick_floor_04 }
    tileSizeM: 0.8
    resolution: 512
    tileable: true
    antiTiling: false
    roughnessRange: [0.8, 0.92]
    metalness: 0
    maxDeltaE: 18
  - id: pond_water
    label: Pond water
    source: { kind: procedural }
    tileSizeM: 2.0
    resolution: 512
    tileable: true
    antiTiling: false
    roughnessRange: [0.12, 0.22]
    metalness: 0
    maxDeltaE: 18
`;

describe("materials.yaml manifest", () => {
  it("loads the chua-mot-cot manifest with exactly the seven semantic materials", () => {
    const manifest = loadMaterialsManifest(materialsYamlPath("chua-mot-cot"));
    expect(manifest.monument).toBe("chua-mot-cot");
    expect(manifest.materials.map((material) => material.id).sort()).toEqual(
      [...SEMANTIC_MATERIAL_IDS].sort(),
    );
    for (const material of manifest.materials) {
      expect(material.tileSizeM, material.id).toBeGreaterThan(0);
      expect([512, 1024], material.id).toContain(material.resolution);
      expect(material.roughnessRange[0], material.id).toBeLessThan(
        material.roughnessRange[1],
      );
      expect(material.maxDeltaE, material.id).toBeGreaterThan(0);
    }
  });

  it("accepts a valid manifest and rejects a missing semantic id", () => {
    expect(parseMaterialsManifest(VALID_YAML).materials).toHaveLength(7);
    const withoutWater = VALID_YAML.replace(
      /  - id: pond_water[\s\S]*$/,
      "",
    );
    expect(() => parseMaterialsManifest(withoutWater)).toThrow(
      /missing semantic material "pond_water"/,
    );
  });

  it("rejects duplicate semantic ids", () => {
    const duplicated = VALID_YAML.replace(
      "  - id: pond_water",
      "  - id: brick_tread",
    );
    expect(() => parseMaterialsManifest(duplicated)).toThrow(/duplicate semantic material/);
  });

  it("rejects invalid roughness bounds, resolution and sources", () => {
    expect(() =>
      parseMaterialsManifest(
        VALID_YAML.replace("roughnessRange: [0.68, 0.88]", "roughnessRange: [0.9, 0.7]"),
      ),
    ).toThrow(/roughnessRange minimum/);
    expect(() =>
      parseMaterialsManifest(
        VALID_YAML.replace("resolution: 1024", "resolution: 256"),
      ),
    ).toThrow(/Invalid materials manifest/);
    expect(() =>
      parseMaterialsManifest(
        VALID_YAML.replace("source: { kind: polyhaven, assetId: dark_wooden_planks }", "source: { kind: polyhaven }"),
      ),
    ).toThrow(/polyhaven source requires an assetId/);
    expect(() =>
      parseMaterialsManifest(
        VALID_YAML.replace("source: { kind: photo-crop, refCrop: glazed_green.jpg }", "source: { kind: photo-crop }"),
      ),
    ).toThrow(/photo-crop source requires a refCrop/);
  });

  it("rejects malformed YAML with a clear error", () => {
    expect(() => parseMaterialsManifest("monument: [unterminated")).toThrow(
      /Invalid YAML/,
    );
  });
});
