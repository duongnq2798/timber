import * as THREE from "three";
import type { PartId } from "@/geometry/parts";
import {
  ACTIVE_MONUMENT,
  getMonument,
  getMonumentHeritageMaterials,
} from "@/lib/monument";
import {
  applyThapRuaWeathering,
  THAP_RUA_MATERIAL_SPEC_OVERRIDES,
  THAP_RUA_MONUMENT_ID,
  type ThapRuaWeatherSlot,
} from "@/geometry/thapRuaWeathering";

/**
 * Heritage PBR material slots (v1.4, extended with `lacquer_red` for Khuê Văn
 * Các). Shared MeshStandardMaterials keyed by semantic slot, each backed by the
 * calibrated WebP maps produced by `texture-pipeline/` and synced to
 * `public/textures/heritage/<monumentId>/`:
 *
 *   - `<id>_albedo.webp`  sRGB colour
 *   - `<id>_normal.webp`  linear tangent-space normal (+Y OpenGL)
 *   - `<id>_orm.webp`     linear R = AO, G = roughness, B = metalness
 *
 * One instance per slot is cached per monument so every mesh that shares a
 * semantic slot also shares its material, textures and shader program.
 */
export const SEMANTIC_MATERIAL_IDS = [
  "lim_wood",
  "lime_plaster",
  "terracotta_tile",
  "limestone",
  "glazed_green",
  "brick_tread",
  "pond_water",
  "lacquer_red",
] as const;

export type SemanticMaterialId = (typeof SEMANTIC_MATERIAL_IDS)[number];

/** Safe fallback colour when a lacquer_red map has not been generated yet. */
export const LACQUER_RED_FALLBACK_COLOR = "#7D261D";

/**
 * Flat base colours shown while a slot's WebP maps are still downloading, so a
 * slow network never flashes an untextured black model. Each map replaces its
 * slot's base colour the moment it decodes.
 */
export const HERITAGE_BASE_COLORS: Record<SemanticMaterialId, string> = {
  lim_wood: "#8A6A4A",
  lime_plaster: "#E8E2D5",
  terracotta_tile: "#B4553A",
  limestone: "#9A968C",
  glazed_green: "#3A6B4E",
  brick_tread: "#A65B3C",
  pond_water: "#3D5A52",
  lacquer_red: LACQUER_RED_FALLBACK_COLOR,
};

/** Default heritage texture directory (the active monument). */
export const HERITAGE_TEXTURE_DIR =
  ACTIVE_MONUMENT.assets.heritageTexturesBase;

export const HERITAGE_ANISOTROPY = 8;
export const HERITAGE_AO_INTENSITY = 0.75;
/** Soft pond reflection: the roughness map sits in [0.24, 0.30]. */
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
  lacquer_red: {
    tileSizeM: 1.0,
    repeat: [2, 2],
    normalScale: 0.5,
    antiTiling: false,
    envMapIntensity: 1,
  },
};

/**
 * Effective material spec for one monument: the shared spec, with Tháp Rùa's
 * per-monument repeats/strengths layered on top so the tower's 0..1-packed UVs
 * get sensible texel density without changing any other building.
 */
export function heritageMaterialSpec(
  id: SemanticMaterialId,
  monumentId: string = ACTIVE_MONUMENT.id,
): HeritageMaterialSpec {
  const base = HERITAGE_MATERIAL_SPECS[id];
  if (monumentId !== THAP_RUA_MONUMENT_ID) {
    return base;
  }
  const override = THAP_RUA_MATERIAL_SPEC_OVERRIDES[id as ThapRuaWeatherSlot];
  if (override === undefined) {
    return base;
  }
  return {
    ...base,
    ...override,
    repeat: override.repeat ?? base.repeat,
  };
}

type TextureStatus = "loading" | "loaded" | "failed";

type TextureEntry = {
  texture: THREE.Texture;
  status: TextureStatus;
  listeners: Set<(status: TextureStatus) => void>;
};

const textureLoader = new THREE.TextureLoader();
const textureCache = new Map<string, TextureEntry>();
let pendingTextureLoads = 0;

/** Number of heritage WebP maps still decoding; 0 once the set is ready. */
export function heritageTexturesPending(): number {
  return pendingTextureLoads;
}

type HeritageMaterialSet = {
  materials: Record<SemanticMaterialId, THREE.MeshStandardMaterial>;
  created: Map<SemanticMaterialId, THREE.MeshStandardMaterial>;
};

const materialSets = new Map<string, HeritageMaterialSet>();

