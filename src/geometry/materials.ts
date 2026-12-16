import * as THREE from "three";
import { SCENE } from "@/lib/theme";
import { TEXTURE_FILES, loadTexture } from "./textures";

export type MaterialId =
  | "stone"
  | "limWood"
  | "redLacquer"
  | "gold"
  | "soffit"
  | "terracotta"
  | "roofShell"
  | "glazedGreenBrick"
  | "brick"
  | "plasteredBrick"
  | "dragonPlaster"
  | "paintedRed"
  | "gateWood"
  | "tympanum"
  | "water";

export type MaterialSpec = {
  /** Base colour: a tint multiplier for mapped materials, the albedo for direct ones. */
  color: string;
  albedoTarget: string;
  roughnessRange: [number, number];
  /** Three.js scalar roughness; 1.0 whenever a roughnessMap carries the range. */
  roughness: number;
  metalness: number;
  normalScale: number;
  aoMapIntensity: number;
  clearcoat: number;
  clearcoatRoughness?: number;
  emissive?: string;
  emissiveIntensity?: number;
};

/**
 * Material values from material-spec.json (Step 2, approved), with the
 * following deliberate deviations from the binding spec, made for the visual
 * critic round 1 (see commit eebc4e5) and kept for review:
 *
 * DEVIATIONS (material-spec.json → this file)
 * - limWood.aoMapIntensity: 0.55 → 0.35. Reducing the baked AO keeps the
 *   lim-wood grain readable on shaded faces at native exposure.
 * - soffit.color: #A99B8C → #C0AD9C. limwood_albedo was lifted ~1.9× in
 *   linear light, so the soffit tint is raised to keep its effective albedo
 *   on the approved target #6A5949.
 * - plasteredBrick.color: #E8E2D5 → #F0ECE2 and albedoTarget: #C8C2B3 →
 *   #D6D1C5. The roof trim (hip bands, fascia, bargeboards, tie beam, ridge
 *   base) and the pond plaster read white-grey in the reference photo rather
 *   than warm cream.
 *
 * - terracotta.color: #9A6248 → #8C7470 and albedoTarget: #86553F → #6E645C.
 *   The earlier spec tint read vivid orange-red under the studio sun (rendered
 *   R−G ≈ 50–72); the eased tint plus heavier brown-grey weathering in
 *   tile_albedo lands the lit tiles at weathered reddish-brown terracotta
 *   (R−G ≈ 25–35, R−B ≈ 40–55).
 * - roofShell (new, not in material-spec.json): dark weathered terracotta
 *   under the tile courses. It uses the tile maps tinted deep brown-red so any
 *   grazing gap between tiles reads as shadow rather than a pink plane.
 *
 * Every other value below matches material-spec.json. Night-tuned colours and
 * emissives are gone; exterior timber is dark weathered lim, and
 * redLacquer/gold are reserved for interior shrine geometry.
 */
