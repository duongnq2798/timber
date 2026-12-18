/**
 * Pure-TypedScript silhouette metrics for the Stage 3.5 gate.
 *
 * Implements the Felzenszwalb–Huttenlocher exact Euclidean distance transform
 * (O(HW) for an H×W mask), binary contour extraction, the 64-strip horizontal
 * width profile, occlusion-weighted global and roof-zone Silhouette IoU,
 * bidirectional normalized Chamfer distance, the tier/overhang profile errors,
 * and the red/green/yellow overlay PNG writer (via `loadSharp()`).
 */
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { loadSharp } from "../detail/pbr-baker.js";

/** Binary silhouette mask: 1 marks pixels inside the silhouette. */
export interface BinaryMask {
  width: number;
  height: number;
  /** Row-major `width * height` bytes, each 0 or 1. */
  data: Uint8Array;
}

/** One contour pixel of a mask, in pixel coordinates. */
export interface ContourPoint {
  x: number;
  y: number;
}

/**
 * Large finite stand-in for infinity: the Felzenszwalb–Huttenlocher envelope
 * arithmetic produces NaN with `Number.POSITIVE_INFINITY`, so features use a
 * finite sentinel instead (any value far above the grid diagonal works).
 */
const INF = 1e20;

/**
 * Felzenszwalb–Huttenlocher 1D squared distance transform.
 *
 * @param f - Input samples; each output is min over q of `(q-i)^2 + f[q]`.
 * @returns The transformed squared distances.
 */
function dt1d(f: Float64Array): Float64Array {
  const n = f.length;
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q += 1) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k -= 1;
      s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k += 1;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q += 1) {
    while (z[k + 1] < q) k += 1;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
  return d;
}

/**
 * Exact Euclidean distance transform: for every pixel, the distance to the
 * nearest pixel whose value equals `feature`.
 *
 * @param mask - Binary mask.
 * @param feature - Pixel value treated as the feature (0 or 1).
 * @returns Row-major `width * height` distances, in pixels.
 */
export function edt2d(mask: BinaryMask, feature: 0 | 1): Float32Array {
  const { width, height, data } = mask;
  const grid = new Float64Array(width * height);
  for (let i = 0; i < data.length; i += 1) {
    grid[i] = data[i] === feature ? 0 : INF;
  }
  // Row pass.
  const rowBuffer = new Float64Array(Math.max(width, height));
  for (let y = 0; y < height; y += 1) {
    const offset = y * width;
    for (let x = 0; x < width; x += 1) rowBuffer[x] = grid[offset + x];
    const transformed = dt1d(rowBuffer.subarray(0, width));
    for (let x = 0; x < width; x += 1) grid[offset + x] = transformed[x];
  }
  // Column pass.
  const columnBuffer = new Float64Array(height);
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < height; y += 1) columnBuffer[y] = grid[y * width + x];
    const transformed = dt1d(columnBuffer.subarray(0, height));
    for (let y = 0; y < height; y += 1) grid[y * width + x] = transformed[y];
  }
  const out = new Float32Array(width * height);
  for (let i = 0; i < grid.length; i += 1) {
    out[i] = Math.sqrt(grid[i]);
  }
  return out;
}

/** Create an all-zero mask of the given size. */
export function makeMask(width: number, height: number): BinaryMask {
  return { width, height, data: new Uint8Array(width * height) };
}

/** Count pixels set to 1. */
export function maskArea(mask: BinaryMask): number {
  let area = 0;
  for (const value of mask.data) area += value;
  return area;
}

/**
 * Extract the 4-connected contour: inside pixels with at least one
 * outside 4-neighbour. Border pixels of the image count as outside.
 *
 * @param mask - Binary silhouette mask.
 * @returns Contour pixels in row-major order.
 */
export function extractContour(mask: BinaryMask): ContourPoint[] {
  const { width, height, data } = mask;
  const contour: ContourPoint[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[y * width + x] !== 1) continue;
      const left = x > 0 ? data[y * width + x - 1] : 0;
      const right = x < width - 1 ? data[y * width + x + 1] : 0;
      const up = y > 0 ? data[(y - 1) * width + x] : 0;
      const down = y < height - 1 ? data[(y + 1) * width + x] : 0;
      if (left === 0 || right === 0 || up === 0 || down === 0) {
        contour.push({ x, y });
      }
    }
  }
  return contour;
}

/** Number of horizontal strips the width profile divides a mask into. */
export const WIDTH_PROFILE_STRIPS = 64;

/**
 * 64-strip horizontal width profile: for each equally tall horizontal strip,
 * the mean run-length of inside pixels per row (0 when the strip is empty).
 *
 * @param mask - Binary silhouette mask.
 * @param strips - Strip count (default 64).
 * @returns One mean width per strip, top strip first.
 */
export function widthProfile(mask: BinaryMask, strips: number = WIDTH_PROFILE_STRIPS): number[] {
  const { width, height, data } = mask;
  const profile: number[] = [];
  const rowsPerStrip = Math.max(1, Math.ceil(height / strips));
  for (let strip = 0; strip < strips; strip += 1) {
    const yStart = strip * rowsPerStrip;
    const yEnd = Math.min(height, yStart + rowsPerStrip);
    let total = 0;
    let rows = 0;
    for (let y = yStart; y < yEnd; y += 1) {
      rows += 1;
      let run = 0;
      for (let x = 0; x < width; x += 1) {
        if (data[y * width + x] === 1) run += 1;
      }
      total += run;
    }
    profile.push(rows === 0 ? 0 : total / rows);
  }
  return profile;
}

