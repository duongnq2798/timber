/**
 * "Dựng chùa": the pure ordering and timing of the assembly.
 *
 * This module holds no React and no three.js so the sequence can be tested in
 * a node environment. `Assembly.tsx` turns these numbers into motion, and
 * `BuildControls` turns them into a scrubber and a piece counter.
 *
 * Every number and label comes from the monument manifest
 * (`data/monuments/<id>.manifest.json`). The whole build takes
 * `BUILD_DURATION_S` at 1x. Every stage owns a window of normalised progress
 * [start, start + duration); the windows are contiguous and cover 0..1, so a
 * given progress maps to exactly one stage.
 */

import type { Bilingual } from "@/lib/data/schema";
import type { PartId } from "@/geometry/parts";
import { ACTIVE_MONUMENT } from "@/lib/monument";
import { getMonumentManifest } from "@/lib/monumentManifest";

export type StageId =
  | "bank"
  | "water"
  | "pillar"
  | "struts"
  | "floorFrame"
  | "floor"
  | "steps"
  | "columns"
  | "beams"
  | "walls"
  | "roofFrame"
  | "roofTiles"
  | "dauDao"
  | "ridge";

export type Stage = {
  id: StageId;
  /** Normalised progress where the stage opens (0..1). */
  start: number;
  /** Normalised share of the whole build (fractions of 1). */
  duration: number;
  /** Parts whose drop-in this stage drives. Empty for finale-only stages. */
  parts: readonly PartId[];
  /** Stage name in both languages, from the manifest. */
  label: Bilingual;
  /** One-line structural caption in both languages, from the manifest. */
  caption: Bilingual;
};

export type Assembly = {
  durationS: number;
  dropHeightM: number;
  dropFraction: number;
  stages: readonly Stage[];
  partStage: Record<PartId, StageId>;
};

function buildAssembly(id: string): Assembly {
  const manifest = getMonumentManifest(id);
  const specs = manifest.assembly.stages;
  const total = specs.reduce((sum, spec) => sum + spec.seconds, 0);
  let elapsed = 0;
  const stages: Stage[] = specs.map((spec) => {
    const stage: Stage = {
      id: spec.id as StageId,
      start: elapsed / total,
      duration: spec.seconds / total,
      parts: spec.parts as PartId[],
      label: spec.label,
      caption: spec.caption,
    };
    elapsed += spec.seconds;
    return stage;
  });
  const partStage = {} as Record<PartId, StageId>;
  for (const part of manifest.parts) {
    partStage[part.id as PartId] = part.stageId as StageId;
  }
  return {
    durationS: manifest.assembly.durationS,
    dropHeightM: manifest.assembly.dropHeightM,
    dropFraction: manifest.assembly.dropFraction,
    stages,
    partStage,
  };
}

const assemblyCache = new Map<string, Assembly>();

/** Build the assembly record for one monument from its manifest (cached). */
export function getAssemblyForMonument(id: string): Assembly {
  const cached = assemblyCache.get(id);
  if (cached !== undefined) {
    return cached;
  }
  const assembly = buildAssembly(id);
  assemblyCache.set(id, assembly);
  return assembly;
}

const ACTIVE_ASSEMBLY = getAssemblyForMonument(ACTIVE_MONUMENT.id);

/** Seconds for the whole build at 1x, as agreed in the V5c brief. */
export const BUILD_DURATION_S = ACTIVE_ASSEMBLY.durationS;

/** Height in metres each part starts above its final position. */
export const DROP_HEIGHT_M = ACTIVE_ASSEMBLY.dropHeightM;

/** Share of a stage window used by the part's drop; the rest is settle/hold. */
export const DROP_FRACTION = ACTIVE_ASSEMBLY.dropFraction;

/** Stages in build order, with contiguous windows over 0..1. */
export const STAGES: readonly Stage[] = ACTIVE_ASSEMBLY.stages;

const STAGE_BY_ID = new Map<StageId, Stage>(
  STAGES.map((stage) => [stage.id, stage]),
);

/** Which stage drops a part in. Every part belongs to exactly one stage. */
export const PART_STAGE: Record<PartId, StageId> = ACTIVE_ASSEMBLY.partStage;

