"use client";

import type {} from "@react-three/fiber";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material } from "./materials";

export type FloorSpec = {
  side: number;
  topY: number;
  thickness: number;
};

export function floorSpec(b: Building): FloorSpec {
  return {
    side: p(b, "floor.side"),
    topY: p(b, "pillar.height") + p(b, "floor.zoneHeight"),
    thickness: 0.2,
  };
}

export function FloorFrame() {
  const { side, topY, thickness } = floorSpec(getBuilding());
  const limWood = material("limWood");
  const half = side / 2;
  const beam = 0.16;
  const beamHeight = 0.24;
  const beamY = topY - thickness - beamHeight / 2;

  const beams: { position: [number, number, number]; size: [number, number, number] }[] = [
    { position: [0, beamY, half - beam / 2], size: [side, beamHeight, beam] },
    { position: [0, beamY, -half + beam / 2], size: [side, beamHeight, beam] },
    { position: [half - beam / 2, beamY, 0], size: [beam, beamHeight, side] },
    { position: [-half + beam / 2, beamY, 0], size: [beam, beamHeight, side] },
  ];

  return (
    <group name="floorFrame">
      <mesh position={[0, topY - thickness / 2, 0]} material={limWood}>
        <boxGeometry args={[side, thickness, side]} />
      </mesh>
      {beams.map(({ position, size }) => (
        <mesh key={position.join(",")} position={position} material={limWood}>
          <boxGeometry args={size} />
        </mesh>
      ))}
    </group>
  );
}
