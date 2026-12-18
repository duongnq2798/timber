"use client";

import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type JSX,
  type ReactNode,
} from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { PartId } from "@/geometry/parts";
import { useTimber } from "@/lib/store";
import { ACTIVE_MONUMENT } from "@/lib/monument";
import {
  STAGES,
  dropOffset,
  getAssemblyForMonument,
  getStage,
  isStageId,
  revealCount,
  stageLocal,
  type Assembly,
  type Stage,
  type StageId,
} from "./assembly";

/**
 * The "Dựng chùa" driver.
 *
 * Every part is wrapped in an `AssembledPart` group. The driver drops those
 * groups in one stage at a time, reveals instanced repeats by raising
 * `InstancedMesh.count` (ordered, so tiles lay eave to ridge), and keeps the
 * shared `build` state's piece counter in step with what is actually visible.
 *
 * The geometry opts into per-piece reveal with
 * `userData.assembly = { stage: StageId, ordered: true }` on an InstancedMesh;
 * a plain mesh carrying the same tag appears when its stage opens. Anything
 * untagged is counted as part of its part's own drop-in.
 */

/*
 * The driver mutates live three.js objects (group positions, instance counts)
 * from the frame loop. That is the intended API for R3F; the reveal helpers
 * below are exported so that mutation can be unit tested.
 */

export type InstancedUnit = {
  kind: "instanced";
  mesh: THREE.InstancedMesh;
  stage: StageId;
  /** Allocated maximum, from `instanceMatrix.count`. */
  max: number;
};

export type ObjectUnit = {
  kind: "object";
  object: THREE.Object3D;
  stage: StageId;
};

export type StaticUnit = {
  kind: "static";
  part: PartId;
  stage: StageId;
  count: number;
};

export type Unit = InstancedUnit | ObjectUnit | StaticUnit;

export type Census = { units: Unit[]; total: number };

type AssemblyTag = { stage?: unknown; ordered?: unknown };

function tagStage(
  object: THREE.Object3D,
  assembly: Assembly,
): StageId | null {
  const tag = object.userData?.assembly as AssemblyTag | undefined;
  if (tag === undefined || tag === null) {
    return null;
  }
  return isStageId(tag.stage, assembly) ? tag.stage : null;
}

/**
 * Count what can be revealed, before `mergeStaticSubtree` collapses the small
 * meshes: each visible mesh is one piece, each ordered instance is one piece.
 *
 * The instanced maximum comes from `instanceMatrix.count` (the allocated
 * size), never from the live `count`: the driver raises `count` as pieces are
 * laid, and a component may mount with `count = 0`.
 */
export function census(
  groups: Map<PartId, THREE.Group>,
  assembly: Assembly = getAssemblyForMonument(ACTIVE_MONUMENT.id),
): Census {
  const units: Unit[] = [];
  let total = 0;

  groups.forEach((group, partId) => {
    const partStage = assembly.partStage[partId];
    let statics = 0;
    const tagged: Unit[] = [];

    group.traverse((object) => {
      if (object === group) {
        return;
      }
      const stage = tagStage(object, assembly);
      const instanced = object as THREE.InstancedMesh;

      if (instanced.isInstancedMesh) {
        const max = Math.max(
          0,
          instanced.instanceMatrix?.count ?? instanced.count,
        );
        if (stage !== null) {
          tagged.push({ kind: "instanced", mesh: instanced, stage, max });
          total += max;
        } else {
          // An untagged instanced mesh still represents `max` pieces; it joins
          // its part's stage rather than disappearing from the counter.
          statics += max;
        }
        return;
      }

      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) {
        if (!mesh.visible || mesh.userData?.__mergedStatic === true) {
          return;
        }
        if (stage !== null) {
          tagged.push({ kind: "object", object, stage });
          total += 1;
        } else {
          statics += 1;
        }
        return;
      }

      if (stage !== null) {
        tagged.push({ kind: "object", object, stage });
        total += 1;
      }
    });

    if (statics > 0) {
      units.push({ kind: "static", part: partId, stage: partStage, count: statics });
      total += statics;
    }
    units.push(...tagged);
  });

  return { units, total };
}

/**
 * Apply a progress to the census units: raise each tagged InstancedMesh's
 * `count` along its ordered reveal, show tagged objects when their stage
 * opens, and count landed static pieces. Returns how many pieces are visible.
 *
 * At progress 1 every instanced mesh is restored to its allocated maximum,
 * which matters after the driver has lowered `count` for a scrub.
 */
export function applyReveal(
  units: readonly Unit[],
  progress: number,
  reducedMotion: boolean,
  stages: readonly Stage[] = STAGES,
): number {
  const locals = new Map<StageId, number>();
  for (const stage of stages) {
    locals.set(stage.id, stageLocal(progress, stage));
  }

  let revealed = 0;
  for (const unit of units) {
    const local = locals.get(unit.stage) ?? 0;
    const instant = reducedMotion && local > 0;
    switch (unit.kind) {
      case "instanced": {
        const count = revealCount(unit.max, instant ? 1 : local);
        if (unit.mesh.count !== count) {
          unit.mesh.count = count;
        }
        revealed += count;
        break;
      }
      case "object": {
        const visible = local > 0;
        if (unit.object.visible !== visible) {
          unit.object.visible = visible;
        }
        revealed += visible ? 1 : 0;
        break;
      }
      case "static": {
        // The wrapper shows the whole part as soon as its stage opens, so
        // count its pieces at that same moment — not once the drop lands.
        revealed += local > 0 ? unit.count : 0;
        break;
      }
    }
  }
  return revealed;
}

