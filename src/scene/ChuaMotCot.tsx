"use client";

/*
 * The cursor and group transforms are mutated on live three.js objects handed
 * to the render loop; the React Compiler's immutability rule does not model
 * that, so it is disabled here.
 */
/* eslint-disable react-hooks/immutability */

import {
  useEffect,
  useLayoutEffect,
  useRef,
  type ComponentType,
  type JSX,
} from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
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
import { Gate } from "@/geometry/gate";
import { useTimber } from "@/lib/store";
import { partProvenance } from "@/lib/provenance";
import { AssembledPart, AssemblyScope } from "./Assembly";
import { mergeStaticSubtree } from "./mergeStatic";
import {
  applyProvenance,
  clearProvenance,
  disposePartMaterials,
  highlightPart,
  restorePart,
} from "./partMaterials";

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

const PART_COMPONENTS: Record<PartId, ComponentType> = {
  pond: Pond,
  steps: Steps,
  gate: Gate,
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

/**
 * Assembles the thirteen parts, separates them vertically from `explodeT`,
 * highlights the selected part and lets a click select one. `explodeT` lives
 * in TimberStore and is applied to the groups each frame so dragging the
 * slider never re-renders React.
 */
export function ChuaMotCot(): JSX.Element {
  const selectedPartId = useTimber((state) => state.selectedPartId);
  const shading = useTimber((state) => state.shading);
  const selectPart = useTimber((state) => state.selectPart);
  const gl = useThree((state) => state.gl);

  const groups = useRef(new Map<PartId, Group>());
  const partGroups = useRef(new Map<PartId, Group>());
  const mergedStatic = useRef(false);

  // Collapse each part's many small meshes into one draw call per material.
  // Runs once after the parts mount; the part groups still move and click.
  useLayoutEffect(() => {
    if (mergedStatic.current) {
      return;
    }
    mergedStatic.current = true;
    partGroups.current.forEach((group) => mergeStaticSubtree(group));
  }, []);

  // Apply provenance shading imperatively per part group (merged-static,
  // InstancedMesh and noMerge meshes alike), then layer the selection
  // highlight on top. Clearing the selection or leaving provenance restores
  // the original materials without leaking either swap.
  useEffect(() => {
    partGroups.current.forEach((group, id) => {
      if (shading === "provenance") {
        applyProvenance(group, partProvenance(id));
      } else {
        clearProvenance(group);
      }
      if (id === selectedPartId) {
        highlightPart(group);
      } else {
        restorePart(group);
      }
    });
  }, [selectedPartId, shading]);

  // Restore the cursor and dispose cached highlight materials on unmount.
  useEffect(() => {
    const element = gl.domElement;
    return () => {
      element.style.cursor = "auto";
      disposePartMaterials();
    };
  }, [gl]);

  useFrame(() => {
    const explodeT = useTimber.getState().explodeT;
    const eased = easeInOutCubic(explodeT);
    groups.current.forEach((group, id) => {
      const [x, y, z] = partPosition(id, eased);
      group.position.set(x, y, z);
    });
  });

  const handleClick = (id: PartId) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    selectPart(id);
  };

  const handleOver = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    gl.domElement.style.cursor = "pointer";
  };

  const handleOut = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    gl.domElement.style.cursor = "auto";
  };

  return (
    <group name="chua-mot-cot">
      <AssemblyScope>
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
              onPointerOver={handleOver}
              onPointerOut={handleOut}
            >
              <AssembledPart partId={id}>
                <group
                  ref={(group) => {
                    if (group === null) {
                      partGroups.current.delete(id);
                    } else {
                      partGroups.current.set(id, group);
                    }
                  }}
                >
                  <Part />
                </group>
              </AssembledPart>
            </group>
          );
        })}
      </AssemblyScope>
    </group>
  );
}
