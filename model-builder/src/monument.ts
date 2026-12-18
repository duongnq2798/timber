/** Shared contract between the pipeline (generate, build, check) and a monument. */

export type Vec3 = [number, number, number];

/** Invariants of one evaluated part, as recorded in the lint report. */
export type PartStats = {
  watertight: boolean;
  nonManifoldEdges: number;
  boundaryEdges: number;
  components: number;
  verts: number;
  tris: number;
  size: Vec3;
  bboxMin: Vec3;
  bboxMax: Vec3;
};

export type DimensionCheck = {
  name: string;
  expected: number;
  actual: number;
  tolerance: number;
  ok: boolean;
};

/**
 * An axis-aligned walkway that must stay free of every part: the stair entry of
 * Chùa Một Cột or the open ground-floor passages of Khuê Văn Các.
 */
export type ClearanceZone = {
  id: string;
  min: Vec3;
  max: Vec3;
};

/** Everything the pipeline needs to generate, build and check one monument. */
export interface MonumentModel {
  id: string;
  /** Part names in build order; each is one GLB. */
  partNames: readonly string[];
  /** Parts shown in the closeup preview. */
  closeupParts: readonly string[];
  /** Parts made of several separate members (lint FLOATING_SHELL allowed). */
  multiShellParts: readonly string[];
  /** Plain wooden scripts for every part plus the combined "assembly". */
  scripts(): Record<string, string>;
  /** Semantic material export scripts for every part. */
  semanticScripts(): Record<string, string>;
  /** Datum heights derived from the building data. */
  expectedDatums(): Record<string, number>;
  /** Walkways derived from the building data that no part may enter. */
  expectedEntryClearance(): ClearanceZone[];
  /** Number of separate shells the part must have. */
  expectedComponents(part: string): number;
  /** Measured part sizes against the building data. */
  dimensionChecks(parts: Record<string, PartStats>): DimensionCheck[];
}

/** Record a measured-vs-expected dimension, rounded to the micrometre. */
export function dimensionCheck(
  name: string,
  expected: number,
  actual: number,
  tolerance = 1e-6,
): DimensionCheck {
  return {
    name,
    expected,
    actual: Math.round(actual * 1e6) / 1e6,
    tolerance,
    ok: Math.abs(expected - actual) <= tolerance,
  };
}