const AssemblyGroups = createContext<Map<PartId, THREE.Group> | null>(null);

/** Provides the part registry and mounts the driver once per scene. */
export function AssemblyScope({
  children,
  monumentId = ACTIVE_MONUMENT.id,
}: {
  children: ReactNode;
  monumentId?: string;
}): JSX.Element {
  const groups = useMemo(() => new Map<PartId, THREE.Group>(), []);
  return (
    <AssemblyGroups.Provider value={groups}>
      {/* The driver comes last so every part ref is attached before its
          layout effect takes the census. */}
      {children}
      <AssemblyDriver groups={groups} monumentId={monumentId} />
    </AssemblyGroups.Provider>
  );
}

/**
 * One part's animation wrapper. The driver moves this group vertically for the
 * drop; the explode offset lives on the parent group, so the two compose.
 */
export function AssembledPart({
  partId,
  children,
}: {
  partId: PartId;
  children: ReactNode;
}): JSX.Element {
  const groups = useContext(AssemblyGroups);

  return (
    <group
      name={`assembly-${partId}`}
      ref={(group) => {
        if (groups === null) {
          return;
        }
        if (group === null) {
          groups.delete(partId);
        } else {
          groups.set(partId, group);
        }
      }}
    >
      {children}
    </group>
  );
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function AssemblyDriver({
  groups,
  monumentId,
}: {
  groups: Map<PartId, THREE.Group>;
  monumentId: string;
}): null {
  const assembly = getAssemblyForMonument(monumentId);
  const censusRef = useRef<Census | null>(null);
  // StrictMode runs layout effects twice in dev. The second run would see the
  // statics already hidden by `mergeStaticSubtree`, so the census must happen
  // exactly once, before that merge.
  const censusDone = useRef(false);
  const progressRef = useRef(1);
  const writtenRef = useRef(1);
  const writeClock = useRef(0);
  const reducedMotion = useRef(false);
  const setBuildTotal = useTimber((state) => state.setBuildTotal);

  useLayoutEffect(() => {
    const state = useTimber.getState();
    progressRef.current = state.buildProgress;
    writtenRef.current = state.buildProgress;
    reducedMotion.current = prefersReducedMotion();
    if (censusDone.current || groups.size === 0) {
      return;
    }
    censusDone.current = true;
    const result = census(groups, assembly);
    censusRef.current = result;
    setBuildTotal(result.total);
  }, [groups, setBuildTotal, assembly]);

  useFrame((_, delta) => {
    const state = useTimber.getState();
    const {
      mode,
      buildPlaying,
      buildSpeed,
      buildProgress,
      setBuildProgress,
      setBuildPlaying,
    } = state;

    // Defensive: if the layout effect ran before the part refs attached, take
    // the census on the first frame that can see the parts.
    if (!censusDone.current && groups.size > 0) {
      censusDone.current = true;
      const result = census(groups, assembly);
      censusRef.current = result;
      setBuildTotal(result.total);
    }

    const data = censusRef.current;

    if (mode !== "build") {
      // Overview and explode always show the whole pagoda, assembled in the
      // case of overview and separated by explodeT in explode.
      groups.forEach((group) => {
        if (!group.visible) {
          group.visible = true;
        }
        if (group.position.y !== 0) {
          group.position.y = 0;
        }
      });
      if (data !== null) {
        applyReveal(data.units, 1, true, assembly.stages);
      }
      progressRef.current = 1;
      writtenRef.current = buildProgress;
      return;
    }

    // A scrub or replay changed the store behind our back: adopt it.
    if (Math.abs(buildProgress - writtenRef.current) > 1e-6) {
      progressRef.current = buildProgress;
      writtenRef.current = buildProgress;
    }

    let progress = progressRef.current;
    if (buildPlaying) {
      progress = Math.min(
        1,
        progress + (delta * buildSpeed) / assembly.durationS,
      );
      progressRef.current = progress;
      if (progress >= 1) {
        setBuildPlaying(false);
      }
    }

    const locals = new Map<StageId, number>();
    for (const stage of assembly.stages) {
      locals.set(stage.id, stageLocal(progress, stage));
    }

    // Drop the part wrappers. Reduced motion keeps every part in place and
    // lets the stages reveal instantly instead.
    groups.forEach((group, partId) => {
      const stage = getStage(assembly.partStage[partId], assembly);
      const local = locals.get(stage.id) ?? 0;
      const visible = local > 0;
      if (group.visible !== visible) {
        group.visible = visible;
      }
      const y = !visible
        ? assembly.dropHeightM
        : reducedMotion.current
          ? 0
          : dropOffset(progress, stage, assembly);
      if (group.position.y !== y) {
        group.position.y = y;
      }
    });

    if (data === null) {
      return;
    }

    const revealed = applyReveal(
      data.units,
      progress,
      reducedMotion.current,
      assembly.stages,
    );

    // Write back at about 20 Hz (plus the final frame) so the counter and the
    // scrubber update without a React render on every animation frame.
    writeClock.current += delta;
    const finished = progress >= 1;
    const progressChanged = Math.abs(progress - writtenRef.current) > 1e-6;
    const stepChanged = state.buildStep !== revealed;
    if (
      (progressChanged || stepChanged) &&
      (finished || !buildPlaying || writeClock.current >= 0.05)
    ) {
      writeClock.current = 0;
      setBuildProgress(progress, revealed);
      writtenRef.current = progress;
    }
  });

  return null;
}
