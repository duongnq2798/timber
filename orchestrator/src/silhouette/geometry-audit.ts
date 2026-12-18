/**
 * 3D semantic geometry audit for the Stage 3.5 gate.
 *
 * Inspects exported `model-builder/out/<slug>/parts/*.glb` world-space vertices
 * directly (no rendering) and computes the four qǐqiào/jǔzhé/TCRSym checks:
 *
 *   - Eave corner lift (qǐqiào 起翘): Δz_eave / W_eave on roof parts; flags flat
 *     `loft()` eaves when a curved roof is expected.
 *   - Slope concavity (jǔzhé 举折 sag): flags `ROOF_SAG = 0` straight pyramids.
 *   - Bilateral symmetry RMSE (TCRSym-Net style audit) across X=0 and Z=0
 *     (glTF Y-up), threshold 0.002 m for symmetric monuments.
 *   - Part proportion ratios (tierRatio, overhangRatio, pillarSlenderness)
 *     checked against bounds derived from `data/<monument>.json`.
 */

/** Vertex cloud of one exported part (flat `xyz` triples). */
export interface PartGeometry {
  partId: string;
  positions: Float32Array;
}

/** Result of one eave-corner-lift audit. */
export interface EaveCornerLiftAudit {
  eaveLiftRatio: number;
  ok: boolean;
  detail: string;
}

/** Result of one slope-concavity audit. */
export interface SlopeConcavityAudit {
  concavityRatio: number;
  ok: boolean;
  detail: string;
}

/** Result of one bilateral symmetry audit. */
export interface SymmetryAudit {
  axis: "x" | "z";
  rmseM: number;
  ok: boolean;
  detail: string;
}

/** One expected proportion ratio with its bound from the monument data. */
export interface ProportionExpectation {
  name: "tierRatio" | "overhangRatio" | "pillarSlenderness";
  expected: number;
  tolerancePct: number;
  /** Host extent the overhang ratio is measured against (e.g. pavilion side). */
  referenceExtent?: number;
  /** Whole-monument height the tier ratio divides by. */
  overallHeight?: number;
}

/** Result of one proportion check. */
export interface ProportionAudit {
  name: ProportionExpectation["name"];
  measured: number;
  expected: number;
  errPct: number;
  ok: boolean;
}

export interface BoundingBox {
  min: [number, number, number];
  max: [number, number, number];
}

/** Default minimum qǐqiào ratio (corner lift over eave width). */
export const DEFAULT_EAVE_LIFT_MIN_RATIO = 0.02;

/** Default minimum jǔzhé sag ratio (chord sag over ridge-eave height). */
export const DEFAULT_ROOF_CONCAVITY_MIN_RATIO = 0.03;

/** Default bilateral symmetry RMSE threshold in metres. */
export const DEFAULT_SYMMETRY_RMSE_MAX_M = 0.002;

/** Columns the front-profile concavity audit buckets x into. */
const PROFILE_COLUMNS = 128;

/** Cell size (m) of the spatial hash used by the symmetry audit. */
const SYMMETRY_CELL_M = 0.05;

/** Compute the axis-aligned bounding box of a vertex cloud. */
export function computeBoundingBox(positions: Float32Array): BoundingBox {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      const value = positions[i + axis] ?? 0;
      if (value < min[axis]) min[axis] = value;
      if (value > max[axis]) max[axis] = value;
    }
  }
  return { min, max };
}

/**
 * Audit the eave corner lift (qǐqiào) of one roof part.
 *
 * @param positions - Roof part vertices (flat xyz, world space).
 * @param minRatio - Minimum accepted Δz_eave / W_eave ratio.
 * @returns The measured ratio and whether a curved-eave roof is satisfied.
 */
