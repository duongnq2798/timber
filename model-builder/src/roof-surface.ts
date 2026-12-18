import type { Vec3 } from "./monument";

/**
 * Reusable Vietnamese double-curved roof surface kernel (EXP-1).
 *
 * Every slope is parameterised over (u, v) in [-1, 1] x [0, 1]: u runs along
 * the eave (0 at the middle of the slope, ±1 at the hip corners) and v climbs
 * from the eave (0) to the roof top (1). Three East Asian roof curves combine:
 *
 * - jǔzhé (举折): an asymmetric rational quadratic Bézier profile (rho(v),
 *   zeta(v)) with sag below the straight slope chord and exact endpoint datums
 *   rho(0) = zeta(0) = 0, rho(1) = zeta(1) = 1.
 * - qǐqiào (起翘): the vertical eave upturn, smooth in u from the middle of
 *   the eave to the corners (zero curvature singularity at u = 0).
 * - chōngchū (冲出): the horizontal corner flare, decaying faster up the slope
 *   than the lift so the corner sweeps out at the eave and settles at the top.
 *
 * The four slopes are coupled so adjacent slopes meet along an exact hip seam
 * S_{+Y}(+1, v) === S_{+X}(+1, v) === H_{+,+}(v).
 */

export type SlopeId = "+Y" | "-Y" | "+X" | "-X";
export const SLOPE_IDS: readonly SlopeId[] = ["+Y", "-Y", "+X", "-X"];
export const ROOF_CORNERS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

/** Shared jǔzhé rational quadratic profile constants. */
export const JUZHE_ALPHA = 0.45;
export const JUZHE_WEIGHT = 1.15;
export const JUZHE_SIGMA_LOWER = 0.2;
export const JUZHE_SIGMA_UPPER = 0.18;

/** Wing-corner curvature constants: qǐqiào lift and chōngchū flare. */
export type WingParams = {
  /** Vertical eave upturn at the corner (metres). */
  hLift: number;
  /** Horizontal corner flare (metres). */
  deltaFlare: number;
  /** Quartic weight of the eave lift curve in u. */
  betaZ: number;
  /** Decay exponent of the lift up the slope (v). */
  qZ: number;
  /** Sextic weight of the corner flare curve in u. */
  betaR: number;
  /** Decay exponent of the flare up the slope (v). */
  qR: number;
};

export const LOWER_WING: WingParams = {
  hLift: 0.25,
  deltaFlare: 0.17,
  betaZ: 0.7,
  qZ: 2.4,
  betaR: 0.55,
  qR: 3,
};

export const UPPER_WING: WingParams = {
  hLift: 0.19,
  deltaFlare: 0.13,
  betaZ: 0.7,
  qZ: 2.4,
  betaR: 0.55,
  qR: 3,
};

/** Full parametric description of one roof tier. */
export type RoofSurfaceParams = {
  eaveHalfX: number;
  eaveHalfY: number;
  topHalfX: number;
  topHalfY: number;
  eaveZ: number;
  topZ: number;
  /** Jǔzhé sag sigma: P1 = (alpha, alpha - sigma). */
  sigma: number;
  wing: WingParams;
};

export type JuzhePoint = { rho: number; zeta: number };

/**
 * Rational quadratic Bézier jǔzhé profile at v in [0, 1].
 *
 * Endpoints are exact: (rho, zeta) = (0, 0) at v = 0 and (1, 1) at v = 1.
 */
export function juzheProfile(v: number, sigma: number): JuzhePoint {
  const a = 1 - v;
  const b = v;
  const w = JUZHE_WEIGHT;
  const denom = a * a + 2 * w * a * b + b * b;
  const control = 2 * w * a * b;
  return {
    rho: (control * JUZHE_ALPHA + b * b) / denom,
    zeta: (control * (JUZHE_ALPHA - sigma) + b * b) / denom,
  };
}

/** qǐqiào vertical eave upturn at u in [-1, 1] (metres). */
export function eaveLift(u: number, wing: WingParams): number {
  const u2 = u * u;
  return wing.hLift * ((1 - wing.betaZ) * u2 + wing.betaZ * u2 * u2);
}