/** Type guard for the `userData.assembly.stage` tag written by the geometry. */
export function isStageId(
  value: unknown,
  assembly: Assembly = ACTIVE_ASSEMBLY,
): value is StageId {
  return (
    typeof value === "string" &&
    assembly.stages.some((stage) => stage.id === value)
  );
}

export function clamp01(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

/** Cubic ease-out: fast departure, soft landing. */
export function easeOutCubic(t: number): number {
  const clamped = clamp01(t);
  return 1 - (1 - clamped) ** 3;
}

/** The stage covering a normalised progress. Progress 1 stays on the finale. */
export function stageAt(
  progress: number,
  assembly: Assembly = ACTIVE_ASSEMBLY,
): Stage {
  const p = clamp01(progress);
  for (const stage of assembly.stages) {
    if (p < stage.start + stage.duration) {
      return stage;
    }
  }
  return assembly.stages[assembly.stages.length - 1];
}

/** Index of the stage covering a normalised progress. */
export function stageIndexAt(
  progress: number,
  assembly: Assembly = ACTIVE_ASSEMBLY,
): number {
  return assembly.stages.indexOf(stageAt(progress, assembly));
}

/** Progress within a stage's own window, 0..1. */
export function stageLocal(progress: number, stage: Stage): number {
  if (stage.duration <= 0) {
    return clamp01(progress) >= stage.start ? 1 : 0;
  }
  return clamp01((clamp01(progress) - stage.start) / stage.duration);
}

/** 0..1 through the part's drop, reaching 1 once it has landed. */
export function dropT(
  progress: number,
  stage: Stage,
  assembly: Pick<Assembly, "dropHeightM" | "dropFraction"> = ACTIVE_ASSEMBLY,
): number {
  return clamp01(stageLocal(progress, stage) / assembly.dropFraction);
}

/**
 * Height in metres above the final position while the part drops in.
 * Starts at `DROP_HEIGHT_M`, eases to zero, then dips a few millimetres and
 * returns — the tiny settle when the piece lands.
 */
export function dropOffset(
  progress: number,
  stage: Stage,
  assembly: Pick<Assembly, "dropHeightM" | "dropFraction"> = ACTIVE_ASSEMBLY,
): number {
  const t = dropT(progress, stage, assembly);
  const fall = assembly.dropHeightM * (1 - easeOutCubic(t));
  const settleStart = 0.7;
  const settle =
    t >= settleStart
      ? 0.05 * Math.sin(((t - settleStart) / (1 - settleStart)) * Math.PI) *
        (1 - t)
      : 0;
  return fall - settle;
}

/** True once the part has finished its drop and sits in place. */
export function partLanded(
  progress: number,
  stage: Stage,
  assembly: Pick<Assembly, "dropHeightM" | "dropFraction"> = ACTIVE_ASSEMBLY,
): boolean {
  // Tolerate the float error at the exact end of the drop window.
  return dropT(progress, stage, assembly) >= 1 - 1e-9;
}

/**
 * How many of `max` ordered instances are revealed at a stage-local progress.
 * Order matters: instances are laid in build order, so raising `count` reveals
 * the eave rows before the ridge rows.
 */
export function revealCount(max: number, local: number): number {
  if (max <= 0) {
    return 0;
  }
  const t = clamp01(local);
  if (t <= 0) {
    return 0;
  }
  return Math.min(max, Math.max(1, Math.round(max * t)));
}

/** Progress for a piece count, used when the scrubber jumps to a step. */
export function progressForStep(step: number, total: number): number {
  if (total <= 0) {
    return 1;
  }
  return clamp01(step / total);
}

/** Piece count for a progress, used for the counter. */
export function stepForProgress(progress: number, total: number): number {
  if (total <= 0) {
    return 0;
  }
  return Math.min(total, Math.max(0, Math.round(clamp01(progress) * total)));
}

export function getStage(
  id: StageId,
  assembly: Assembly = ACTIVE_ASSEMBLY,
): Stage {
  if (assembly === ACTIVE_ASSEMBLY) {
    const stage = STAGE_BY_ID.get(id);
    if (stage !== undefined) {
      return stage;
    }
  }
  const stage = assembly.stages.find((candidate) => candidate.id === id);
  if (stage === undefined) {
    throw new Error(`Unknown assembly stage: ${id}`);
  }
  return stage;
}