export const MATERIAL_SPECS: Record<MaterialId, MaterialSpec> = {
  stone: {
    color: "#F2EDE0",
    albedoTarget: "#C9C3B4",
    roughnessRange: [0.82, 0.94],
    roughness: 1,
    metalness: 0,
    normalScale: 0.45,
    aoMapIntensity: 0.65,
    clearcoat: 0,
  },
  limWood: {
    color: "#9A8B7E",
    albedoTarget: "#54463A",
    roughnessRange: [0.68, 0.88],
    roughness: 1,
    metalness: 0,
    normalScale: 0.55,
    aoMapIntensity: 0.35,
    clearcoat: 0,
  },
  redLacquer: {
    color: "#8C2B22",
    albedoTarget: "#8C2B22",
    roughnessRange: [0.38, 0.52],
    roughness: 1,
    metalness: 0,
    normalScale: 0.15,
    aoMapIntensity: 0.4,
    clearcoat: 0.55,
    clearcoatRoughness: 0.28,
  },
  gold: {
    color: "#C89B45",
    albedoTarget: "#C89B45",
    roughnessRange: [0.3, 0.42],
    roughness: 1,
    metalness: 0.85,
    normalScale: 0.15,
    aoMapIntensity: 0.3,
    clearcoat: 0,
    emissive: "#000000",
    emissiveIntensity: 0,
  },
  soffit: {
    color: "#C0AD9C",
    albedoTarget: "#6A5949",
    roughnessRange: [0.72, 0.88],
    roughness: 1,
    metalness: 0,
    normalScale: 0.45,
    aoMapIntensity: 0.55,
    clearcoat: 0,
  },
  terracotta: {
    color: "#8C7470",
    albedoTarget: "#6E645C",
    roughnessRange: [0.8, 0.94],
    roughness: 1,
    metalness: 0,
    normalScale: 0.6,
    aoMapIntensity: 0.5,
    clearcoat: 0,
  },
  roofShell: {
    color: "#4A2E25",
    albedoTarget: "#33201A",
    roughnessRange: [0.86, 0.96],
    roughness: 1,
    metalness: 0,
    normalScale: 0.6,
    aoMapIntensity: 0.65,
    clearcoat: 0,
  },
  glazedGreenBrick: {
    color: "#3A6B4E",
    albedoTarget: "#3A6B4E",
    roughnessRange: [0.42, 0.55],
    roughness: 1,
    metalness: 0,
    normalScale: 0.35,
    aoMapIntensity: 0.4,
    clearcoat: 0,
  },
  brick: {
    color: "#9A634E",
    albedoTarget: "#7E4E3D",
    roughnessRange: [0.84, 0.94],
    roughness: 1,
    metalness: 0,
    normalScale: 0.4,
    aoMapIntensity: 0.45,
    clearcoat: 0,
  },
  plasteredBrick: {
    color: "#F0ECE2",
    albedoTarget: "#D6D1C5",
    roughnessRange: [0.88, 0.96],
    roughness: 1,
    metalness: 0,
    normalScale: 0.5,
    aoMapIntensity: 0.55,
    clearcoat: 0,
  },
  dragonPlaster: {
    color: "#C9C4BA",
    albedoTarget: "#9E9A90",
    roughnessRange: [0.88, 0.96],
    roughness: 1,
    metalness: 0,
    normalScale: 0.5,
    aoMapIntensity: 0.55,
    clearcoat: 0,
  },
  paintedRed: {
    color: "#8C2F24",
    albedoTarget: "#8C2F24",
    roughnessRange: [0.72, 0.86],
    roughness: 1,
    metalness: 0,
    normalScale: 0.1,
    aoMapIntensity: 0.3,
    clearcoat: 0,
  },
  gateWood: {
    color: "#8A5640",
    albedoTarget: "#5E3A2C",
    roughnessRange: [0.66, 0.86],
    roughness: 1,
    metalness: 0,
    normalScale: 0.55,
    aoMapIntensity: 0.4,
    clearcoat: 0,
  },
  tympanum: {
    color: "#2A1E17",
    albedoTarget: "#1E1611",
    roughnessRange: [0.9, 0.98],
    roughness: 1,
    metalness: 0,
    normalScale: 0,
    aoMapIntensity: 0,
    clearcoat: 0,
  },
  water: {
    color: "#2F4A3F",
    albedoTarget: "#2F4A3F",
    roughnessRange: [0.12, 0.22],
    roughness: 0.17,
    metalness: 0,
    normalScale: 0.2,
    aoMapIntensity: 0,
    clearcoat: 0,
  },
};

const MOSS_COLOR = new THREE.Color(SCENE.moss);
/** Pillar-local height (metres) of the damp band at the waterline. */
export const MOSS_LINE = 0.55;
export const MOSS_FADE = 0.35;

function albedo(file: (typeof TEXTURE_FILES)[keyof typeof TEXTURE_FILES]) {
  return loadTexture(file, { colorSpace: THREE.SRGBColorSpace });
}

