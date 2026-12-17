"use client";

/*
 * The cursor and group transforms are mutated on live three.js objects handed
 * to the render loop; the React Compiler's immutability rule does not model
 * that, so it is disabled here.
 */
/* eslint-disable react-hooks/immutability */

import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  type JSX,
} from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import type { Group } from "three";
import { PARTS, type PartId } from "@/geometry/parts";
import {
  disposeHeritageMaterials,
  preloadHeritageMaterials,
} from "@/geometry/heritageMaterials";

type Vec3 = [number, number, number];
import { useTimber } from "@/lib/store";
import { partProvenance } from "@/lib/provenance";
import { ACTIVE_MONUMENT } from "@/lib/monument";
import { AssembledPart, AssemblyScope } from "./AssemblyDriver";
import { mergeStaticSubtree } from "./mergeStatic";
import { ScultaPart, preloadHeritageSculpts } from "./ScultaPart";
import { HeritageDecor } from "./HeritageDecor";
import {
  applyFinish,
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

const PART_IDS = Object.keys(PARTS) as PartId[];

declare global {
  interface Window {
    __timberModelsReady?: boolean;
  }
}

/**
 * Warm the heritage WebP maps and sculpt GLBs in the background once the CAD
 * scene is ready, so the first `Mộc bản` <-> `Hoàn thiện` swap never stalls a
 * frame. Falls back to a 300 ms timer where `requestIdleCallback` is missing.
 */
function scheduleIdleHeritagePreload(): void {
  const run = (): void => {
    preloadHeritageMaterials();
    preloadHeritageSculpts();
  };
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(run, { timeout: 2000 });
    return;
  }
  window.setTimeout(run, 300);
}

/**
 * Assembles the thirteen Sculta parts, separates them vertically from
 * `explodeT`, highlights the selected part and lets a click select one.
 * `explodeT` lives in TimberStore and is applied to the groups each frame so
 * dragging the slider never re-renders React.
 */
export function ChuaMotCot(): JSX.Element {
  const selectedPartId = useTimber((state) => state.selectedPartId);
  const shading = useTimber((state) => state.shading);
  const finish = useTimber((state) => state.finish);
  const selectPart = useTimber((state) => state.selectPart);
  const gl = useThree((state) => state.gl);

  const groups = useRef(new Map<PartId, Group>());
  const partGroups = useRef(new Map<PartId, Group>());
  const mergedStatic = useRef(false);
  const lastFinish = useRef(finish);

  // Collapse each part's meshes into one draw call per material, refresh the
  // frozen shadow map once the GLBs are in the scene, and mark the scene ready
  // for the deterministic capture contract.
  useLayoutEffect(() => {
    if (mergedStatic.current) {
      return;
    }
    mergedStatic.current = true;
    partGroups.current.forEach((group) => mergeStaticSubtree(group));
    gl.shadowMap.needsUpdate = true;
    window.__timberModelsReady = true;
    scheduleIdleHeritagePreload();
  }, [gl]);

  // Swap each part group to the active finish first, then apply provenance
  // shading and layer the selection highlight on top. Clearing the selection,
  // leaving provenance or switching finish restores the right base material
  // without leaking any swap. This runs after React commits the subtree, so
  // the sculpt parts' new heritage (or CAD) meshes are already in the group.
  useEffect(() => {
    if (lastFinish.current !== finish) {
      lastFinish.current = finish;
      // Release highlight clones built against the previous finish's base.
      disposePartMaterials();
      // The sculpt parts mount a new subtree on a finish swap; refresh the
      // frozen shadow map after the swap commits (a suspended heritage GLB
      // resolves in a later commit, where ShadowUpdater's finish effect does
      // not re-run).
      gl.shadowMap.needsUpdate = true;
    }
    partGroups.current.forEach((group, id) => {
      applyFinish(group, id, finish);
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
  }, [gl, selectedPartId, shading, finish]);

  // Restore the cursor and dispose cached highlight and heritage materials on
  // unmount.
  useEffect(() => {
    const element = gl.domElement;
    return () => {
      element.style.cursor = "auto";
      disposePartMaterials();
      disposeHeritageMaterials();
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
    <group name={ACTIVE_MONUMENT.id}>
      <AssemblyScope>
        {PART_IDS.map((id) => (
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
                <ScultaPart id={id} />
              </group>
            </AssembledPart>
          </group>
        ))}
      </AssemblyScope>
      {/* Own boundary: the decor GLB never suspends the pagoda itself. */}
      <Suspense fallback={null}>
        <HeritageDecor />
      </Suspense>
    </group>
  );
}