export function auditEaveCornerLift(
  positions: Float32Array,
  minRatio: number = DEFAULT_EAVE_LIFT_MIN_RATIO,
): EaveCornerLiftAudit {
  const box = computeBoundingBox(positions);
  const ySpan = box.max[1] - box.min[1];
  if (ySpan <= 1e-9) {
    return { eaveLiftRatio: 0, ok: true, detail: "degenerate roof height; eave audit skipped" };
  }
  const cx = (box.min[0] + box.max[0]) / 2;
  const cz = (box.min[2] + box.max[2]) / 2;
  const halfX = (box.max[0] - box.min[0]) / 2;
  const halfZ = (box.max[2] - box.min[2]) / 2;
  if (halfX <= 1e-9 || halfZ <= 1e-9) {
    return { eaveLiftRatio: 0, ok: true, detail: "degenerate roof plan; eave audit skipped" };
  }
  // Follow the outer plan boundary (the eave line) along each of the four
  // sides: bin the perpendicular coordinate and keep the outermost vertex of
  // each bin. That traces the actual upturned eave edge, so a strong qǐqiào
  // lift no longer falls outside a fixed-height band, and inner roof vertices
  // can never win a bin.
  const bins = 64;
  const sides = [
    { perpMin: box.min[0], perpMax: box.max[0], perpCentre: cx, halfPerp: halfX, axis: "z" as const, outward: 1 },
    { perpMin: box.min[0], perpMax: box.max[0], perpCentre: cx, halfPerp: halfX, axis: "z" as const, outward: -1 },
    { perpMin: box.min[2], perpMax: box.max[2], perpCentre: cz, halfPerp: halfZ, axis: "x" as const, outward: 1 },
    { perpMin: box.min[2], perpMax: box.max[2], perpCentre: cz, halfPerp: halfZ, axis: "x" as const, outward: -1 },
  ];
  let cornerSum = 0;
  let cornerCount = 0;
  let midSum = 0;
  let midCount = 0;
  for (const side of sides) {
    const span = side.perpMax - side.perpMin;
    if (span <= 1e-9) continue;
    const best = new Float64Array(bins).fill(side.outward > 0 ? -Infinity : Infinity);
    const bestY = new Float64Array(bins);
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i] ?? 0;
      const y = positions[i + 1] ?? 0;
      const z = positions[i + 2] ?? 0;
      const perp = side.axis === "z" ? x : z;
      const along = side.axis === "z" ? z : x;
      const bin = Math.min(bins - 1, Math.floor(((perp - side.perpMin) / span) * bins));
      const current = best[bin] ?? (side.outward > 0 ? -Infinity : Infinity);
      const better = side.outward > 0 ? along > current : along < current;
      if (better) {
        best[bin] = along;
        bestY[bin] = y;
      }
    }
    for (let bin = 0; bin < bins; bin += 1) {
      const value = best[bin] ?? (side.outward > 0 ? -Infinity : Infinity);
      if (!Number.isFinite(value)) continue;
      const perp = side.perpMin + ((bin + 0.5) / bins) * span;
      const offset = Math.abs(perp - side.perpCentre);
      if (offset >= 0.8 * side.halfPerp) {
        cornerSum += bestY[bin] ?? 0;
        cornerCount += 1;
      } else if (offset <= 0.25 * side.halfPerp) {
        midSum += bestY[bin] ?? 0;
        midCount += 1;
      }
    }
  }
  const eaveWidth = 2 * Math.max(halfX, halfZ);
  if (cornerCount === 0 || midCount === 0 || eaveWidth <= 1e-9) {
    return {
      eaveLiftRatio: 0,
      ok: true,
      detail: "no eave corner/mid band vertices found; eave audit skipped",
    };
  }
  const lift = cornerSum / cornerCount - midSum / midCount;
  const ratio = lift / eaveWidth;
  return {
    eaveLiftRatio: ratio,
    ok: ratio >= minRatio,
    detail:
      `qǐqiào Δz/W = ${ratio.toFixed(4)} (corner lift ${lift.toFixed(3)} m over ` +
      `eave width ${eaveWidth.toFixed(2)} m; minimum ${minRatio})`,
  };
}

/** Half-width of the central meridian band (fraction of plan depth). */
const MERIDIAN_BAND_FRACTION = 0.2;

/**
 * Upper profile envelope along the roof's central meridian: max y per x
 * column, sampled only from vertices near z = 0. The band excludes the
 * upturned corners, so qǐqiào corner lift cannot masquerade as jǔzhé sag and
 * a straight pyramid reads as exactly flat.
 */