function data(
  file: (typeof TEXTURE_FILES)[keyof typeof TEXTURE_FILES],
  repeat?: [number, number],
) {
  return loadTexture(file, { colorSpace: THREE.NoColorSpace, repeat });
}

function scaleVector(scale: number): THREE.Vector2 {
  return new THREE.Vector2(scale, scale);
}

function baseMaterial(id: MaterialId): THREE.MeshStandardMaterial {
  const spec = MATERIAL_SPECS[id];
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    normalScale: scaleVector(spec.normalScale),
    aoMapIntensity: spec.aoMapIntensity,
  });
}

function createLimWood(): THREE.MeshStandardMaterial {
  const spec = MATERIAL_SPECS.limWood;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    map: albedo(TEXTURE_FILES.limwoodAlbedo),
    normalMap: data(TEXTURE_FILES.limwoodNormal),
    normalScale: scaleVector(spec.normalScale),
    roughnessMap: data(TEXTURE_FILES.limwoodRough),
    aoMap: data(TEXTURE_FILES.limwoodArm),
    aoMapIntensity: spec.aoMapIntensity,
  });
}

/**
 * Stone uses ambientCG Rock032. The moss band is evaluated in the pillar
 * part's object space (the pillar geometries are baked into part-local
 * coordinates, base at y = 0), so it stays at the pillar foot when the part
 * explodes. `mossEnabled` is 1 only for pillar meshes; copings and stair
 * nosings use the same stone with `mossEnabled = 0`.
 */
export type StoneMossShader = {
  uniforms: Record<string, { value: unknown }>;
  vertexShader: string;
  fragmentShader: string;
};

/**
 * Inject the object-space moss band into a stone shader. The band reads
 * `transformed` (pillar part-local space, base at y = 0) and never the world
 * model matrix, so it stays at the pillar foot when the part explodes;
 * `uMossEnabled = 0` disables it for copings and stair nosings.
 */
export function applyStoneMossShader(
  shader: StoneMossShader,
  mossEnabled: boolean,
): void {
  shader.uniforms.uMossColor = { value: MOSS_COLOR };
  shader.uniforms.uMossLine = { value: MOSS_LINE };
  shader.uniforms.uMossFade = { value: MOSS_FADE };
  shader.uniforms.uMossEnabled = { value: mossEnabled ? 1 : 0 };

  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      `#include <common>
varying vec3 vMossLocalPos;`,
    )
    .replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
vMossLocalPos = transformed;`,
    );

  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
uniform sampler2D uMossMap;
uniform vec3 uMossColor;
uniform float uMossLine;
uniform float uMossFade;
uniform float uMossEnabled;
varying vec3 vMossLocalPos;`,
    )
    .replace(
      "#include <map_fragment>",
      `#include <map_fragment>
float mossWobble =
  (texture2D(uMossMap, vMossLocalPos.xz * 0.22).r - 0.5) * 0.22;
float mossBelow = smoothstep(
  uMossLine + uMossFade + mossWobble,
  uMossLine + mossWobble,
  vMossLocalPos.y
);
float mossPatch = smoothstep(
  0.34,
  0.72,
  texture2D(uMossMap, vMossLocalPos.xz * 0.85).r
);
diffuseColor.rgb = mix(
  diffuseColor.rgb,
  uMossColor,
  mossBelow * mossPatch * 0.6 * uMossEnabled
);`,
    );
}

function createStone(mossEnabled: boolean): THREE.MeshStandardMaterial {
  const spec = MATERIAL_SPECS.stone;
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    map: albedo(TEXTURE_FILES.stoneAlbedo),
    normalMap: data(TEXTURE_FILES.stoneNormal),
    normalScale: scaleVector(spec.normalScale),
    roughnessMap: data(TEXTURE_FILES.stoneRough),
    aoMap: data(TEXTURE_FILES.stoneAo),
    aoMapIntensity: spec.aoMapIntensity,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMossMap = { value: data(TEXTURE_FILES.mossMask) };
    applyStoneMossShader(shader, mossEnabled);
  };
  material.customProgramCacheKey = () => "timber-stone-moss-v2";

  return material;
}

