/**
 * "Dựng chùa": the pure ordering and timing of the assembly.
 *
 * This module holds no React and no three.js so the sequence can be tested in
 * a node environment. `Assembly.tsx` turns these numbers into motion, and
 * `BuildControls` turns them into a scrubber and a piece counter.
 *
 * The whole build takes `BUILD_DURATION_S` at 1x. Every stage owns a window of
 * normalised progress [start, start + duration); the windows are contiguous
 * and cover 0..1, so a given progress maps to exactly one stage.
 */

import type { PartId } from "@/geometry/parts";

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
  | "ridge"
  | "lanterns";

export type Stage = {
  id: StageId;
  /** Normalised progress where the stage opens (0..1). */
  start: number;
  /** Normalised share of the whole build (fractions of 1). */
  duration: number;
  /** Parts whose drop-in this stage drives. Empty for finale-only stages. */
  parts: readonly PartId[];
};

/** Seconds for the whole build at 1x, as agreed in the V5c brief. */
export const BUILD_DURATION_S = 20;

/** Height in metres each part starts above its final position. */
export const DROP_HEIGHT_M = 1.5;

/** Share of a stage window used by the part's drop; the rest is settle/hold. */
export const DROP_FRACTION = 0.4;

const STAGE_SPEC: readonly {
  id: StageId;
  seconds: number;
  parts: readonly PartId[];
}[] = [
  { id: "bank", seconds: 1.4, parts: ["pond"] },
  // The water surface lives inside V5a's `Pond`; V5b owns the floor slab
  // inside `FloorFrame`. Those windows drive their tagged sub-meshes, so no
  // whole part drops in them.
  { id: "water", seconds: 1.0, parts: [] },
  { id: "pillar", seconds: 1.3, parts: ["pillar"] },
  { id: "struts", seconds: 1.2, parts: ["struts"] },
  { id: "floorFrame", seconds: 1.0, parts: ["floorFrame"] },
  { id: "floor", seconds: 0.8, parts: [] },
  // The stairs belong to the platform, so they land right after the floor.
  { id: "steps", seconds: 0.8, parts: ["steps"] },
  { id: "columns", seconds: 1.3, parts: ["columns"] },
  { id: "beams", seconds: 1.0, parts: ["beams"] },
  { id: "walls", seconds: 1.3, parts: ["walls"] },
  { id: "roofFrame", seconds: 1.5, parts: ["roofFrame"] },
  { id: "roofTiles", seconds: 4.0, parts: ["roofTiles"] },
  { id: "dauDao", seconds: 1.0, parts: ["dauDao"] },
  { id: "ridge", seconds: 1.0, parts: ["ridgeOrnament"] },
  { id: "lanterns", seconds: 1.4, parts: [] },
];

/** Stages in build order, with contiguous windows over 0..1. */
export const STAGES: readonly Stage[] = (() => {
  const total = STAGE_SPEC.reduce((sum, spec) => sum + spec.seconds, 0);
  let elapsed = 0;
  return STAGE_SPEC.map((spec) => {
    const stage: Stage = {
      id: spec.id,
      start: elapsed / total,
      duration: spec.seconds / total,
      parts: spec.parts,
    };
    elapsed += spec.seconds;
    return stage;
  });
})();

const STAGE_BY_ID = new Map<StageId, Stage>(
  STAGES.map((stage) => [stage.id, stage]),
);

/** Which stage drops a part in. Every part belongs to exactly one stage. */
export const PART_STAGE: Record<PartId, StageId> = {
  pond: "bank",
  steps: "steps",
  pillar: "pillar",
  struts: "struts",
  floorFrame: "floorFrame",
  columns: "columns",
  beams: "beams",
  walls: "walls",
  roofFrame: "roofFrame",
  roofTiles: "roofTiles",
  dauDao: "dauDao",
  ridgeOrnament: "ridge",
};

const STAGE_IDS = new Set<string>(STAGES.map((stage) => stage.id));

/** Type guard for the `userData.assembly.stage` tag written by the geometry. */
export function isStageId(value: unknown): value is StageId {
  return typeof value === "string" && STAGE_IDS.has(value);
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
export function stageAt(progress: number): Stage {
  const p = clamp01(progress);
  for (const stage of STAGES) {
    if (p < stage.start + stage.duration) {
      return stage;
    }
  }
  return STAGES[STAGES.length - 1];
}

/** Index of the stage covering a normalised progress. */
export function stageIndexAt(progress: number): number {
  return STAGES.indexOf(stageAt(progress));
}

/** Progress within a stage's own window, 0..1. */
export function stageLocal(progress: number, stage: Stage): number {
  if (stage.duration <= 0) {
    return clamp01(progress) >= stage.start ? 1 : 0;
  }
  return clamp01((clamp01(progress) - stage.start) / stage.duration);
}

/** 0..1 through the part's drop, reaching 1 once it has landed. */
export function dropT(progress: number, stage: Stage): number {
  return clamp01(stageLocal(progress, stage) / DROP_FRACTION);
}

/**
 * Height in metres above the final position while the part drops in.
 * Starts at `DROP_HEIGHT_M`, eases to zero, then dips a few millimetres and
 * returns — the tiny settle when the piece lands.
 */
export function dropOffset(progress: number, stage: Stage): number {
  const t = dropT(progress, stage);
  const fall = DROP_HEIGHT_M * (1 - easeOutCubic(t));
  const settleStart = 0.7;
  const settle =
    t >= settleStart
      ? 0.05 * Math.sin(((t - settleStart) / (1 - settleStart)) * Math.PI) *
        (1 - t)
      : 0;
  return fall - settle;
}

/** True once the part has finished its drop and sits in place. */
export function partLanded(progress: number, stage: Stage): boolean {
  // Tolerate the float error at the exact end of the drop window.
  return dropT(progress, stage) >= 1 - 1e-9;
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

export function getStage(id: StageId): Stage {
  const stage = STAGE_BY_ID.get(id);
  if (stage === undefined) {
    throw new Error(`Unknown assembly stage: ${id}`);
  }
  return stage;
}

/**
 * Autoplay the build on the first visit of a session, but never against the
 * visitor's reduced-motion preference.
 */
export function shouldAutoplay(seen: boolean, reducedMotion: boolean): boolean {
  return !seen && !reducedMotion;
}
