"use client";

import type {} from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material, stoneWithoutMoss } from "./materials";
import { AlignedBox } from "./AlignedBox";
import { floorSpec } from "./floor";
import { POND_BANK_THICKNESS, STEP_WALL_THICKNESS } from "./pond";

export type StepsSpec = {
  count: number;
  width: number;
  riser: number;
  tread: number;
  startZ: number;
};

export function stepsSpec(b: Building): StepsSpec {
  const count = Math.round(p(b, "steps.count"));
  const width = p(b, "steps.width");
  const bankHeight = p(b, "pond.bankHeight");
  const floor = floorSpec(b);
  const riser = (floor.topY - bankHeight) / count;
  // The staircase comes in from -z and spans the whole run: its lowest step
  // meets the pond bank's inner face, its top step meets the floor edge.
  const bankInnerZ = p(b, "pond.side") / 2 - POND_BANK_THICKNESS;
  const floorEdgeZ = floor.side / 2;
  const tread = (bankInnerZ - floorEdgeZ) / count;
  const startZ = -bankInnerZ;
  return { count, width, riser, tread, startZ };
}

/** Height of the stair side wall above each tread's nosing. */
export const STEP_WALL_HEIGHT = 0.15;
/** Thin coping that caps each side wall. */
export const STEP_COPING_HEIGHT = 0.06;
export const STEP_COPING_OVERHANG = 0.03;
/** Foundation block at the foot of the stair; the only mass below the bank. */
export const STEP_FOOTING_DEPTH = 0.3;
export const STEP_FOOTING_OVERHANG = 0.15;

export type StairStep = {
  index: number;
  /** Front (low, +z) edge of the tread, where its riser rises. */
  zFront: number;
  /** Back (high, -z) edge of the tread. */
  zBack: number;
  /** Height of the horizontal tread. */
  treadY: number;
};

export type StairSideWall = {
  side: -1 | 1;
  /** Centre of the wall along x. */
  x: number;
};

export type StairFooting = {
  position: [number, number, number];
  size: [number, number, number];
};

export type StepsLayout = {
  count: number;
  width: number;
  riser: number;
  tread: number;
  startZ: number;
  endZ: number;
  bankHeight: number;
  /** Height of the nosing line at `z`; it passes through every step nosing. */
  nosingLineY: (z: number) => number;
  /** Height of the sloped soffit at `z`, one riser below the nosing line. */
  soffitY: (z: number) => number;
  /** Height of each side wall's top edge at `z`. */
  sideWallTopY: (z: number) => number;
  steps: StairStep[];
  sideWalls: StairSideWall[];
  footing: StairFooting;
};

/**
 * Pure layout for the stair. The stair mass is a sloped wedge: its top is the
 * run of treads and risers, its underside is the soffit line that springs from
 * the bank top and meets the floor edge. The side walls are parallelogram
 * bands between that soffit and a top edge parallel to the nosing line, so the
 * whole stair follows the slope instead of dropping to the water as a box.
 */
export function stepsLayout(b: Building): StepsLayout {
  const { count, width, riser, tread, startZ } = stepsSpec(b);
  const bankHeight = p(b, "pond.bankHeight");
  const endZ = startZ + count * tread;
  const slope = riser / tread;

  const nosingLineY = (z: number) => bankHeight + riser + (z - startZ) * slope;
  const soffitY = (z: number) => nosingLineY(z) - riser;
  const sideWallTopY = (z: number) => nosingLineY(z) + STEP_WALL_HEIGHT;

  const steps: StairStep[] = Array.from({ length: count }, (_, index) => {
    const zFront = startZ + index * tread;
    return {
      index,
      zFront,
      zBack: zFront + tread,
      treadY: bankHeight + (index + 1) * riser,
    };
  });

  const sideWalls: StairSideWall[] = ([-1, 1] as const).map((side) => ({
    side,
    x: side * (width / 2 + STEP_WALL_THICKNESS / 2),
  }));

  // Tuck the footing into the bank so nothing but this block dips below it.
  const footing: StairFooting = {
    position: [0, bankHeight - STEP_FOOTING_DEPTH / 2, startZ - 0.15],
    size: [
      width + 2 * STEP_WALL_THICKNESS + 2 * STEP_FOOTING_OVERHANG,
      STEP_FOOTING_DEPTH,
      0.6,
    ],
  };

  return {
    count,
    width,
    riser,
    tread,
    startZ,
    endZ,
    bankHeight,
    nosingLineY,
    soffitY,
    sideWallTopY,
    steps,
    sideWalls,
    footing,
  };
}

