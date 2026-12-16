"use client";

import type {} from "@react-three/fiber";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material } from "./materials";

export type Vec3 = [number, number, number];

export type PillarSpec = {
  radius: number;
  height: number;
  blocks: { y0: number; y1: number }[];
};

export function pillarSpec(b: Building): PillarSpec {
  const height = p(b, "pillar.height");
  const blockCount = Math.round(p(b, "pillar.blocks"));
  const blocks = Array.from({ length: blockCount }, (_, index) => ({
    y0: (height * index) / blockCount,
    y1: (height * (index + 1)) / blockCount,
  }));
  return { radius: p(b, "pillar.diameter") / 2, height, blocks };
}

export function Pillar() {
  const { radius, height, blocks } = pillarSpec(getBuilding());
  const stone = material("stone");

  return (
    <group name="pillar">
      {blocks.map((block) => (
        <mesh
          key={block.y0}
          position={[0, (block.y0 + block.y1) / 2, 0]}
          material={stone}
          castShadow
          receiveShadow
        >
          <cylinderGeometry
            args={[radius, radius, block.y1 - block.y0, 32]}
          />
        </mesh>
      ))}
      {/* A shallow collar marks the joint between the two stone blocks. */}
      <mesh position={[0, blocks[0]?.y1 ?? 0, 0]} material={stone} castShadow receiveShadow>
        <cylinderGeometry args={[radius * 1.03, radius * 1.03, 0.04, 32]} />
      </mesh>
      {/* A moulded plinth at the waterline and a capital under the struts. */}
      <mesh position={[0, 0.12, 0]} material={stone} castShadow receiveShadow>
        <cylinderGeometry args={[radius * 1.16, radius * 1.2, 0.24, 32]} />
      </mesh>
      <mesh position={[0, height - 0.1, 0]} material={stone} castShadow receiveShadow>
        <cylinderGeometry args={[radius * 1.14, radius * 1.06, 0.2, 32]} />
      </mesh>
    </group>
  );
}
