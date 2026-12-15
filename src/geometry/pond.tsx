"use client";

import type {} from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { MeshReflectorMaterial } from "@react-three/drei";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { SCENE } from "@/lib/theme";
import { reflectionsEnabled, useQualityTier } from "@/scene/quality";
import { MOON_AZIMUTH_DEG } from "@/scene/Lighting";
import { material } from "./materials";

/** Thickness of the brick bank that rings the pond (shared with the stair run). */
export const POND_BANK_THICKNESS = 0.5;

/** Thickness of each stair side wall; the pond railing gap is sized to match. */
export const STEP_WALL_THICKNESS = 0.16;

/** Slim green-glazed railing: 0.6 m tall, 0.2 m thick, on a balustrade rhythm. */
export const POND_RAILING_HEIGHT = 0.6;
export const POND_RAILING_THICKNESS = 0.2;
/** Height of the thin top rail that caps the balustrade. */
export const POND_RAIL_CAP_HEIGHT = 0.12;
/** Square posts that punctuate the railing and leave open panels between them. */
export const POND_POST_SIZE = 0.2;
export const POND_POST_SPACING = 1.1;
/** Light stone coping that caps each bank wall. */
export const POND_COPING_HEIGHT = 0.08;
export const POND_COPING_OVERHANG = 0.06;

export type PondSpec = {
  side: number;
  bankHeight: number;
  railingHeight: number;
};

export function pondSpec(b: Building): PondSpec {
  return {
    side: p(b, "pond.side"),
    bankHeight: p(b, "pond.bankHeight"),
    railingHeight: POND_RAILING_HEIGHT,
  };
}

export type PondSegment = {
  position: [number, number, number];
  size: [number, number, number];
};

export type PondLayout = {
  side: number;
  bankHeight: number;
  railingHeight: number;
  banks: PondSegment[];
  copings: PondSegment[];
  rails: PondSegment[];
  posts: PondSegment[];
};

type Run = { axis: "x" | "z"; fixed: number; from: number; to: number };

/**
 * Pure layout for the pond enclosure. The bank is a brick ring capped with
 * light stone; the railing above it is a slim green-glazed balustrade made of a
 * top rail and evenly spaced posts, leaving open panels between them. The -z
 * run is split so the stair keeps its gap.
 */
export function pondLayout(b: Building): PondLayout {
  const { side, bankHeight, railingHeight } = pondSpec(b);
  const half = side / 2;
  const wall = POND_BANK_THICKNESS;
  const rail = POND_RAILING_THICKNESS;

  // The gap in the -z bank and railing is exactly the stair's outer width.
  const gap = p(b, "steps.width") + 2 * STEP_WALL_THICKNESS;
  const segment = (side - gap) / 2;
  const segmentCenter = gap / 2 + segment / 2;

  const banks: PondSegment[] = [
    { position: [0, bankHeight / 2, half - wall / 2], size: [side, bankHeight, wall] },
    {
      position: [-segmentCenter, bankHeight / 2, -half + wall / 2],
      size: [segment, bankHeight, wall],
    },
    {
      position: [segmentCenter, bankHeight / 2, -half + wall / 2],
      size: [segment, bankHeight, wall],
    },
    { position: [half - wall / 2, bankHeight / 2, 0], size: [wall, bankHeight, side] },
    { position: [-half + wall / 2, bankHeight / 2, 0], size: [wall, bankHeight, side] },
  ];

  const copingY = bankHeight + POND_COPING_HEIGHT / 2;
  const copingDepth = wall + 2 * POND_COPING_OVERHANG;
  const copings: PondSegment[] = [
    { position: [0, copingY, half - wall / 2], size: [side, POND_COPING_HEIGHT, copingDepth] },
    {
      position: [-segmentCenter, copingY, -half + wall / 2],
      size: [segment, POND_COPING_HEIGHT, copingDepth],
    },
    {
      position: [segmentCenter, copingY, -half + wall / 2],
      size: [segment, POND_COPING_HEIGHT, copingDepth],
    },
    { position: [half - wall / 2, copingY, 0], size: [copingDepth, POND_COPING_HEIGHT, side] },
    { position: [-half + wall / 2, copingY, 0], size: [copingDepth, POND_COPING_HEIGHT, side] },
  ];

  // Runs for the railing, split on -z to leave the stair gap open.
  const runs: Run[] = [
    { axis: "x", fixed: half - rail / 2, from: -half, to: half },
    { axis: "x", fixed: -half + rail / 2, from: -half, to: -gap / 2 },
    { axis: "x", fixed: -half + rail / 2, from: gap / 2, to: half },
    { axis: "z", fixed: half - rail / 2, from: -half, to: half },
    { axis: "z", fixed: -half + rail / 2, from: -half, to: half },
  ];

  const railY = bankHeight + railingHeight - POND_RAIL_CAP_HEIGHT / 2;
  const rails: PondSegment[] = [];
  const posts: PondSegment[] = [];

  for (const { axis, fixed, from, to } of runs) {
    const length = to - from;
    const center = (from + to) / 2;
    if (axis === "x") {
      rails.push({
        position: [center, railY, fixed],
        size: [length, POND_RAIL_CAP_HEIGHT, rail],
      });
    } else {
      rails.push({
        position: [fixed, railY, center],
        size: [rail, POND_RAIL_CAP_HEIGHT, length],
      });
    }

    const bays = Math.max(1, Math.round(length / POND_POST_SPACING));
    for (let i = 0; i <= bays; i += 1) {
      const at = from + (length * i) / bays;
      posts.push({
        position:
          axis === "x"
            ? [at, bankHeight + railingHeight / 2, fixed]
            : [fixed, bankHeight + railingHeight / 2, at],
        size: [POND_POST_SIZE, railingHeight, POND_POST_SIZE],
      });
    }
  }

  return {
    side,
    bankHeight,
    railingHeight,
    banks,
    copings,
    rails,
    posts,
  };
}