/** Public directory holding one monument's heritage PBR maps. */
export function heritageTextureDir(
  monumentId: string = ACTIVE_MONUMENT.id,
): string {
  try {
    return getMonument(monumentId).assets.heritageTexturesBase;
  } catch {
    return `/textures/heritage/${monumentId}`;
  }
}

function loadHeritageTexture(
  url: string,
  colorSpace: THREE.ColorSpace,
  repeat: readonly [number, number],
): TextureEntry {
  const key = `${url}|${colorSpace}|${repeat[0]},${repeat[1]}`;
  const cached = textureCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  pendingTextureLoads += 1;
  const entry: TextureEntry = {
    texture: new THREE.Texture(),
    status: "loading",
    listeners: new Set(),
  };
  const settle = (status: TextureStatus) => {
    pendingTextureLoads = Math.max(0, pendingTextureLoads - 1);
    entry.status = status;
    for (const listener of entry.listeners) {
      listener(status);
    }
    entry.listeners.clear();
  };
  const texture = textureLoader.load(
    url,
    () => settle("loaded"),
    undefined,
    () => settle("failed"),
  );
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = colorSpace;
  texture.anisotropy = HERITAGE_ANISOTROPY;
  texture.repeat.set(repeat[0], repeat[1]);
  // three r151+ reads `texture.channel` for the UV set; pin every map
  // (including aoMap) to uv0, matching the merged geometries.
  texture.channel = 0;
  entry.texture = texture;
  textureCache.set(key, entry);
  return entry;
}

/**
 * Run `listener` once the texture settles: immediately when it is already
 * loaded or failed, otherwise when the network request completes.
 */
function whenTextureSettled(
  entry: TextureEntry,
  listener: (status: TextureStatus) => void,
): void {
  if (entry.status !== "loading") {
    listener(entry.status);
    return;
  }
  entry.listeners.add(listener);
}

const preloadedMonuments = new Set<string>();

/**
 * Warm one monument's heritage WebP maps (8 slots x albedo/normal/orm) in the
 * background so the first switch from `Mộc bản` to `Hoàn thiện` never stalls
 * the frame. Idempotent per monument until the materials are disposed.
 */