/** chōngchū horizontal corner flare at u in [-1, 1] (metres). */
export function cornerFlare(u: number, wing: WingParams): number {
  const u2 = u * u;
  const u4 = u2 * u2;
  return wing.deltaFlare * ((1 - wing.betaR) * u4 + wing.betaR * u4 * u2);
}

/** Point on one slope at (u, v). */
export function slopePoint(
  surface: RoofSurfaceParams,
  slope: SlopeId,
  u: number,
  v: number,
): Vec3 {
  const { rho, zeta } = juzheProfile(v, surface.sigma);
  const rx = surface.eaveHalfX + (surface.topHalfX - surface.eaveHalfX) * rho;
  const ry = surface.eaveHalfY + (surface.topHalfY - surface.eaveHalfY) * rho;
  const decayZ = (1 - v) ** surface.wing.qZ;
  const decayR = (1 - v) ** surface.wing.qR;
  const flare = cornerFlare(u, surface.wing) * decayR;
  const lift = eaveLift(u, surface.wing) * decayZ;
  const z = surface.eaveZ + (surface.topZ - surface.eaveZ) * zeta + lift;
  const spanX = rx + flare;
  const spanY = ry + flare;
  if (slope === "+Y") return [u * spanX, spanY, z];
  if (slope === "-Y") return [u * spanX, -spanY, z];
  if (slope === "+X") return [spanX, u * spanY, z];
  return [-spanX, u * spanY, z];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalize(vector: Vec3): Vec3 {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  if (length === 0) return [0, 0, 1];
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function difference(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

/** Unit outward (upward-facing) surface normal of one slope at (u, v). */
export function slopeNormal(
  surface: RoofSurfaceParams,
  slope: SlopeId,
  u: number,
  v: number,
): Vec3 {
  const eps = 1e-4;
  const du = difference(
    slopePoint(surface, slope, Math.min(1, u + eps), v),
    slopePoint(surface, slope, Math.max(-1, u - eps), v),
  );
  const dv = difference(
    slopePoint(surface, slope, u, Math.min(1, v + eps)),
    slopePoint(surface, slope, u, Math.max(0, v - eps)),
  );
  const normal = normalize(cross(du, dv));
  return normal[2] < 0 ? [-normal[0], -normal[1], -normal[2]] : normal;
}

/**
 * Grid rows (v) by columns (u) of one slope, optionally shifted along the
 * outward normal (e.g. by half a sheet thickness to seat the shell).
 */
export function slopeGrid(
  surface: RoofSurfaceParams,
  slope: SlopeId,
  nu: number,
  nv: number,
  offset = 0,
  uTrim = 0,
): Vec3[][] {
  const edge = 1 - uTrim;
  const rows: Vec3[][] = [];
  for (let j = 0; j <= nv; j += 1) {
    const v = j / nv;
    const row: Vec3[] = [];
    for (let i = 0; i <= nu; i += 1) {
      const u = -edge + (2 * edge * i) / nu;
      const point = slopePoint(surface, slope, u, v);
      if (offset === 0) {
        row.push(point);
      } else {
        const n = slopeNormal(surface, slope, u, v);
        row.push([
          point[0] + n[0] * offset,
          point[1] + n[1] * offset,
          point[2] + n[2] * offset,
        ]);
      }
    }
    rows.push(row);
  }
  return rows;
}

/** Hip seam point H_{sx,sy}(v), identical on both slopes meeting at the corner. */
export function hipPoint(
  surface: RoofSurfaceParams,
  sx: number,
  sy: number,
  v: number,
): Vec3 {
  return slopePoint(surface, sy >= 0 ? "+Y" : "-Y", sx, v);
}

/** Sampled hip curve from the eave corner (v = 0) to the roof top (v = 1). */
export function hipCurve(
  surface: RoofSurfaceParams,
  sx: number,
  sy: number,
  count: number,
): Vec3[] {
  return Array.from({ length: count }, (_, index) =>
    hipPoint(surface, sx, sy, index / Math.max(1, count - 1)),
  );
}

/** Unit tangent of the hip at the eave exit H(0), pointing out of the roof. */
export function hipExitTangent(surface: RoofSurfaceParams, sx: number, sy: number): Vec3 {
  const eps = 1e-4;
  const exit = hipPoint(surface, sx, sy, 0);
  const inward = hipPoint(surface, sx, sy, eps);
  return normalize(difference(exit, inward));
}

export type EaveSample = {
  u: number;
  /** Point on the curved eave c0(u) = S(u, 0). */
  point: Vec3;
  /** Unit tangent along the eave curve (increasing u). */
  tangent: Vec3;
  /** Unit outward surface normal at the eave. */
  normal: Vec3;
  /** Unit downslope vector continuing the roof pitch past the eave. */
  downslope: Vec3;
};

/** Darboux frame of the eave curve at u: tangent, normal and downslope. */
export function eaveFrame(
  surface: RoofSurfaceParams,
  slope: SlopeId,
  u: number,
): EaveSample {
  const eps = 1e-4;
  const point = slopePoint(surface, slope, u, 0);
  const ahead = slopePoint(surface, slope, Math.min(1, u + eps), 0);
  const behind = slopePoint(surface, slope, Math.max(-1, u - eps), 0);
  const up = slopePoint(surface, slope, u, eps);
  return {
    u,
    point,
    tangent: normalize(difference(ahead, behind)),
    normal: slopeNormal(surface, slope, u, 0),
    downslope: normalize(difference(point, up)),
  };
}

/**
 * Uniform arc-length samples along one curved eave, trimmed by `margin`
 * metres at each corner. Returns the Darboux frame of each drip-tile seat.
 */
export function eaveArcSamples(
  surface: RoofSurfaceParams,
  slope: SlopeId,
  spacing: number,
  margin = 0,
): EaveSample[] {
  const dense = 400;
  const lengths: number[] = [0];
  const us: number[] = [-1];
  for (let i = 1; i <= dense; i += 1) {
    const u = -1 + (2 * i) / dense;
    const prev = slopePoint(surface, slope, us[i - 1] ?? -1, 0);
    const next = slopePoint(surface, slope, u, 0);
    lengths.push((lengths[i - 1] ?? 0) + Math.hypot(...difference(next, prev)));
    us.push(u);
  }
  const total = lengths[dense] ?? 0;
  const usable = Math.max(0, total - 2 * margin);
  const intervals = Math.max(1, Math.floor(usable / spacing));
  const step = intervals > 0 ? usable / intervals : 0;
  const uAtLength = (target: number): number => {
    for (let i = 1; i <= dense; i += 1) {
      const end = lengths[i] ?? 0;
      if (end >= target) {
        const start = lengths[i - 1] ?? 0;
        const span = end - start;
        const t = span > 0 ? (target - start) / span : 0;
        return (us[i - 1] ?? -1) + ((us[i] ?? 1) - (us[i - 1] ?? -1)) * t;
      }
    }
    return 1;
  };
  return Array.from({ length: intervals + 1 }, (_, index) =>
    eaveFrame(surface, slope, uAtLength(margin + step * index)),
  );
}

function oppositeSlope(slope: SlopeId): SlopeId {
  if (slope === "+Y") return "-Y";
  if (slope === "-Y") return "+Y";
  if (slope === "+X") return "-X";
  return "+X";
}

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * RMS mirror error of the whole surface across the X = 0 and Y = 0 planes
 * (metres). Zero for the coupled kernel.
 */
export function symmetryRmse(surface: RoofSurfaceParams, nu = 16, nv = 10): number {
  let sum = 0;
  let count = 0;
  for (const slope of SLOPE_IDS) {
    const alongY = slope === "+Y" || slope === "-Y";
    for (let j = 0; j <= nv; j += 1) {
      const v = j / nv;
      for (let i = 0; i <= nu; i += 1) {
        const u = -1 + (2 * i) / nu;
        const point = slopePoint(surface, slope, u, v);
        const mirrorX = slopePoint(
          surface,
          alongY ? slope : oppositeSlope(slope),
          alongY ? -u : u,
          v,
        );
        const mirrorY = slopePoint(
          surface,
          alongY ? oppositeSlope(slope) : slope,
          alongY ? u : -u,
          v,
        );
        sum += distance(point, [-mirrorX[0], mirrorX[1], mirrorX[2]]) ** 2;
        sum += distance(point, [mirrorY[0], -mirrorY[1], mirrorY[2]]) ** 2;
        count += 2;
      }
    }
  }
  return Math.sqrt(sum / count);
}
