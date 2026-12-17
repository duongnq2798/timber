import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";

vi.mock("@/geometry/textures", async () => {
  const three = await import("three");
  return {
    TEXTURE_FILES: {
      woodGrainAlbedo: "wood_grain_albedo.webp",
      woodGrainNormal: "wood_grain_normal.webp",
      woodGrainRough: "wood_grain_rough.webp",
    },
    loadTexture: () => new three.Texture(),
  };
});

const {
  PART_WOOD_TONE,
  WOOD_METALNESS,
  WOOD_NORMAL_SCALE,
  WOOD_ROUGHNESS_RANGE,
  WOOD_TONES,
  WOOD_TONE_ORDER,
  disposeWoodMaterials,
  woodenMaterial,
  woodenMaterialForPart,
} = await import("@/geometry/woodenMaterials");
const { PARTS } = await import("@/geometry/parts");

describe("wooden maquette materials", () => {
  it("defines the three raw-wood tones", () => {
    expect(WOOD_TONE_ORDER).toEqual(["woodLight", "woodMid", "woodDark"]);
    expect(WOOD_TONES.woodLight.color).toBe("#DFC39B");
    expect(WOOD_TONES.woodMid.color).toBe("#C69C6D");
    expect(WOOD_TONES.woodDark.color).toBe("#A17850");
  });

  it("assigns every part to one tone", () => {
    const ids = Object.keys(PARTS) as (keyof typeof PARTS)[];
    expect(ids).toHaveLength(13);
    for (const id of ids) {
      expect(WOOD_TONE_ORDER).toContain(PART_WOOD_TONE[id]);
    }
    expect(PART_WOOD_TONE.pond).toBe("woodLight");
    expect(PART_WOOD_TONE.steps).toBe("woodLight");
    expect(PART_WOOD_TONE.pillar).toBe("woodLight");
    expect(PART_WOOD_TONE.walls).toBe("woodMid");
    expect(PART_WOOD_TONE.roofTiles).toBe("woodDark");
    expect(PART_WOOD_TONE.ridgeOrnament).toBe("woodDark");
  });

  it("builds matte PBR materials with grain maps and no plastic sheen", () => {
    expect(WOOD_METALNESS).toBe(0);
    expect(WOOD_NORMAL_SCALE).toBeGreaterThanOrEqual(0.18);
    expect(WOOD_NORMAL_SCALE).toBeLessThanOrEqual(0.28);
    expect(WOOD_ROUGHNESS_RANGE[0]).toBeCloseTo(0.62, 6);
    expect(WOOD_ROUGHNESS_RANGE[1]).toBeCloseTo(0.82, 6);
    for (const tone of WOOD_TONE_ORDER) {
      const material = woodenMaterial(tone);
      expect(material).toBeInstanceOf(THREE.MeshStandardMaterial);
      expect(material.name).toBe(`wood-${tone}`);
      expect(material.metalness).toBe(0);
      expect(material.roughness).toBe(1);
      expect(material.map).not.toBeNull();
      expect(material.normalMap).not.toBeNull();
      expect(material.roughnessMap).not.toBeNull();
      expect(material.normalScale.x).toBeCloseTo(WOOD_NORMAL_SCALE, 6);
      expect(material.color.getHexString()).toBe(
        WOOD_TONES[tone].color.slice(1).toLowerCase(),
      );
      // One shared instance per tone.
      expect(woodenMaterial(tone)).toBe(material);
    }
    expect(woodenMaterialForPart("pillar")).toBe(woodenMaterial("woodLight"));
    expect(woodenMaterialForPart("roofTiles")).toBe(woodenMaterial("woodDark"));
    disposeWoodMaterials();
  });
});