/** Near-black water base for đêm rằm (brief V5 palette). */
export const WATER_DARK = SCENE.waterDark;

/** Reflection buffer size on the high tier. The low tier fakes the moon path. */
export const WATER_REFLECTION_RESOLUTION = 128;

/** Horizontal direction toward the moon, used for the fake moon path. */
const MOON_DIRECTION = new THREE.Vector2(
  Math.sin(THREE.MathUtils.degToRad(MOON_AZIMUTH_DEG)),
  Math.cos(THREE.MathUtils.degToRad(MOON_AZIMUTH_DEG)),
).normalize();

/**
 * Dark-mirror pond surface. On the high tier a planar reflection shows the
 * pagoda, the lanterns and the moon; on the low tier a near-black physical
 * material carries a faked warm moon-path streak, so the water still reads at
 * night without a reflection pass.
 */
function WaterSurface({ side }: { side: number }) {
  const tier = useQualityTier();
  const reflective = reflectionsEnabled(tier);

  const lowWater = useMemo(() => {
    const moonColor = new THREE.Color("#FFE0A0");
    // Almost no environment specular: the night sky's bright moon lightformer
    // would otherwise turn the low-tier pond into a blue pool. The warm moon
    // path below is the only bright reflection on this tier.
    const water = new THREE.MeshPhysicalMaterial({
      color: WATER_DARK,
      roughness: 0.75,
      metalness: 0,
      clearcoat: 0,
      // Kill the broad blue specular the low moon throws across the plane; the
      // warm moon path below is the only reflection this tier should show.
      specularIntensity: 0.1,
      ior: 1.33,
      envMapIntensity: 0,
      // A whisper of indigo so the near water is not pure black on mobile.
      emissive: new THREE.Color("#050B12"),
      emissiveIntensity: 1,
    });
    water.onBeforeCompile = (shader) => {
      shader.uniforms.uMoonDir = { value: MOON_DIRECTION.clone() };
      shader.uniforms.uMoonColor = { value: moonColor };
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
varying vec3 vWaterWorld;`,
        )
        .replace(
          "#include <worldpos_vertex>",
          `#include <worldpos_vertex>
vWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform vec2 uMoonDir;
uniform vec3 uMoonColor;
varying vec3 vWaterWorld;`,
        )
        .replace(
          "#include <opaque_fragment>",
          `#include <opaque_fragment>
vec2 waterRel = vWaterWorld.xz;
float moonAlong = dot(waterRel, uMoonDir);
float moonPerp = abs(dot(waterRel, vec2(-uMoonDir.y, uMoonDir.x)));
float moonRipple = 0.72 + 0.28 * sin(moonAlong * 5.0 + 1.0);
float moonStreak =
  exp(-moonPerp * moonPerp * 1.8) *
  (1.0 - smoothstep(0.8, 7.4, abs(moonAlong - 0.8))) *
  moonRipple;
gl_FragColor.rgb += uMoonColor * moonStreak * 0.6;`,
        );
    };
    water.customProgramCacheKey = () => "timber-water-moonpath-v1";
    return water;
  }, []);

  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      name="water"
      userData={{ noMerge: true, assembly: { stage: "water" } }}
      material={reflective ? undefined : lowWater}
    >
      <planeGeometry args={[side, side]} />
      {reflective ? (
        <MeshReflectorMaterial
          resolution={WATER_REFLECTION_RESOLUTION}
          // No blur pass on the reflection: the night mirror is dark enough
          // that a crisp 128 px reflection reads well and costs less.
          blur={[0, 0]}
          mixBlur={0}
          mixStrength={1.6}
          roughness={0.15}
          metalness={0.1}
          depthScale={0.2}
          minDepthThreshold={0.2}
          maxDepthThreshold={1.0}
          color={WATER_DARK}
        />
      ) : null}
    </mesh>
  );
}

export function Pond() {
  const building = getBuilding();
  const layout = useMemo(() => pondLayout(building), [building]);

  // Lighter weathered brick so the 1 m bank does not read as a heavy dark mass.
  const brickMaterial = material("plasteredBrick");
  const copingMaterial = material("stone");
  const railMaterial = material("glazedGreenBrick");

  return (
    <group name="pond">
      <WaterSurface side={layout.side} />

      {layout.banks.map(({ position, size }) => (
        <mesh
          key={position.join(",")}
          position={position}
          material={brickMaterial}
        >
          <boxGeometry args={size} />
        </mesh>
      ))}

      {layout.copings.map(({ position, size }) => (
        <mesh
          key={position.join(",")}
          position={position}
          material={copingMaterial}
        >
          <boxGeometry args={size} />
        </mesh>
      ))}

      {layout.rails.map(({ position, size }) => (
        <mesh
          key={position.join(",")}
          position={position}
          material={railMaterial}
        >
          <boxGeometry args={size} />
        </mesh>
      ))}

      {layout.posts.map(({ position, size }) => (
        <mesh
          key={position.join(",")}
          position={position}
          material={railMaterial}
        >
          <boxGeometry args={size} />
        </mesh>
      ))}
    </group>
  );
}
