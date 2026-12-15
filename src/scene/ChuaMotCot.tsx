"use client";

import { useEffect, useRef, type ComponentType, type JSX } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import type { Group } from "three";
import { PARTS, type PartId } from "@/geometry/parts";
import { Pond } from "@/geometry/pond";
import { Steps } from "@/geometry/steps";
import { Pillar, type Vec3 } from "@/geometry/pillar";
import { Struts } from "@/geometry/struts";
import { FloorFrame } from "@/geometry/floor";
import { Beams, Columns, Walls } from "@/geometry/pavilion";
import { DauDao, RoofFrame, RoofTiles } from "@/geometry/roof";
import { RidgeOrnament } from "@/geometry/ridge";
import { useView } from "@/lib/store";

/** Base position [0,0,0] plus the part's explode offset scaled by `explodeT`. */
export function partPosition(id: PartId, explodeT: number): Vec3 {
  const [x, y, z] = PARTS[id].explodeOffset;
  return [x * explodeT, y * explodeT, z * explodeT];
}

/**
 * Cubic ease-in-out applied to the linear explode progress, so the parts
 * start and stop gently instead of snapping into motion.
 */
export function easeInOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped < 0.5
    ? 4 * clamped ** 3
    : 1 - (-2 * clamped + 2) ** 3 / 2;
}

const DESTROYED_PARTS: PartId[] = ["pond", "steps", "pillar", "struts"];

/**
 * Which parts stand in a given structure. The 1954 destruction left only the
 * pond, the stairs, the stone pillar and the wooden struts.
 */
export function visibleParts(structure: "intact" | "destroyed"): PartId[] {
  if (structure === "destroyed") {
    return [...DESTROYED_PARTS];
  }
  return Object.keys(PARTS) as PartId[];
}

const PART_COMPONENTS: Record<PartId, ComponentType> = {
  pond: Pond,
  steps: Steps,
  pillar: Pillar,
  struts: Struts,
  floorFrame: FloorFrame,
  columns: Columns,
  beams: Beams,
  walls: Walls,
  roofFrame: RoofFrame,
  roofTiles: RoofTiles,
  dauDao: DauDao,
  ridgeOrnament: RidgeOrnament,
};

const EXPLODE_DURATION_S = 0.8;

/**
 * Assembles the parts bottom to top, animates the exploded view and lets a
 * click select a part. `explodeT` is held in a ref and applied to the groups
 * each frame so the 0.8 s ease never re-renders React.
 */
export function ChuaMotCot(): JSX.Element {
  const exploded = useView((state) => state.exploded);
  const selectPart = useView((state) => state.selectPart);

  const groups = useRef(new Map<PartId, Group>());
  const explodeT = useRef(0);
  const reducedMotion = useRef(false);

  useEffect(() => {
    reducedMotion.current =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  useFrame((_, delta) => {
    const target = exploded ? 1 : 0;
    if (reducedMotion.current) {
      explodeT.current = target;
    } else {
      const remaining = target - explodeT.current;
      const step = Math.min(Math.abs(remaining), delta / EXPLODE_DURATION_S);
      explodeT.current += Math.sign(remaining) * step;
    }
    groups.current.forEach((group, id) => {
      group.position.set(...partPosition(id, easeInOutCubic(explodeT.current)));
    });
  });

  const handleClick = (id: PartId) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    selectPart(id);
  };

  return (
    <group name="chua-mot-cot">
      {(Object.keys(PART_COMPONENTS) as PartId[]).map((id) => {
        const Part = PART_COMPONENTS[id];
        return (
          <group
            key={id}
            name={id}
            ref={(group) => {
              if (group === null) {
                groups.current.delete(id);
              } else {
                groups.current.set(id, group);
              }
            }}
            onClick={handleClick(id)}
          >
            <Part />
          </group>
        );
      })}
    </group>
  );
}
