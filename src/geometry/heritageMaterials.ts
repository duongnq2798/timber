import * as THREE from "three";
import type { PartId } from "@/geometry/parts";
import { ACTIVE_MONUMENT } from "@/lib/monument";

/**
 * Heritage PBR material slots (v1.4). Seven shared MeshStandardMaterials keyed
 * by semantic slot, each backed by the calibrated WebP maps produced by
 * `texture-pipeline/` and synced to `public/textures/heritage/chua-mot-cot/`:
 *
 *   - `<id>_albedo.webp`  sRGB colour
 *   - `<id>_normal.webp`  linear tangent-space normal (+Y OpenGL)
 *   - `<id>_orm.webp`     linear R = AO, G = roughness, B = metalness
 *
 * One instance per slot is cached so every mesh that shares a semantic slot
 * also shares its material, textures and shader program.
 */
export const SEMANTIC_MATERIAL_IDS = [
  "lim_wood",
  "lime_plaster",
  "terracotta_tile",
  "limestone",
  "glazed_green",
  "brick_tread",
  "pond_water",
] as const;

export type SemanticMaterialId = (typeof SEMANTIC_MATERIAL_IDS)[number];

export const HERITAGE_TEXTURE_DIR =
  ACTIVE_MONUMENT.assets.heritageTexturesBase;

export const HERITAGE_ANISOTROPY = 8;
export const HERITAGE_AO_INTENSITY = 0.75;
/** Soft pond reflection: the roughness map already sits in [0.12, 0.22]. */
export const POND_WATER_ENV_INTENSITY = 1.45;

/** Per-slot texture and shading tuning. */
export type HeritageMaterialSpec = {
  /** Real-world size of one texture tile, in metres. */
  tileSizeM: number;
  /** UV repeats across the mesh's 0..1 UV range. */
  repeat: readonly [number, number];
  /** Tangent-space normal strength (kept gentle: 0.35..0.85). */
  normalScale: number;
  /** Low-frequency organic modulation to hide obvious square tiling. */
  antiTiling: boolean;
  /** Reflection strength for the studio environment map. */
  envMapIntensity: number;
};

export const HERITAGE_MATERIAL_SPECS: Record<SemanticMaterialId, HeritageMaterialSpec> = {
  lim_wood: {
    tileSizeM: 1.2,
    repeat: [2, 2],
    normalScale: 0.55,
    antiTiling: false,
    envMapIntensity: 1,
  },
  lime_plaster: {
    tileSizeM: 2.0,
    repeat: [1, 1],
    normalScale: 0.45,
    antiTiling: true,
    envMapIntensity: 1,
  },
  terracotta_tile: {
    tileSizeM: 1.0,
    repeat: [3, 3],
    normalScale: 0.7,
    antiTiling: false,
    envMapIntensity: 1,
  },
  limestone: {
    tileSizeM: 1.5,
    repeat: [2, 2],
    normalScale: 0.45,
    antiTiling: true,
    envMapIntensity: 1,
  },
  glazed_green: {
    tileSizeM: 0.5,
    repeat: [4, 4],
    normalScale: 0.6,
    antiTiling: false,
    envMapIntensity: 1,
  },
  brick_tread: {
    tileSizeM: 0.8,
    repeat: [3, 3],
    normalScale: 0.75,
    antiTiling: false,
    envMapIntensity: 1,
  },
  pond_water: {
    tileSizeM: 3.0,
    repeat: [2, 2],
    normalScale: 0.55,
    antiTiling: false,
    envMapIntensity: POND_WATER_ENV_INTENSITY,
  },
};

const textureLoader = new THREE.TextureLoader();
const textureCache = new Map<string, THREE.Texture>();
let pendingTextureLoads = 0;

/** Number of heritage WebP maps still decoding; 0 once the set is ready. */
export function heritageTexturesPending(): number {
  return pendingTextureLoads;
}
let materials: Record<SemanticMaterialId, THREE.MeshStandardMaterial> | null =
  null;

function loadHeritageTexture(
  url: string,
  colorSpace: THREE.ColorSpace,
  repeat: readonly [number, number],
): THREE.Texture {
  const key = `${url}|${colorSpace}|${repeat[0]},${repeat[1]}`;
  const cached = textureCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  pendingTextureLoads += 1;
  const settle = () => {
    pendingTextureLoads = Math.max(0, pendingTextureLoads - 1);
  };
  const texture = textureLoader.load(url, settle, undefined, settle);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = colorSpace;
  texture.anisotropy = HERITAGE_ANISOTROPY;
  texture.repeat.set(repeat[0], repeat[1]);
  // three r151+ reads `texture.channel` for the UV set; pin every map
  // (including aoMap) to uv0, matching the merged geometries.
  texture.channel = 0;
  textureCache.set(key, texture);
  return texture;
}

let heritagePreloadStarted = false;

/**
 * Warm the 21 heritage WebP maps (7 slots x albedo/normal/orm) in the
 * background so the first switch from `Mộc bản` to `Hoàn thiện` never stalls
 * the frame. Idempotent: repeated calls are no-ops until the materials are
 * disposed.
 */