function frontEnvelope(positions: Float32Array): { centers: number[]; heights: number[] } {
  const box = computeBoundingBox(positions);
  const span = box.max[0] - box.min[0];
  const halfDepth = Math.max(Math.abs(box.max[2]), Math.abs(box.min[2]));
  const band = MERIDIAN_BAND_FRACTION * halfDepth;
  const centers: number[] = [];
  const heights: number[] = [];
  if (span <= 1e-9) return { centers, heights };
  const columnWidth = span / PROFILE_COLUMNS;
  const maxima = new Float64Array(PROFILE_COLUMNS).fill(-Infinity);
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i] ?? 0;
    const y = positions[i + 1] ?? 0;
    const z = positions[i + 2] ?? 0;
    if (Math.abs(z) > band) continue;
    const column = Math.min(PROFILE_COLUMNS - 1, Math.floor((x - box.min[0]) / columnWidth));
    if (y > (maxima[column] ?? -Infinity)) maxima[column] = y;
  }
  for (let column = 0; column < PROFILE_COLUMNS; column += 1) {
    const value = maxima[column];
    if (value !== -Infinity) {
      centers.push(box.min[0] + (column + 0.5) * columnWidth);
      heights.push(value);
    }
  }
  return { centers, heights };
}

/** Maximum sag of the profile below the chord, as a fraction of the chord drop. */
function segmentSagRatio(
  centers: readonly number[],
  heights: readonly number[],
  start: number,
  end: number,
): number {
  const x0 = centers[start] ?? 0;
  const y0 = heights[start] ?? 0;
  const x1 = centers[end] ?? 0;
  const y1 = heights[end] ?? 0;
  const drop = y0 - y1;
  if (drop <= 1e-9 || Math.abs(end - start) < 3) return 0;
  const span = x1 - x0;
  if (Math.abs(span) <= 1e-9) return 0;
  let maxSag = 0;
  const step = start < end ? 1 : -1;
  for (let i = start + step; i !== end; i += step) {
    const t = ((centers[i] ?? 0) - x0) / span;
    if (t < 0.15 || t > 0.85) continue;
    const chord = y0 + (y1 - y0) * t;
    maxSag = Math.max(maxSag, chord - (heights[i] ?? 0));
  }
  return maxSag / drop;
}

/**
 * Split the profile into contiguous runs so an open roof centre (e.g. the
 * clerestory neck hole of a ring roof) does not join the left and right slopes
 * into one bogus chord.
 */
function profileRuns(centers: readonly number[]): { start: number; end: number }[] {
  if (centers.length === 0) return [];
  const span = (centers[centers.length - 1] ?? 0) - (centers[0] ?? 0);
  const gaps: number[] = [];
  for (let i = 1; i < centers.length; i += 1) {
    gaps.push((centers[i] ?? 0) - (centers[i - 1] ?? 0));
  }
  const sorted = [...gaps].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const gapThreshold = Math.max(4 * median, 0.2 * Math.abs(span));
  const runs: { start: number; end: number }[] = [];
  let start = 0;
  for (let i = 1; i < centers.length; i += 1) {
    if ((centers[i] ?? 0) - (centers[i - 1] ?? 0) > gapThreshold) {
      runs.push({ start, end: i - 1 });
      start = i;
    }
  }
  runs.push({ start, end: centers.length - 1 });
  return runs;
}

/**
 * Audit the slope concavity (jǔzhé sag) of one roof part's front profile.
 *
 * @param positions - Roof part vertices (flat xyz, world space).
 * @param minRatio - Minimum accepted sag ratio; a straight pyramid measures 0.
 * @returns The measured sag ratio and whether a concave roof is satisfied.
 */
