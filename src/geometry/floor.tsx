"use client";

import type {} from "@react-three/fiber";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material } from "./materials";
import { AlignedBox } from "./AlignedBox";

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

  // Closely spaced joists under the deck, visible between the frame beams.
  const joistCount = 7;
  const joistY = topY - thickness - 0.06;
  const joists = Array.from({ length: joistCount }, (_, index) => {
    const z = -half + ((index + 0.5) * side) / joistCount;
    return { position: [0, joistY, z] as [number, number, number], size: [side, 0.1, 0.06] as [number, number, number] };
  });

  return (
    <group name="floorFrame">
      {/* The deck is its own assembly step, so V5c needs a live handle on it:
          noMerge keeps mergeStaticSubtree from baking it away and losing the
          userData tag. The square deck forces its grain along X. */}
      <AlignedBox
        size={[side, thickness, side]}
        forceLongAxis={0}
        position={[0, topY - thickness / 2, 0]}
        material={limWood}
        userData={{ assembly: { stage: "floor" }, noMerge: true }}
        castShadow
        receiveShadow
      />
      {beams.map(({ position, size }) => (
        <AlignedBox
          key={position.join(",")}
          size={size}
          position={position}
          material={limWood}
          castShadow
          receiveShadow
        />
      ))}
      {joists.map(({ position, size }) => (
        <AlignedBox
          key={`joist-${position[2]}`}
          size={size}
          position={position}
          material={limWood}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  );
}
