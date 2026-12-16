import * as THREE from "three";
import { SCENE } from "@/lib/theme";
import {
  brickPattern,
  lacquerGrain,
  mossMask,
  normalFromHeightMap,
  stoneMasonry,
  stoneNoise,
  tileAlbedo,
  tileNormal,
  woodGrain,
} from "./textures";

export type MaterialId =
  | "stone"
  | "limWood"
  | "redLacquer"
  | "gold"
  | "soffit"
  | "terracotta"
  | "glazedGreenBrick"
  | "brick"
  | "plasteredBrick";

type MaterialSpec = {
  color: string;
  roughness: number;
  metalness?: number;
};

/**
 * Base colours for the daylight Light Studio stage: natural lim timber,
 * terracotta, weathered lime and restrained lacquer/gold against the dó-paper
 * backdrop. The texture maps are neutral or brightness-only where possible so
 * these hues stay in charge. V8c tunes the palette from material-spec.json.
 */
const SPECS: Record<MaterialId, MaterialSpec> = {
  // Dressed limestone for the pillar, stair and copings; colour comes from
  // the shared SCENE block.
  stone: { color: SCENE.stone, roughness: 0.9 },
  // Aged lim timber: dark weathered brown that reads naturally under the
  // daylight sun without going black.
  limWood: { color: "#5C3A26", roughness: 0.74 },
  // Rich, saturated lacquer: the warm note the cool jade and greens sit against.
  redLacquer: { color: SCENE.lacquerRed, roughness: 0.4 },
  // Gilded accents: beam trim and the ridge ornament.
  gold: { color: SCENE.gold, roughness: 0.32, metalness: 0.8 },
  // Warm timber underside of the roof. Double-sided so the eave soffit reads
  // from below under the soft daylight fill.
  soffit: { color: "#6E4A2C", roughness: 0.82 },
  // Old fired-clay tiles; must read warm terracotta under the daylight sun.
  terracotta: { color: SCENE.roofTile, roughness: 0.78 },
  glazedGreenBrick: { color: "#2E5446", roughness: 0.55 },
  brick: { color: "#4A2A20", roughness: 0.88 },
  // Weathered stone-grey brick for the pond bank: reads against the
  // moss-green daytime water.
  plasteredBrick: { color: "#6B6154", roughness: 0.95 },
};

/** One fixed seed per texture, so the scene looks the same on every load. */
const SEEDS = {
  wood: 101,
  stone: 211,
  stoneGrain: 223,
  stoneMasonry: 241,
  brick: 307,
  tile: 401,
  tileAlbedo: 419,
  moss: 509,
  lacquerGrain: 607,
  lacquerRough: 613,
} as const;

const MOSS_COLOR = new THREE.Color(SCENE.moss);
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
  const normal = normalFromHeightMap(grain, 4);
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(SPECS.limWood.color),
    roughness: SPECS.limWood.roughness,
    map: grain,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.28, 0.28),
  });
}

/**
 * Stone varies across its surface and turns mossy near the waterline. The
 * moss is applied in the shader from the fragment's world position, so it
 * stays at the real waterline wherever the same stone material is used (the
 * pillar foot, the coping, the stair) instead of following per-part UVs.
 */
function createStone(): THREE.MeshStandardMaterial {
  const variation = stoneMasonry(SEEDS.stoneMasonry);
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
  const grain = lacquerGrain(SEEDS.lacquerGrain);
  const grainNormal = normalFromHeightMap(grain, 2);
  const sheen = stoneNoise(SEEDS.lacquerRough);
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(SPECS.redLacquer.color),
    roughness: 0.38,
    metalness: 0,
    clearcoat: 0.85,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.15,
    map: grain,
    normalMap: grainNormal,
    normalScale: new THREE.Vector2(0.14, 0.14),
    roughnessMap: sheen,
  });
}

/**
 * The roof soffit: warm timber seen from below the eave. Double-sided so the
 * same surface closes the roof shell from underneath and catches the interior
 * glow, which is the scene's hero effect.
 */
function createSoffit(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(SPECS.soffit.color),
    roughness: SPECS.soffit.roughness,
    metalness: 0,
    side: THREE.DoubleSide,
  });
}

/** Warm gilded brass for the beam trim and the ridge ornament. */
function createGold(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(SPECS.gold.color),
    roughness: SPECS.gold.roughness,
    metalness: SPECS.gold.metalness,
    // A whisper of self-light keeps the gold legible in the indigo shadows.
    emissive: new THREE.Color("#3A2606"),
    emissiveIntensity: 0.55,
    envMapIntensity: 1.4,
  });
}

function createTerracotta(): THREE.MeshStandardMaterial {
  const normal = tileNormal(SEEDS.tile);
  const albedo = tileAlbedo(SEEDS.tileAlbedo);
  // The roof surface spans one UV unit per face while the tile courses are
  // fifteen rows wide, so repeat the eight-ridge pattern twice to line up.
  normal.repeat.set(2, 1);
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(SPECS.terracotta.color),
    roughness: SPECS.terracotta.roughness,
    map: albedo,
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
    case "gold":
      return createGold();
    case "soffit":
      return createSoffit();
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