function createRedLacquer(): THREE.MeshPhysicalMaterial {
  const spec = MATERIAL_SPECS.redLacquer;
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    clearcoat: spec.clearcoat,
    clearcoatRoughness: spec.clearcoatRoughness,
    map: albedo(TEXTURE_FILES.lacquerAlbedo),
    normalMap: data(TEXTURE_FILES.lacquerNormal),
    normalScale: scaleVector(spec.normalScale),
    roughnessMap: data(TEXTURE_FILES.lacquerRough),
    aoMapIntensity: spec.aoMapIntensity,
  });
}

/** The roof soffit: the same weathered lim maps, kept a shade lighter. */
function createSoffit(): THREE.MeshStandardMaterial {
  const spec = MATERIAL_SPECS.soffit;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    side: THREE.DoubleSide,
    map: albedo(TEXTURE_FILES.limwoodAlbedo),
    normalMap: data(TEXTURE_FILES.limwoodNormal),
    normalScale: scaleVector(spec.normalScale),
    roughnessMap: data(TEXTURE_FILES.limwoodRough),
    aoMapIntensity: spec.aoMapIntensity,
  });
}

function createGold(): THREE.MeshStandardMaterial {
  const spec = MATERIAL_SPECS.gold;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    normalMap: data(TEXTURE_FILES.goldNormal),
    normalScale: scaleVector(spec.normalScale),
    roughnessMap: data(TEXTURE_FILES.goldRough),
    aoMapIntensity: spec.aoMapIntensity,
    emissive: new THREE.Color(spec.emissive ?? "#000000"),
    emissiveIntensity: spec.emissiveIntensity ?? 0,
  });
}

function createTerracotta(): THREE.MeshStandardMaterial {
  const spec = MATERIAL_SPECS.terracotta;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    map: albedo(TEXTURE_FILES.tileAlbedo),
    normalMap: data(TEXTURE_FILES.tileNormal),
    normalScale: scaleVector(spec.normalScale),
    roughnessMap: data(TEXTURE_FILES.tileRough),
    aoMapIntensity: spec.aoMapIntensity,
  });
}

/** Dark weathered terracotta under the tiles, so grazing gaps read as shadow. */
function createRoofShell(): THREE.MeshStandardMaterial {
  const spec = MATERIAL_SPECS.roofShell;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    map: albedo(TEXTURE_FILES.tileAlbedo),
    normalMap: data(TEXTURE_FILES.tileNormal),
    normalScale: scaleVector(spec.normalScale),
    roughnessMap: data(TEXTURE_FILES.tileRough),
    aoMapIntensity: spec.aoMapIntensity,
  });
}

function createGlazedGreenBrick(): THREE.MeshStandardMaterial {
  const spec = MATERIAL_SPECS.glazedGreenBrick;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    map: albedo(TEXTURE_FILES.glazedAlbedo),
    normalMap: data(TEXTURE_FILES.glazedNormal),
    normalScale: scaleVector(spec.normalScale),
    roughnessMap: data(TEXTURE_FILES.glazedRough),
    aoMapIntensity: spec.aoMapIntensity,
  });
}

function createBrick(): THREE.MeshStandardMaterial {
  const spec = MATERIAL_SPECS.brick;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    map: albedo(TEXTURE_FILES.brickAlbedo),
    normalMap: data(TEXTURE_FILES.brickNormal),
    normalScale: scaleVector(spec.normalScale),
    roughnessMap: data(TEXTURE_FILES.brickRough),
    aoMapIntensity: spec.aoMapIntensity,
  });
}

function createPlasteredBrick(): THREE.MeshStandardMaterial {
  const spec = MATERIAL_SPECS.plasteredBrick;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    map: albedo(TEXTURE_FILES.plasterAlbedo),
    normalMap: data(TEXTURE_FILES.plasterNormal),
    normalScale: scaleVector(spec.normalScale),
    roughnessMap: data(TEXTURE_FILES.plasterRough),
    aoMap: data(TEXTURE_FILES.plasterArm),
    aoMapIntensity: spec.aoMapIntensity,
  });
}