export function preloadHeritageMaterials(): void {
  if (heritagePreloadStarted) {
    return;
  }
  heritagePreloadStarted = true;
  for (const id of SEMANTIC_MATERIAL_IDS) {
    const spec = HERITAGE_MATERIAL_SPECS[id];
    const base = `${HERITAGE_TEXTURE_DIR}/${id}`;
    loadHeritageTexture(`${base}_albedo.webp`, THREE.SRGBColorSpace, spec.repeat);
    loadHeritageTexture(`${base}_normal.webp`, THREE.NoColorSpace, spec.repeat);
    loadHeritageTexture(`${base}_orm.webp`, THREE.NoColorSpace, spec.repeat);
  }
}

const ANTI_TILING_COMMON = /* glsl */ `
float heritageHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float heritageValueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = heritageHash21(i);
  float b = heritageHash21(i + vec2(1.0, 0.0));
  float c = heritageHash21(i + vec2(0.0, 1.0));
  float d = heritageHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float heritageMacro(vec3 p) {
  vec2 q = p.xz * 0.35 + vec2(p.y * 0.21, -p.y * 0.13);
  return heritageValueNoise(q) * 0.65 + heritageValueNoise(q * 2.3 + 17.0) * 0.35;
}
`;

/**
 * Patch a MeshStandardMaterial so large plaster walls and stone shafts get a
 * low-frequency world-space colour and roughness variation. This is plain
 * GLSL that runs on WebGL2 (and WebGL1), with no extra textures or passes.
 */
export function applyAntiTilingShader(material: THREE.MeshStandardMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vHeritageWorldPos;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvHeritageWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying vec3 vHeritageWorldPos;\n${ANTI_TILING_COMMON}`,
      )
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\nfloat heritageColorMacro = heritageMacro(vHeritageWorldPos);\ndiffuseColor.rgb *= mix(0.88, 1.10, heritageColorMacro);",
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\nfloat heritageRoughMacro = heritageMacro(vHeritageWorldPos + vec3(11.0, 5.0, 3.0));\nroughnessFactor *= mix(0.86, 1.12, heritageRoughMacro);",
      );
  };
  material.customProgramCacheKey = () => `heritage-anti-tiling-${material.name}`;
}

function createHeritageMaterial(
  id: SemanticMaterialId,
): THREE.MeshStandardMaterial {
  const spec = HERITAGE_MATERIAL_SPECS[id];
  const base = `${HERITAGE_TEXTURE_DIR}/${id}`;
  const map = loadHeritageTexture(
    `${base}_albedo.webp`,
    THREE.SRGBColorSpace,
    spec.repeat,
  );
  const normalMap = loadHeritageTexture(
    `${base}_normal.webp`,
    THREE.NoColorSpace,
    spec.repeat,
  );
  const orm = loadHeritageTexture(
    `${base}_orm.webp`,
    THREE.NoColorSpace,
    spec.repeat,
  );
  const material = new THREE.MeshStandardMaterial({
    name: `heritage-${id}`,
    map,
    normalMap,
    normalScale: new THREE.Vector2(spec.normalScale, spec.normalScale),
    aoMap: orm,
    aoMapIntensity: HERITAGE_AO_INTENSITY,
    roughnessMap: orm,
    roughness: 1,
    metalnessMap: orm,
    metalness: 0,
    envMapIntensity: spec.envMapIntensity,
  });
  if (spec.antiTiling) {
    applyAntiTilingShader(material);
  }
  return material;
}

/** Shared heritage material for a semantic slot (one instance per slot). */
export function heritageMaterial(
  id: SemanticMaterialId,
): THREE.MeshStandardMaterial {
  if (materials === null) {
    const entries = SEMANTIC_MATERIAL_IDS.map(
      (slot) => [slot, createHeritageMaterial(slot)] as const,
    );
    materials = Object.fromEntries(entries) as Record<
      SemanticMaterialId,
      THREE.MeshStandardMaterial
    >;
  }
  return materials[id];
}

function isSemanticMaterialId(value: unknown): value is SemanticMaterialId {
  return (
    typeof value === "string" &&
    (SEMANTIC_MATERIAL_IDS as readonly string[]).includes(value)
  );
}

/** Heritage material for a mesh by its semantic slot, else the part fallback. */
export function heritageMaterialForMesh(
  mesh: THREE.Mesh,
  fallbackPartId: PartId,
): THREE.MeshStandardMaterial {
  const slot = mesh.userData.semanticMaterial;
  if (isSemanticMaterialId(slot)) {
    return heritageMaterial(slot);
  }
  return heritageMaterial(FALLBACK_BY_PART[fallbackPartId]);
}

const FALLBACK_BY_PART: Record<PartId, SemanticMaterialId> = {
  pond: "lime_plaster",
  steps: "lime_plaster",
  pillar: "limestone",
  gate: "lim_wood",
  struts: "lim_wood",
  floorFrame: "lim_wood",
  columns: "lim_wood",
  beams: "lim_wood",
  walls: "lim_wood",
  roofFrame: "lim_wood",
  roofTiles: "terracotta_tile",
  dauDao: "lime_plaster",
  ridgeOrnament: "lime_plaster",
} as Record<PartId, SemanticMaterialId>;

/** Dispose the shared heritage materials and their textures. */
export function disposeHeritageMaterials(): void {
  if (materials !== null) {
    for (const material of Object.values(materials)) {
      material.dispose();
    }
    materials = null;
  }
  for (const texture of textureCache.values()) {
    texture.dispose();
  }
  textureCache.clear();
  heritagePreloadStarted = false;
}
