"use client";

import type {} from "@react-three/fiber";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material } from "./materials";
import { floorSpec } from "./floor";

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
  const tread = 0.3;
  // The staircase comes in from -z; its top step's inner edge meets the floor edge.
  const startZ = -floor.side / 2 - count * tread;
  return { count, width, riser, tread, startZ };
}

export function Steps() {
  const building = getBuilding();
  const { count, width, riser, tread, startZ } = stepsSpec(building);
  const bankHeight = p(building, "pond.bankHeight");
  const brick = material("brick");
  const wallThickness = 0.16;
  const wallRise = 0.25;

  const steps = Array.from({ length: count }, (_, index) => {
    const top = bankHeight + (index + 1) * riser;
    const z = startZ + (index + 0.5) * tread;
    return { index, top, z };
  });

  return (
    <group name="steps">
      {steps.map(({ index, top, z }) => (
        <group key={index}>
          <mesh position={[0, top / 2, z]} material={brick}>
            <boxGeometry args={[width, top, tread]} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              position={[
                side * (width / 2 + wallThickness / 2),
                (top + wallRise) / 2,
                z,
              ]}
              material={brick}
            >
              <boxGeometry args={[wallThickness, top + wallRise, tread]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}
