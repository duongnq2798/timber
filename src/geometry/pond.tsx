"use client";

import type {} from "@react-three/fiber";
import { useMemo } from "react";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material, stoneWithoutMoss } from "./materials";
import { AlignedBox } from "./AlignedBox";
import {
  POND_COPING_OVERHANG,
  POND_RAILING_HEIGHT,
  STEP_WALL_THICKNESS,
} from "./dimensions";

export { POND_COPING_OVERHANG, POND_RAILING_HEIGHT, STEP_WALL_THICKNESS };

/** Thickness of the brick bank that rings the pond (shared with the stair run). */
export const POND_BANK_THICKNESS = 0.5;

/** Slim green-glazed railing: 0.6 m tall, 0.2 m thick, on a balustrade rhythm. */
export const POND_RAILING_THICKNESS = 0.2;
/** Height of the thin top rail that caps the balustrade. */
export const POND_RAIL_CAP_HEIGHT = 0.12;
/** Square posts that punctuate the railing and leave open panels between them. */
export const POND_POST_SIZE = 0.2;
export const POND_POST_SPACING = 1.1;
/** Light stone coping that caps each bank wall. */
export const POND_COPING_HEIGHT = 0.08;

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
  /** Green-glazed inset panels between the posts. */
  panels: PondSegment[];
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
  const panels: PondSegment[] = [];
  const panelHeight = railingHeight - POND_RAIL_CAP_HEIGHT;
  const panelY = bankHeight + panelHeight / 2;
  const panelThickness = 0.06;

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
    const postCenters: number[] = [];
    for (let i = 0; i <= bays; i += 1) {
      const at = from + (length * i) / bays;
      postCenters.push(at);
      posts.push({
        position:
          axis === "x"
            ? [at, bankHeight + railingHeight / 2, fixed]
            : [fixed, bankHeight + railingHeight / 2, at],
        size: [POND_POST_SIZE, railingHeight, POND_POST_SIZE],
      });
    }
    // Green-glazed openwork panels fill the bays between consecutive posts.
    for (let i = 0; i < bays; i += 1) {
      const start = postCenters[i] + POND_POST_SIZE / 2;
      const end = postCenters[i + 1] - POND_POST_SIZE / 2;
      const panelLength = end - start;
      if (panelLength <= 0.05) {
        continue;
      }
      const center = (start + end) / 2;
      panels.push({
        position:
          axis === "x"
            ? [center, panelY, fixed]
            : [fixed, panelY, center],
        size:
          axis === "x"
            ? [panelLength, panelHeight, panelThickness]
            : [panelThickness, panelHeight, panelLength],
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
    panels,
  };
}

/** Calm, moss-green daytime pond surface (material-spec.json → water). */
export const WATER_COLOR = "#2F4A3F";

function WaterSurface({ side }: { side: number }) {
  const water = material("water");
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      name="water"
      userData={{ noMerge: true, assembly: { stage: "water" } }}
      material={water}
      receiveShadow
    >
      <planeGeometry args={[side, side]} />
    </mesh>
  );
}

export function Pond() {
  const building = getBuilding();
  const layout = useMemo(() => pondLayout(building), [building]);

  const plaster = material("plasteredBrick");
  const glazed = material("glazedGreenBrick");
  const copingMaterial = stoneWithoutMoss();

  return (
    <group name="pond">
      <WaterSurface side={layout.side} />

      {layout.banks.map(({ position, size }) => (
        <AlignedBox
          key={position.join(",")}
          position={position}
          material={plaster}
          mode="face"
          castShadow
          receiveShadow
          size={size}
        />
      ))}

      {layout.copings.map(({ position, size }) => (
        <AlignedBox
          key={position.join(",")}
          position={position}
          material={copingMaterial}
          mode="face"
          castShadow
          receiveShadow
          size={size}
        />
      ))}

      {layout.rails.map(({ position, size }) => (
        <AlignedBox
          key={position.join(",")}
          position={position}
          material={plaster}
          mode="face"
          castShadow
          receiveShadow
          size={size}
        />
      ))}

      {layout.posts.map(({ position, size }) => (
        <AlignedBox
          key={position.join(",")}
          position={position}
          material={plaster}
          mode="face"
          castShadow
          receiveShadow
          size={size}
        />
      ))}

      {layout.panels.map(({ position, size }) => (
        <AlignedBox
          key={position.join(",")}
          position={position}
          material={glazed}
          mode="face"
          castShadow
          receiveShadow
          size={size}
        />
      ))}
    </group>
  );
}