export function auditSlopeConcavity(
  positions: Float32Array,
  minRatio: number = DEFAULT_ROOF_CONCAVITY_MIN_RATIO,
): SlopeConcavityAudit {
  const { centers, heights } = frontEnvelope(positions);
  if (centers.length < 5) {
    return { concavityRatio: 0, ok: true, detail: "profile too sparse; sag audit skipped" };
  }
  let left = 0;
  let right = 0;
  for (const run of profileRuns(centers)) {
    if (run.end - run.start < 3) continue;
    let peak = run.start;
    for (let i = run.start + 1; i <= run.end; i += 1) {
      if ((heights[i] ?? 0) > (heights[peak] ?? 0)) peak = i;
    }
    const runSpan = Math.abs((centers[run.end] ?? 0) - (centers[run.start] ?? 0));
    // Ignore a tiny bump beside the ridge: a slope segment must cover at
    // least 30% of its run to read as a real roof slope.
    if (Math.abs((centers[peak] ?? 0) - (centers[run.start] ?? 0)) >= 0.3 * runSpan) {
      left = Math.max(left, segmentSagRatio(centers, heights, peak, run.start));
    }
    if (Math.abs((centers[run.end] ?? 0) - (centers[peak] ?? 0)) >= 0.3 * runSpan) {
      right = Math.max(right, segmentSagRatio(centers, heights, peak, run.end));
    }
  }
  const ratio = Math.max(left, right);
  return {
    concavityRatio: ratio,
    ok: ratio >= minRatio,
    detail:
      `jǔzhé sag ratio = ${ratio.toFixed(4)} (left ${left.toFixed(3)}, right ${right.toFixed(3)}; ` +
      `minimum ${minRatio}); straight pyramids measure 0`,
  };
}

/** Spatial hash of vertices for nearest-point queries. */
class VertexGrid {
  private readonly cells = new Map<string, number[]>();

  constructor(
    private readonly positions: Float32Array,
    private readonly cellSize: number,
  ) {
    for (let i = 0; i < positions.length / 3; i += 1) {
      const key = this.cellKey(
        positions[i * 3] ?? 0,
        positions[i * 3 + 1] ?? 0,
        positions[i * 3 + 2] ?? 0,
      );
      const list = this.cells.get(key);
      if (list === undefined) this.cells.set(key, [i]);
      else list.push(i);
    }
  }

  private cellKey(x: number, y: number, z: number): string {
    return `${Math.floor(x / this.cellSize)},${Math.floor(y / this.cellSize)},${Math.floor(z / this.cellSize)}`;
  }

  /**
   * Distance from the query point to the nearest vertex. Vertices beyond the
   * 5^3-cell search window are reported as 4× the cell size: far above every
   * symmetry threshold while keeping the RMSE finite.
   */
  nearestDistance(x: number, y: number, z: number): number {
    let best = Infinity;
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    // A point at a cell boundary can have its nearest vertex two cells away,
    // so the search covers the 5^3 neighbourhood.
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dz = -2; dz <= 2; dz += 1) {
          const list = this.cells.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (list === undefined) continue;
          for (const index of list) {
            const vx = this.positions[index * 3] ?? 0;
            const vy = this.positions[index * 3 + 1] ?? 0;
            const vz = this.positions[index * 3 + 2] ?? 0;
            best = Math.min(best, Math.hypot(x - vx, y - vy, z - vz));
          }
        }
      }
    }
    return best === Infinity ? this.cellSize * 4 : best;
  }
}

/** Squared distance from point (px,py,pz) to triangle (a,b,c) (Ericson). */
function pointTriangleDistanceSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): number {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return apx * apx + apy * apy + apz * apz;
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return bpx * bpx + bpy * bpy + bpz * bpz;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    const qx = apx - v * abx, qy = apy - v * aby, qz = apz - v * abz;
    return qx * qx + qy * qy + qz * qz;
  }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return cpx * cpx + cpy * cpy + cpz * cpz;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    const qx = apx - w * acx, qy = apy - w * acy, qz = apz - w * acz;
    return qx * qx + qy * qy + qz * qz;
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const qx = bpx - w * (cx - bx), qy = bpy - w * (cy - by), qz = bpz - w * (cz - bz);
    return qx * qx + qy * qy + qz * qz;
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  const qx = apx - (v * abx + w * acx);
  const qy = apy - (v * aby + w * acy);
  const qz = apz - (v * abz + w * acz);
  return qx * qx + qy * qy + qz * qz;
}

/**
 * Spatial hash of triangles for vertex-to-surface distance. Measuring against
 * the surface (not the nearest vertex) keeps a symmetric mesh symmetric even
 * when mirrored faces are tessellated differently.
 */
class TriangleGrid {
  private readonly cells = new Map<string, number[]>();