export function preloadHeritageMaterials(
  monumentId: string = ACTIVE_MONUMENT.id,
): void {
  if (preloadedMonuments.has(monumentId)) {
    return;
  }
  preloadedMonuments.add(monumentId);
  const dir = heritageTextureDir(monumentId);
  for (const id of SEMANTIC_MATERIAL_IDS) {
    const spec = heritageMaterialSpec(id, monumentId);
    const base = `${dir}/${id}`;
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
  dir: string,
  monumentId: string,
): THREE.MeshStandardMaterial {
  const spec = heritageMaterialSpec(id, monumentId);
  const base = `${dir}/${id}`;
  const material = new THREE.MeshStandardMaterial({
    name: `heritage-${id}`,
    color: new THREE.Color(HERITAGE_BASE_COLORS[id]),
    normalScale: new THREE.Vector2(spec.normalScale, spec.normalScale),
    aoMapIntensity: HERITAGE_AO_INTENSITY,
    roughness: 1,
    metalness: 0,
    envMapIntensity: spec.envMapIntensity,
  });
  if (
    monumentId === THAP_RUA_MONUMENT_ID &&
    THAP_RUA_MATERIAL_SPEC_OVERRIDES[id as ThapRuaWeatherSlot] !== undefined
  ) {
    // Tháp Rùa only: object-space weathering (damp patches, runoff, recesses).
    applyThapRuaWeathering(material, id as ThapRuaWeatherSlot);
  } else if (spec.antiTiling) {
    applyAntiTilingShader(material);
  }
  // Assign each map only once it has decoded: until then the material keeps
  // its flat base colour instead of rendering an empty black texture.
  const map = loadHeritageTexture(
    `${base}_albedo.webp`,
    THREE.SRGBColorSpace,
    spec.repeat,
  );
  whenTextureSettled(map, (status) => {
    if (status === "loaded") {
      material.map = map.texture;
      material.color.set("#ffffff");
    } else {
      // A missing map keeps the slot's flat colour instead of rendering black.
      material.map = null;
      material.color.set(HERITAGE_BASE_COLORS[id]);
    }
    material.needsUpdate = true;
  });
  const normalMap = loadHeritageTexture(
    `${base}_normal.webp`,
    THREE.NoColorSpace,
    spec.repeat,
  );
  whenTextureSettled(normalMap, (status) => {
    material.normalMap = status === "loaded" ? normalMap.texture : null;
    material.needsUpdate = true;
  });
  const orm = loadHeritageTexture(
    `${base}_orm.webp`,
    THREE.NoColorSpace,
    spec.repeat,
  );
  whenTextureSettled(orm, (status) => {
    const texture = status === "loaded" ? orm.texture : null;
    material.aoMap = texture;
    material.roughnessMap = texture;
    material.metalnessMap = texture;
    material.needsUpdate = true;
  });
  return material;
}

/**
 * Heritage slots a monument actually ships, from the registry. A monument
 * without a declared list uses every slot; missing slots share the `lim_wood`
 * material so no request is sent for a map that does not exist.
 */
function heritageSlotIds(monumentId: string): readonly SemanticMaterialId[] {
  let listed: readonly string[] | undefined;
  try {
    listed = getMonumentHeritageMaterials(getMonument(monumentId));
  } catch {
    listed = undefined;
  }
  if (listed === undefined) {
    return SEMANTIC_MATERIAL_IDS;
  }
  return SEMANTIC_MATERIAL_IDS.filter((id) => listed.includes(id));
}

/**
 * Shared heritage materials for one monument, one instance per slot. Slots
 * the monument ships are created eagerly; the others stay lazy so a monument
 * never requests a map its directory does not hold (e.g. Chùa Một Cột has no
 * lacquer_red maps, Khuê Văn Các has no glazed_green or pond_water).
 */
export function getHeritageMaterials(
  monumentId: string = ACTIVE_MONUMENT.id,
): Record<SemanticMaterialId, THREE.MeshStandardMaterial> {
  let entry = materialSets.get(monumentId);
  if (entry === undefined) {
    const dir = heritageTextureDir(monumentId);
    const created = new Map<SemanticMaterialId, THREE.MeshStandardMaterial>();
    for (const slot of heritageSlotIds(monumentId)) {
      created.set(slot, createHeritageMaterial(slot, dir, monumentId));
    }
    const materials = {} as Record<SemanticMaterialId, THREE.MeshStandardMaterial>;
    for (const slot of SEMANTIC_MATERIAL_IDS) {
      const existing = created.get(slot);
      if (existing !== undefined) {
        materials[slot] = existing;
        continue;
      }
      Object.defineProperty(materials, slot, {
        enumerable: true,
        configurable: true,
        get() {
          let material = created.get(slot);
          if (material === undefined) {
            material = createHeritageMaterial(slot, dir, monumentId);
            created.set(slot, material);
          }
          return material;
        },
      });
    }
    entry = { materials, created };
    materialSets.set(monumentId, entry);
  }
  return entry.materials;
}

/** Shared heritage material for a semantic slot of one monument. */
export function heritageMaterial(
  id: SemanticMaterialId,
  monumentId: string = ACTIVE_MONUMENT.id,
): THREE.MeshStandardMaterial {
  return getHeritageMaterials(monumentId)[id];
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
  fallbackPartId: PartId | string,
  monumentId: string = ACTIVE_MONUMENT.id,
): THREE.MeshStandardMaterial {
  const slot = mesh.userData.semanticMaterial;
  if (isSemanticMaterialId(slot)) {
    return heritageMaterial(slot, monumentId);
  }
  return heritageMaterial(fallbackSlotForPart(fallbackPartId), monumentId);
}

const FALLBACK_BY_PART: Readonly<Record<string, SemanticMaterialId>> = {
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
  plinth: "brick_tread",
  pillars: "lime_plaster",
  lowerBeams: "lim_wood",
  galleryFloor: "lim_wood",
  balustrade: "lim_wood",
  upperWalls: "lim_wood",
  sunWindows: "lacquer_red",
  lowerRoof: "terracotta_tile",
  upperRoof: "terracotta_tile",
  roofOrnaments: "lacquer_red",
  lakeWater: "pond_water",
  turtleIslet: "glazed_green",
  basePlinth: "limestone",
  tier1Arcade: "lime_plaster",
  tier1Balustrade: "lime_plaster",
  tier2Arcade: "lime_plaster",
  tier2Balustrade: "lime_plaster",
  tier3Chamber: "lime_plaster",
  curvedRoof: "terracotta_tile",
  roofFinials: "limestone",
};

/** Default heritage slot for a part with no explicit semantic slot. */
export function fallbackSlotForPart(partId: PartId | string): SemanticMaterialId {
  return FALLBACK_BY_PART[partId] ?? "lim_wood";
}

/** Dispose every shared heritage material and texture. */
export function disposeHeritageMaterials(): void {
  for (const entry of materialSets.values()) {
    for (const material of entry.created.values()) {
      material.dispose();
    }
  }
  materialSets.clear();
  for (const entry of textureCache.values()) {
    entry.texture.dispose();
  }
  textureCache.clear();
  preloadedMonuments.clear();
}
