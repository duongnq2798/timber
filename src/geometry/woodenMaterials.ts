import * as THREE from "three";
import type { PartId } from "@/geometry/parts";
import { TEXTURE_FILES, loadTexture } from "./textures";

export type WoodToneId = "woodLight" | "woodMid" | "woodDark";

export type WoodTone = {
  id: WoodToneId;
  color: string;
  label: { vi: string; en: string };
};

/** The three raw-wood tones of the maquette (v0.7 spec). */
export const WOOD_TONES: Record<WoodToneId, WoodTone> = {
  woodLight: {
    id: "woodLight",
    color: "#DFC39B",
    label: { vi: "Gỗ thông sáng", en: "Pale pine" },
  },
  woodMid: {
    id: "woodMid",
    color: "#C69C6D",
    label: { vi: "Gỗ mật ong", en: "Warm honey wood" },
  },
  woodDark: {
    id: "woodDark",
    color: "#A17850",
    label: { vi: "Gỗ trầm", en: "Deep walnut" },
  },
};

export const WOOD_TONE_ORDER: readonly WoodToneId[] = [
  "woodLight",
  "woodMid",
  "woodDark",
];

/** Which raw-wood tone each of the thirteen parts uses. */
export const PART_WOOD_TONE: Record<PartId, WoodToneId> = {
  pond: "woodLight",
  steps: "woodLight",
  pillar: "woodLight",
  gate: "woodMid",
  struts: "woodMid",
  floorFrame: "woodMid",
  columns: "woodMid",
  beams: "woodMid",
  walls: "woodMid",
  roofFrame: "woodMid",
  roofTiles: "woodDark",
  dauDao: "woodDark",
  ridgeOrnament: "woodDark",
};

/** Matte raw-wood roughness range carried by the roughnessMap. */
export const WOOD_ROUGHNESS_RANGE: readonly [number, number] = [0.62, 0.82];
export const WOOD_NORMAL_SCALE = 0.22;
export const WOOD_METALNESS = 0;
export const WOOD_UV_REPEAT: readonly [number, number] = [2, 2];
export const WOOD_ENV_INTENSITY = 0.85;

let materials: Record<WoodToneId, THREE.MeshStandardMaterial> | null = null;

function createWoodMaterial(tone: WoodToneId): THREE.MeshStandardMaterial {
  const repeat: [number, number] = [WOOD_UV_REPEAT[0], WOOD_UV_REPEAT[1]];
  return new THREE.MeshStandardMaterial({
    name: `wood-${tone}`,
    color: new THREE.Color(WOOD_TONES[tone].color),
    map: loadTexture(TEXTURE_FILES.woodGrainAlbedo, {
      colorSpace: THREE.SRGBColorSpace,
      repeat,
    }),
    normalMap: loadTexture(TEXTURE_FILES.woodGrainNormal, { repeat }),
    normalScale: new THREE.Vector2(WOOD_NORMAL_SCALE, WOOD_NORMAL_SCALE),
    roughnessMap: loadTexture(TEXTURE_FILES.woodGrainRough, { repeat }),
    roughness: 1,
    metalness: WOOD_METALNESS,
    envMapIntensity: WOOD_ENV_INTENSITY,
  });
}

/**
 * Shared raw-wood material for a tone. One instance per tone is reused by
 * every mesh of that tone, so the thirteen parts keep a small material set
 * and provenance/highlight swaps stay cheap.
 */
export function woodenMaterial(tone: WoodToneId): THREE.MeshStandardMaterial {
  if (materials === null) {
    materials = {
      woodLight: createWoodMaterial("woodLight"),
      woodMid: createWoodMaterial("woodMid"),
      woodDark: createWoodMaterial("woodDark"),
    };
  }
  return materials[tone];
}

/** Material for a part, chosen by its declared wood tone. */
export function woodenMaterialForPart(partId: PartId): THREE.MeshStandardMaterial {
  return woodenMaterial(PART_WOOD_TONE[partId]);
}

/** Dispose the shared wood materials (tests and HMR unmount). */
export function disposeWoodMaterials(): void {
  if (materials === null) {
    return;
  }
  for (const material of Object.values(materials)) {
    material.dispose();
  }
  materials = null;
}
