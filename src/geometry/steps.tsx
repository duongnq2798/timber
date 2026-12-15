"use client";

import type {} from "@react-three/fiber";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material } from "./materials";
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

export function Steps() {
  const building = getBuilding();
  const { count, width, riser, tread, startZ } = stepsSpec(building);
  const bankHeight = p(building, "pond.bankHeight");
  const brick = material("brick");
  const wallThickness = STEP_WALL_THICKNESS;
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
