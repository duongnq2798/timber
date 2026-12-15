"use client";

import type {} from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material } from "./materials";

/** Thickness of the brick bank that rings the pond (shared with the stair run). */
export const POND_BANK_THICKNESS = 0.5;

/** Thickness of each stair side wall; the pond railing gap is sized to match. */
export const STEP_WALL_THICKNESS = 0.16;

export type PondSpec = {
  side: number;
  bankHeight: number;
  railingHeight: number;
};

export function pondSpec(b: Building): PondSpec {
  return {
    side: p(b, "pond.side"),
    bankHeight: p(b, "pond.bankHeight"),
    railingHeight: 0.8,
  };
}

type Pad = { x: number; z: number; scale: number };

function lotusPads(side: number): Pad[] {
  const half = side / 2;
  const pads: Pad[] = [];
  for (let index = 0; index < 32; index += 1) {
    const angle = index * 2.399963;
    const radius = 2.4 + (((index * 7) % 11) * (half - 3.2)) / 11;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    // Keep the stair approach clear.
    if (z < -1.4 && Math.abs(x) < 1.3) {
      continue;
    }
    pads.push({ x, z, scale: 0.7 + ((index * 3) % 5) * 0.12 });
  }
  return pads;
}

const BUDS: { x: number; z: number }[] = [
  { x: 3.2, z: 2.1 },
  { x: -4.1, z: 1.4 },
  { x: 2.6, z: -3.4 },
  { x: -2.9, z: -2.8 },
  { x: 5.2, z: -1.2 },
];

type Segment = {
  position: [number, number, number];
  size: [number, number, number];
};

export function Pond() {
  const building = getBuilding();
  const { side, bankHeight, railingHeight } = pondSpec(building);
  const half = side / 2;

  const pads = useMemo(() => lotusPads(side), [side]);
  const padsRef = useRef<THREE.InstancedMesh>(null);
  const padGeometry = useMemo(() => new THREE.CircleGeometry(0.34, 16), []);
  const padMaterial = material("glazedGreenBrick");
  const waterMaterial = material("water");
  const brickMaterial = material("brick");
  const railMaterial = material("glazedGreenBrick");
  const budMaterial = material("terracotta");

  useLayoutEffect(() => {
    const mesh = padsRef.current;
    if (mesh === null) {
      return;
    }
    const dummy = new THREE.Object3D();
    pads.forEach((pad, index) => {
      dummy.position.set(pad.x, 0.02, pad.z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.setScalar(pad.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [pads]);

  const wall = POND_BANK_THICKNESS;
  const rail = 0.22;
  // The gap in the -z bank and railing is exactly the stair's outer width.
  const gap = p(building, "steps.width") + 2 * STEP_WALL_THICKNESS;
  const segment = (side - gap) / 2;
  const segmentCenter = gap / 2 + segment / 2;
  const railY = bankHeight + railingHeight / 2;

  const banks: Segment[] = [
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

  const rails: Segment[] = [
    { position: [0, railY, half - rail / 2], size: [side, railingHeight, rail] },
    {
      position: [-segmentCenter, railY, -half + rail / 2],
      size: [segment, railingHeight, rail],
    },
    {
      position: [segmentCenter, railY, -half + rail / 2],
      size: [segment, railingHeight, rail],
    },
    { position: [half - rail / 2, railY, 0], size: [rail, railingHeight, side] },
    { position: [-half + rail / 2, railY, 0], size: [rail, railingHeight, side] },
  ];

  return (
    <group name="pond">
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={waterMaterial}>
        <planeGeometry args={[side, side]} />
      </mesh>

      <instancedMesh
        ref={padsRef}
        args={[padGeometry, padMaterial, pads.length]}
      />

      {BUDS.map((bud) => (
        <mesh
          key={`${bud.x}:${bud.z}`}
          position={[bud.x, 0.17, bud.z]}
          material={budMaterial}
        >
          <coneGeometry args={[0.12, 0.35, 8]} />
        </mesh>
      ))}

      {banks.map(({ position, size }) => (
        <mesh
          key={position.join(",")}
          position={position}
          material={brickMaterial}
        >
          <boxGeometry args={size} />
        </mesh>
      ))}

      {rails.map(({ position, size }) => (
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