/** Weathered grey plaster for the ridge dragons, against the white flames. */
function createDragonPlaster(): THREE.MeshStandardMaterial {
  const spec = MATERIAL_SPECS.dragonPlaster;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    map: albedo(TEXTURE_FILES.plasterAlbedo),
    normalMap: data(TEXTURE_FILES.plasterNormal),
    normalScale: scaleVector(spec.normalScale),
    roughnessMap: data(TEXTURE_FILES.plasterRough),
    aoMap: data(TEXTURE_FILES.plasterArm),
    aoMapIntensity: spec.aoMapIntensity,
  });
}

function createPaintedRed(): THREE.MeshStandardMaterial {
  const spec = MATERIAL_SPECS.paintedRed;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    map: albedo(TEXTURE_FILES.paintedRedAlbedo),
    roughnessMap: data(TEXTURE_FILES.paintedRedRough),
    normalScale: scaleVector(spec.normalScale),
    aoMapIntensity: spec.aoMapIntensity,
  });
}

/** Dark red-brown carved gate timber: weathered lim maps under a red stain. */
function createGateWood(): THREE.MeshStandardMaterial {
  const spec = MATERIAL_SPECS.gateWood;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    map: albedo(TEXTURE_FILES.limwoodAlbedo),
    normalMap: data(TEXTURE_FILES.limwoodNormal),
    normalScale: scaleVector(spec.normalScale),
    roughnessMap: data(TEXTURE_FILES.limwoodRough),
    aoMap: data(TEXTURE_FILES.limwoodArm),
    aoMapIntensity: spec.aoMapIntensity,
  });
}

/** Dark recess behind the open gable tympanum, visible from both sides. */
function createTympanum(): THREE.MeshStandardMaterial {
  const spec = MATERIAL_SPECS.tympanum;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    side: THREE.DoubleSide,
  });
}

function createWater(): THREE.MeshStandardMaterial {
  const spec = MATERIAL_SPECS.water;
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness,
    normalMap: data(TEXTURE_FILES.waterNormal),
    normalScale: scaleVector(spec.normalScale),
    aoMapIntensity: spec.aoMapIntensity,
  });
}

function create(id: MaterialId): THREE.MeshStandardMaterial {
  switch (id) {
    case "limWood":
      return createLimWood();
    case "stone":
      return createStone(true);
    case "redLacquer":
      return createRedLacquer();
    case "gold":
      return createGold();
    case "soffit":
      return createSoffit();
    case "terracotta":
      return createTerracotta();
    case "roofShell":
      return createRoofShell();
    case "glazedGreenBrick":
      return createGlazedGreenBrick();
    case "brick":
      return createBrick();
    case "plasteredBrick":
      return createPlasteredBrick();
    case "dragonPlaster":
      return createDragonPlaster();
    case "paintedRed":
      return createPaintedRed();
    case "gateWood":
      return createGateWood();
    case "tympanum":
      return createTympanum();
    case "water":
      return createWater();
    default:
      return baseMaterial(id);
  }
}

const cache = new Map<MaterialId, THREE.MeshStandardMaterial>();
let plainStone: THREE.MeshStandardMaterial | null = null;

export function material(id: MaterialId): THREE.MeshStandardMaterial {
  const cached = cache.get(id);
  if (cached !== undefined) {
    return cached;
  }
  const created = create(id);
  cache.set(id, created);
  return created;
}

/**
 * Stone without the pillar's moss band, for pond copings and stair nosings.
 * Shares the Rock032 maps but compiles with `uMossEnabled = 0`.
 */
export function stoneWithoutMoss(): THREE.MeshStandardMaterial {
  if (plainStone === null) {
    plainStone = createStone(false);
  }
  return plainStone;
}
