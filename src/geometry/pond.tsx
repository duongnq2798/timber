"use client";

import type {} from "@react-three/fiber";
import { useMemo } from "react";
import { MeshReflectorMaterial } from "@react-three/drei";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { reflectionsEnabled, useQualityTier } from "@/scene/quality";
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

/** Deep jade water tint from the "Nắng sớm" colour script (spec §10c). */
export const WATER_JADE = "#2E5A50";

/** Reflection buffer size on the high tier. The low tier turns reflection off. */
export const WATER_REFLECTION_RESOLUTION = 256;

/**
 * Reflective pond surface. On the high tier a fairly clear planar reflection
 * shows the pagoda and the warm sky; on the low tier it falls back to a plain
 * jade plane so the reflection pass costs nothing. The tier is read from the
 * quality context so the performance monitor can switch it off live.
 */
function WaterSurface({ side }: { side: number }) {
  const tier = useQualityTier();
  const reflective = reflectionsEnabled(tier);

  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      name="water"
      userData={{ noMerge: true }}
    >
      <planeGeometry args={[side, side]} />
      {reflective ? (
        <MeshReflectorMaterial
          resolution={WATER_REFLECTION_RESOLUTION}
          blur={[160, 70]}
          mixBlur={0.75}
          mixStrength={1.15}
          roughness={0.45}
          metalness={0}
          depthScale={0.2}
          minDepthThreshold={0.2}
          maxDepthThreshold={1.0}
          color={WATER_JADE}
        />
      ) : (
        // Low tier: a glossy physical jade that mirrors the procedural
        // environment through its clearcoat, so it still reads as water
        // instead of a flat mint plane.
        <meshPhysicalMaterial
          color={WATER_JADE}
          roughness={0.12}
          metalness={0}
          clearcoat={1}
          clearcoatRoughness={0.06}
          envMapIntensity={1.6}
        />
      )}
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