  constructor(
    private readonly positions: Float32Array,
    private readonly triangles: Uint32Array,
    private readonly cellSize: number,
  ) {
    for (let t = 0; t < triangles.length; t += 3) {
      const i0 = triangles[t] ?? 0;
      const i1 = triangles[t + 1] ?? 0;
      const i2 = triangles[t + 2] ?? 0;
      const xs = [positions[i0 * 3] ?? 0, positions[i1 * 3] ?? 0, positions[i2 * 3] ?? 0];
      const ys = [positions[i0 * 3 + 1] ?? 0, positions[i1 * 3 + 1] ?? 0, positions[i2 * 3 + 1] ?? 0];
      const zs = [positions[i0 * 3 + 2] ?? 0, positions[i1 * 3 + 2] ?? 0, positions[i2 * 3 + 2] ?? 0];
      const x0 = Math.floor(Math.min(...xs) / cellSize);
      const x1 = Math.floor(Math.max(...xs) / cellSize);
      const y0 = Math.floor(Math.min(...ys) / cellSize);
      const y1 = Math.floor(Math.max(...ys) / cellSize);
      const z0 = Math.floor(Math.min(...zs) / cellSize);
      const z1 = Math.floor(Math.max(...zs) / cellSize);
      for (let cx = x0; cx <= x1; cx += 1) {
        for (let cy = y0; cy <= y1; cy += 1) {
          for (let cz = z0; cz <= z1; cz += 1) {
            const key = `${cx},${cy},${cz}`;
            const list = this.cells.get(key);
            if (list === undefined) this.cells.set(key, [t]);
            else list.push(t);
          }
        }
      }
    }
  }

  /** Distance to the nearest triangle surface within the search window. */
  nearestDistance(x: number, y: number, z: number): number {
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    let best = Infinity;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          const list = this.cells.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (list === undefined) continue;
          for (const t of list) {
            const i0 = this.triangles[t] ?? 0;
            const i1 = this.triangles[t + 1] ?? 0;
            const i2 = this.triangles[t + 2] ?? 0;
            const d2 = pointTriangleDistanceSq(
              x, y, z,
              this.positions[i0 * 3] ?? 0,
              this.positions[i0 * 3 + 1] ?? 0,
              this.positions[i0 * 3 + 2] ?? 0,
              this.positions[i1 * 3] ?? 0,
              this.positions[i1 * 3 + 1] ?? 0,
              this.positions[i1 * 3 + 2] ?? 0,
              this.positions[i2 * 3] ?? 0,
              this.positions[i2 * 3 + 1] ?? 0,
              this.positions[i2 * 3 + 2] ?? 0,
            );
            if (d2 < best) {
              best = d2;
              if (best <= 1e-12) return 0;
            }
          }
        }
      }
    }
    // Nothing within the one-cell (0.5 m) window: report a distance well above
    // every symmetry threshold.
    return best === Infinity ? this.cellSize * 2 : Math.sqrt(best);
  }
}

/**
 * Audit bilateral symmetry across one mirror plane (X=0 or Z=0, glTF Y-up) by
 * measuring, for every vertex, the distance from its mirror image to the
 * nearest point on the part's surface (TCRSym-Net style RMSE). When the
 * triangle list is supplied the distance is vertex-to-surface, so symmetric
 * faces with different tessellation are not misread as asymmetric; without it
 * the audit falls back to nearest-vertex distance.
 *
 * @param positions - Part vertices (flat xyz, world space).
 * @param axis - Mirror axis: `x` mirrors across X=0, `z` across Z=0.
 * @param thresholdM - Maximum accepted RMSE in metres.
 * @param triangles - Triangle indices into `positions` (three per triangle).
 * @returns The RMSE in metres and whether the part is symmetric enough.
 */