/** The stepped top and sloped soffit of the stair, as a closed profile in z-y. */
function bodyProfile(layout: StepsLayout): [number, number][] {
  const points: [number, number][] = [[layout.startZ, layout.bankHeight]];
  for (const step of layout.steps) {
    points.push([step.zFront, step.treadY]);
    points.push([step.zBack, step.treadY]);
  }
  // closePath() runs the soffit from the top back edge to the bottom front.
  return points;
}

/** Parallelogram side wall profile in z-y: soffit along the bottom, coping top. */
function wallProfile(layout: StepsLayout): [number, number][] {
  const { startZ, endZ } = layout;
  return [
    [startZ, layout.soffitY(startZ)],
    [endZ, layout.soffitY(endZ)],
    [endZ, layout.sideWallTopY(endZ)],
    [startZ, layout.sideWallTopY(startZ)],
  ];
}

/** Extrude a z-y profile along the stair width (local +z maps to world -x). */
function extrudeProfile(
  points: [number, number][],
  depth: number,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  points.forEach(([z, y], index) => {
    if (index === 0) {
      shape.moveTo(z, y);
    } else {
      shape.lineTo(z, y);
    }
  });
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });
}

export function Steps() {
  const building = getBuilding();
  const layout = useMemo(() => stepsLayout(building), [building]);
  const body = useMemo(
    () => extrudeProfile(bodyProfile(layout), layout.width),
    [layout],
  );
  const wall = useMemo(
    () => extrudeProfile(wallProfile(layout), STEP_WALL_THICKNESS),
    [layout],
  );

  // Photo-accurate split: red-brown brick treads and risers, pale lime-plaster
  // side walls, copings and footing, and stone kept for the pale nosings only.
  const brick = material("brick");
  const plaster = material("plasteredBrick");
  const stone = stoneWithoutMoss();

  const { startZ, endZ } = layout;
  const run = endZ - startZ;
  const rise = layout.sideWallTopY(endZ) - layout.sideWallTopY(startZ);
  const slopeLength = Math.hypot(run, rise);
  const slopeAngle = Math.atan2(rise, run);
  const copingWidth = STEP_WALL_THICKNESS + 2 * STEP_COPING_OVERHANG;
  const copingY =
    (layout.sideWallTopY(startZ) + layout.sideWallTopY(endZ)) / 2 +
    STEP_COPING_HEIGHT / 2;
  const copingZ = (startZ + endZ) / 2;

  return (
    <group name="steps">
      {/* Sloped stair mass: stepped top, straight soffit. */}
      <mesh
        geometry={body}
        material={brick}
        position={[layout.width / 2, 0, 0]}
        rotation={[0, -Math.PI / 2, 0]}
        castShadow
        receiveShadow
      />

      {layout.sideWalls.map(({ side, x }) => (
        <group key={side}>
          <mesh
            geometry={wall}
            material={plaster}
            position={[x + STEP_WALL_THICKNESS / 2, 0, 0]}
            rotation={[0, -Math.PI / 2, 0]}
            castShadow
            receiveShadow
          />
          <AlignedBox
            position={[x, copingY, copingZ]}
            rotation={[-slopeAngle, 0, 0]}
            material={plaster}
            mode="face"
            castShadow
            receiveShadow
            size={[copingWidth, STEP_COPING_HEIGHT, slopeLength]}
          />
        </group>
      ))}

      <AlignedBox
        position={layout.footing.position}
        material={plaster}
        mode="face"
        receiveShadow
        size={layout.footing.size}
      />

      {/* Pale stone nosings give every tread and riser a readable edge. */}
      {layout.steps.map((step) => (
        <AlignedBox
          key={`nosing-${step.index}`}
          position={[0, step.treadY - 0.02, step.zFront + 0.05]}
          material={stone}
          mode="face"
          receiveShadow
          size={[layout.width + 0.06, 0.05, 0.14]}
        />
      ))}
    </group>
  );
}
