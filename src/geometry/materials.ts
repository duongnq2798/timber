import * as THREE from "three";
import {
  brickPattern,
  mossMask,
  normalFromHeightMap,
  stoneNoise,
  tileNormal,
  woodGrain,
} from "./textures";

export type MaterialId =
  | "stone"
  | "limWood"
  | "redLacquer"
  | "terracotta"
  | "glazedGreenBrick"
  | "brick"
  | "plasteredBrick"
  | "water";

type MaterialSpec = {
  color: string;
  roughness: number;
  metalness?: number;
};

/**
 * Base colours retuned to the "Nắng sớm" colour script. The texture maps are
 * neutral or brightness-only where possible so these hues stay in charge.
 */
const SPECS: Record<MaterialId, MaterialSpec> = {
  // Pale, cool limestone for the pillar, copings and stair nosings.
  stone: { color: "#D0CDC2", roughness: 0.85 },
  limWood: { color: "#7A4B2A", roughness: 0.78 },
  // Rich, saturated lacquer: the warm note the cool jade and greens sit against.
  redLacquer: { color: "#A62A1C", roughness: 0.42 },
  terracotta: { color: "#BC5A2E", roughness: 0.8 },
  glazedGreenBrick: { color: "#3E7A52", roughness: 0.55 },
  brick: { color: "#93472F", roughness: 0.88 },
  // Weathered, lime-washed brick for the outdoor stair and pond bank: a pale
  // warm beige, so the mass reads light against the water instead of heavy.
  plasteredBrick: { color: "#C2AB88", roughness: 0.95 },
  water: { color: "#3E7A6C", roughness: 0.15, metalness: 0.1 },
};

/** One fixed seed per texture, so the scene looks the same on every load. */
const SEEDS = {
  wood: 101,
  stone: 211,
  stoneGrain: 223,
  brick: 307,
  tile: 401,
  moss: 509,
  lacquerWear: 601,
  lacquerRough: 613,
} as const;

const MOSS_COLOR = new THREE.Color("#6E7A45");
/** World-space height (metres) of the damp band at the waterline. */
const MOSS_LINE = 0.55;
const MOSS_FADE = 0.35;

function baseMaterial(id: MaterialId): THREE.MeshStandardMaterial {
  const spec = SPECS[id];
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    metalness: spec.metalness ?? 0,
  });
}

function createLimWood(): THREE.MeshStandardMaterial {
  const grain = woodGrain(SEEDS.wood);
  const normal = normalFromHeightMap(grain, 7);
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(SPECS.limWood.color),
    roughness: SPECS.limWood.roughness,
    map: grain,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.5, 0.5),
  });
}

/**
 * Stone varies across its surface and turns mossy near the waterline. The
 * moss is applied in the shader from the fragment's world position, so it
 * stays at the real waterline wherever the same stone material is used (the
 * pillar foot, the coping, the stair) instead of following per-part UVs.
 */
function createStone(): THREE.MeshStandardMaterial {
  const variation = stoneNoise(SEEDS.stone);
  const grain = stoneNoise(SEEDS.stoneGrain);
  const moss = mossMask(SEEDS.moss);
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(SPECS.stone.color),
    roughness: SPECS.stone.roughness,
    map: variation,
    bumpMap: grain,
    bumpScale: 0.015,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMossMap = { value: moss };
    shader.uniforms.uMossColor = { value: MOSS_COLOR };
    shader.uniforms.uMossLine = { value: MOSS_LINE };
    shader.uniforms.uMossFade = { value: MOSS_FADE };

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vMossWorldPos;`,
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
vMossWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D uMossMap;
uniform vec3 uMossColor;
uniform float uMossLine;
uniform float uMossFade;
varying vec3 vMossWorldPos;`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
float mossWobble =
  (texture2D(uMossMap, vMossWorldPos.xz * 0.22).r - 0.5) * 0.22;
float mossBelow = smoothstep(
  uMossLine + uMossFade + mossWobble,
  uMossLine + mossWobble,
  vMossWorldPos.y
);
float mossPatch = smoothstep(
  0.34,
  0.72,
  texture2D(uMossMap, vMossWorldPos.xz * 0.85).r
);
diffuseColor.rgb = mix(
  diffuseColor.rgb,
  uMossColor,
  mossBelow * mossPatch * 0.6
);`,
      );
  };
  material.customProgramCacheKey = () => "timber-stone-moss-v1";

  return material;
}

/** Red lacquer with a clearcoat and a faint, uneven wear in the sheen. */
function createRedLacquer(): THREE.MeshPhysicalMaterial {
  const wear = stoneNoise(SEEDS.lacquerWear);
  const sheen = stoneNoise(SEEDS.lacquerRough);
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(SPECS.redLacquer.color),
    roughness: 0.4,
    metalness: 0,
    clearcoat: 0.75,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.1,
    map: wear,
    roughnessMap: sheen,
  });
}

function createTerracotta(): THREE.MeshStandardMaterial {
  const normal = tileNormal(SEEDS.tile);
  // The roof surface spans one UV unit per face while the tile courses are
  // fifteen rows wide, so repeat the eight-ridge pattern twice to line up.
  normal.repeat.set(2, 1);
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(SPECS.terracotta.color),
    roughness: SPECS.terracotta.roughness,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.7, 0.7),
  });
}

function createBrick(plastered: boolean): THREE.MeshStandardMaterial {
  const pattern = brickPattern(SEEDS.brick);
  const id: MaterialId = plastered ? "plasteredBrick" : "brick";
  const spec = SPECS[id];
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.color),
    roughness: spec.roughness,
    bumpMap: pattern,
    // The lime-washed stair brick keeps only a ghost of the mortar relief.
    bumpScale: plastered ? 0.008 : 0.022,
  });
}

function create(id: MaterialId): THREE.MeshStandardMaterial {
  switch (id) {
    case "limWood":
      return createLimWood();
    case "stone":
      return createStone();
    case "redLacquer":
      return createRedLacquer();
    case "terracotta":
      return createTerracotta();
    case "brick":
      return createBrick(false);
    case "plasteredBrick":
      return createBrick(true);
    default:
      return baseMaterial(id);
  }
}

const cache = new Map<MaterialId, THREE.MeshStandardMaterial>();

export function material(id: MaterialId): THREE.MeshStandardMaterial {
  const cached = cache.get(id);
  if (cached !== undefined) {
    return cached;
  }
  const created = create(id);
  cache.set(id, created);
  return created;
}