export function auditBilateralSymmetry(
  positions: Float32Array,
  axis: "x" | "z",
  thresholdM: number = DEFAULT_SYMMETRY_RMSE_MAX_M,
  triangles?: Uint32Array,
): SymmetryAudit {
  const vertexCount = positions.length / 3;
  if (vertexCount === 0) {
    return { axis, rmseM: 0, ok: true, detail: "no vertices; symmetry audit skipped" };
  }
  const useSurface = triangles !== undefined && triangles.length >= 3;
  const surfaceGrid = useSurface ? new TriangleGrid(positions, triangles, 0.5) : null;
  const vertexGrid = useSurface ? null : new VertexGrid(positions, SYMMETRY_CELL_M);
  let sumSquares = 0;
  for (let i = 0; i < vertexCount; i += 1) {
    const x = positions[i * 3] ?? 0;
    const y = positions[i * 3 + 1] ?? 0;
    const z = positions[i * 3 + 2] ?? 0;
    const mirrored = axis === "x" ? [-x, y, z] : [x, y, -z];
    const distance =
      surfaceGrid !== null
        ? surfaceGrid.nearestDistance(mirrored[0] ?? 0, mirrored[1] ?? 0, mirrored[2] ?? 0)
        : (vertexGrid?.nearestDistance(mirrored[0] ?? 0, mirrored[1] ?? 0, mirrored[2] ?? 0) ?? 0);
    sumSquares += distance * distance;
  }
  const rmse = Math.sqrt(sumSquares / vertexCount);
  return {
    axis,
    rmseM: rmse,
    ok: rmse <= thresholdM,
    detail:
      `symmetry RMSE across ${axis.toUpperCase()}=0 is ${rmse.toFixed(4)} m ` +
      `(threshold ${thresholdM} m)`,
  };
}

/**
 * Span across the roof's mid-edges, ignoring the flared corner reach (corner
 * flare, hip band nose and đầu đao finials). The eave parameter in the data
 * describes the nominal eave side at the middle of each edge, so comparing it
 * against the bounding box would count the curved corner flare as overhang.
 */
function midEdgeSpan(positions: Float32Array): number {
  const box = computeBoundingBox(positions);
  const xExtent = box.max[0] - box.min[0];
  const zExtent = box.max[2] - box.min[2];
  const cx = (box.min[0] + box.max[0]) / 2;
  const cz = (box.min[2] + box.max[2]) / 2;
  const halfX = xExtent / 2;
  const halfZ = zExtent / 2;
  if (halfX <= 1e-9 || halfZ <= 1e-9) return Math.max(xExtent, zExtent);
  let maxX = 0;
  let maxZ = 0;
  for (let i = 0; i < positions.length; i += 3) {
    const dx = Math.abs((positions[i] ?? 0) - cx);
    const dz = Math.abs((positions[i + 2] ?? 0) - cz);
    if (dz <= 0.15 * halfZ) maxX = Math.max(maxX, dx);
    if (dx <= 0.15 * halfX) maxZ = Math.max(maxZ, dz);
  }
  const span = Math.max(2 * maxX, 2 * maxZ);
  return span > 1e-9 ? span : Math.max(xExtent, zExtent);
}

/**
 * Audit the measurable proportion ratios of one part against bounds derived
 * from `data/<monument>.json`.
 *
 * @param positions - Part vertices (flat xyz, world space).
 * @param expectations - Expected ratios with tolerances (caller filters per part).
 * @returns One audit per expectation whose inputs are available.
 */
export function auditPartProportions(
  positions: Float32Array,
  expectations: readonly ProportionExpectation[],
): ProportionAudit[] {
  const box = computeBoundingBox(positions);
  const height = box.max[1] - box.min[1];
  const xExtent = box.max[0] - box.min[0];
  const zExtent = box.max[2] - box.min[2];
  const results: ProportionAudit[] = [];
  for (const expectation of expectations) {
    let measured: number | undefined;
    if (expectation.name === "pillarSlenderness") {
      const width = Math.max(xExtent, zExtent);
      if (width > 1e-9) measured = height / width;
    } else if (expectation.name === "tierRatio") {
      const overall = expectation.overallHeight;
      if (overall !== undefined && overall > 1e-9) measured = height / overall;
    } else if (expectation.name === "overhangRatio") {
      const reference = expectation.referenceExtent;
      if (reference !== undefined && reference > 1e-9) {
        measured = (midEdgeSpan(positions) - reference) / reference;
      }
    }
    if (measured === undefined || !Number.isFinite(measured)) continue;
    const errPct = (100 * Math.abs(measured - expectation.expected)) / expectation.expected;
    results.push({
      name: expectation.name,
      measured,
      expected: expectation.expected,
      errPct,
      ok: errPct <= expectation.tolerancePct,
    });
  }
  return results;
}