/** RMS profile error as a percentage of the reference's widest strip. */
export function tierErrPct(reference: readonly number[], candidate: readonly number[]): number {
  const maxRef = Math.max(...reference, 1);
  let sum = 0;
  for (let i = 0; i < reference.length; i += 1) {
    const diff = (candidate[i] ?? 0) - (reference[i] ?? 0);
    sum += diff * diff;
  }
  return (100 * Math.sqrt(sum / reference.length)) / maxRef;
}

/** Maximum plan-extent (eave overhang) error as a percentage of the reference width. */
export function overhangErrPct(reference: readonly number[], candidate: readonly number[]): number {
  const maxRef = Math.max(...reference, 1);
  const maxCand = Math.max(...candidate, 0);
  return (100 * Math.abs(maxCand - maxRef)) / maxRef;
}

/** Per-pixel occlusion weights (row-major), matching a mask's size. */
export type OcclusionWeights = Float32Array;

/**
 * Occlusion weights for the global IoU: the upper body and roof read reliably
 * from a frontal reference photo, while the base is often occluded by the
 * gallery railing, so its mismatches count less.
 */
export function globalOcclusionWeights(mask: BinaryMask): OcclusionWeights {
  const { width, height } = mask;
  const weights = new Float32Array(width * height);
  const split = Math.floor(height * 0.55);
  for (let y = 0; y < height; y += 1) {
    const weight = y < split ? 1 : 0.6;
    for (let x = 0; x < width; x += 1) weights[y * width + x] = weight;
  }
  return weights;
}

/**
 * Roof-zone weights: 1 inside the top 30% of the image, 0 elsewhere. The
 * roof-zone IoU isolates silhouette errors a global score can average away.
 */
export function roofZoneWeights(mask: BinaryMask): OcclusionWeights {
  const { width, height } = mask;
  const weights = new Float32Array(width * height);
  const split = Math.floor(height * 0.3);
  for (let y = 0; y < split; y += 1) {
    for (let x = 0; x < width; x += 1) weights[y * width + x] = 1;
  }
  return weights;
}

/**
 * Occlusion-weighted Silhouette IoU of two masks.
 *
 * @param reference - Reference silhouette.
 * @param candidate - Candidate (CAD render) silhouette.
 * @param weights - Optional per-pixel weights; unweighted when omitted.
 * @returns Weighted intersection-over-union in [0, 1].
 */
export function silhouetteIou(
  reference: BinaryMask,
  candidate: BinaryMask,
  weights?: OcclusionWeights,
): number {
  let intersection = 0;
  let union = 0;
  for (let i = 0; i < reference.data.length; i += 1) {
    const a = reference.data[i];
    const b = candidate.data[i];
    const weight = weights === undefined ? 1 : weights[i];
    if (weight === 0) continue;
    if (a === 1 && b === 1) intersection += weight;
    if (a === 1 || b === 1) union += weight;
  }
  return union === 0 ? 1 : intersection / union;
}

/**
 * Bidirectional normalized Chamfer distance between the two masks' contours:
 * mean EDT of the candidate contour sampled in the reference contour field,
 * plus the symmetric term, divided by the mask diagonal.
 */
export function chamferBidirectional(
  reference: BinaryMask,
  candidate: BinaryMask,
): number {
  const referenceField = edt2d(reference, 1);
  const candidateField = edt2d(candidate, 1);
  const sample = (field: Float32Array, mask: BinaryMask, contour: ContourPoint[]): number => {
    if (contour.length === 0) return 0;
    let sum = 0;
    for (const point of contour) {
      const index = point.y * mask.width + point.x;
      sum += field[index];
    }
    return sum / contour.length;
  };
  const referenceToCandidate = sample(candidateField, candidate, extractContour(reference));
  const candidateToReference = sample(referenceField, reference, extractContour(candidate));
  const diagonal = Math.hypot(reference.width, reference.height);
  return (referenceToCandidate + candidateToReference) / (2 * diagonal);
}

/** Overlay colours: green = match, red = candidate-only, yellow = reference-only. */
const OVERLAY_COLORS = {
  background: [244, 241, 234],
  match: [46, 74, 43],
  candidateOnly: [178, 44, 44],
  referenceOnly: [204, 164, 32],
} as const;

/**
 * Write the red/green/yellow diff overlay of two silhouettes as a PNG.
 *
 * @param reference - Reference silhouette mask.
 * @param candidate - Candidate silhouette mask.
 * @param outPath - Destination `.png` path; parent directories are created.
 * @returns The written file path.
 */
export async function writeOverlayPng(
  reference: BinaryMask,
  candidate: BinaryMask,
  outPath: string,
): Promise<string> {
  const { width, height } = reference;
  const raw = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const a = reference.data[i];
    const b = candidate.data[i];
    const rgb =
      a === 1 && b === 1
        ? OVERLAY_COLORS.match
        : b === 1
          ? OVERLAY_COLORS.candidateOnly
          : a === 1
            ? OVERLAY_COLORS.referenceOnly
            : OVERLAY_COLORS.background;
    raw[i * 4] = rgb[0];
    raw[i * 4 + 1] = rgb[1];
    raw[i * 4 + 2] = rgb[2];
    raw[i * 4 + 3] = 255;
  }
  await mkdir(path.dirname(outPath), { recursive: true });
  const sharp = loadSharp();
  await sharp(raw, {
    raw: { width, height, channels: 4 },
  }).png().toFile(outPath);
  return outPath;
}
