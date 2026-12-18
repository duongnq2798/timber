import type { AssemblyDimensions } from "./load-data";

export type Vec3 = [number, number, number];

/**
 * qǐqiào (起翘) eave-corner upturn weights: a C² blend of a quadratic and a
 * quartic term in u so the eave lifts smoothly from the middle (u = 0) to the
 * corner (|u| = 1) with zero slope and zero curvature at the middle.
 */
export const EAVE_LIFT_QUADRATIC = 0.4;
export const EAVE_LIFT_QUARTIC = 0.6;

/**
 * Fraction of the gable-base-to-eave drop the jǔzhé (举折) concave sweep sags
 * below the straight chord. Kept under the monotonic limit so the slope stays
 * steep at the ridge and flatter toward the eave without curling back up.
 */
export const ROOF_SAG_FRACTION = 0.27;
/** Fraction of the ridge-to-gable drop the upper slope sags below its chord. */
export const ROOF_SAG_UPPER_FRACTION = 0.12;

/**
 * Smooth C² bump on t in [0, 1]: zero value, slope and curvature at both
 * endpoints, peak 1 at t = 0.5, symmetric under t -> 1 - t.
 */
export function juzheBump(t: number): number {
  if (t <= 0 || t >= 1) {
    return 0;
  }
  const s = t * (1 - t);
  return 64 * s * s * s;
}

/** Metres of jǔzhé sag on the lower main slope and the end skirts. */
export function roofSagLower(d: AssemblyDimensions): number {
  return ROOF_SAG_FRACTION * (d.roofGableBaseZ - d.eaveZ);
}

/** Metres of jǔzhé sag on the upper main slope (ridge to gable base). */
export function roofSagUpper(d: AssemblyDimensions): number {
  return ROOF_SAG_UPPER_FRACTION * (d.roofGableBaseZ - d.eaveZ);
}

/** Rise of the eave line at position u (from -1 at one corner to 1 at the other). */
export function eaveLift(u: number, d: AssemblyDimensions): number {
  const u2 = u * u;
  return (
    d.roofCornerLift *
    (EAVE_LIFT_QUADRATIC * u2 + EAVE_LIFT_QUARTIC * u2 * u2)
  );
}

/**
 * Lift of the main-slope surface above the straight slope plane, matching the
 * viewer's roof curve: zero on the ridge and rake lines, eave lift on the eave.
 */
export function mainSlopeLift(
  u: number,
  depth: number,
  d: AssemblyDimensions,
): number {
  const h = d.roofEaveHalf;
  const r = d.roofRidgeHalf;
  const eave = eaveLift(u, d);
  if (depth <= r) {
    return eave * (depth / h) * (1 - u * u);
  }
  const lambda = (depth - r) / (h - r);
  const atGableBase = eave * (r / h) * (1 - u * u);
  return atGableBase * (1 - lambda) + eave * lambda;
}

/**
 * Concave jǔzhé sweep subtracted from the main slope: zero on the ridge, the
 * gable base line and the eave; the lower band matches the skirt along the
 * hip (u = ±1) because {@link juzheBump} is symmetric.
 */
export function mainSlopeSag(
  u: number,
  depth: number,
  d: AssemblyDimensions,
): number {
  const h = d.roofEaveHalf;
  const r = d.roofRidgeHalf;
  if (depth <= r) {
    return roofSagUpper(d) * juzheBump(depth / r) * (1 - u * u);
  }
  const lambda = (depth - r) / (h - r);
  return roofSagLower(d) * juzheBump(lambda);
}

/**
 * Point on a main slope (facing signY * Y) at eave coordinate u in [-1, 1]
 * and depth from the ridge (0 = ridge, roofEaveHalf = eave).
 */
export function mainSlopePoint(
  u: number,
  depth: number,
  signY: 1 | -1,
  d: AssemblyDimensions,
): Vec3 {
  const halfWidth = Math.max(d.roofRidgeHalf, depth);
  const plane = d.eaveZ + d.roofHeight * (1 - depth / d.roofEaveHalf);
  return [
    u * halfWidth,
    signY * depth,
    plane + mainSlopeLift(u, depth, d) - mainSlopeSag(u, depth, d),
  ];
}

/**
 * Point on an end skirt (facing signX * X): u runs along the eave (-1..1),
 * t runs from the eave (0) up to the gable base line (1).
 */
export function skirtPoint(
  u: number,
  t: number,
  signX: 1 | -1,
  d: AssemblyDimensions,
): Vec3 {
  const h = d.roofEaveHalf;
  const r = d.roofRidgeHalf;
  const eave = d.eaveZ + eaveLift(u, d);
  const x = h + (r - h) * t;
  return [
    signX * x,
    u * x,
    eave + (d.roofGableBaseZ - eave) * t - roofSagLower(d) * juzheBump(t),
  ];
}

/** Roof surface height on a main slope at plan x and depth from the ridge. */
export function mainSlopeAtX(
  x: number,
  depth: number,
  signY: 1 | -1,
  d: AssemblyDimensions,
): Vec3 {
  const halfWidth = Math.max(d.roofRidgeHalf, depth);
  return mainSlopePoint(x / halfWidth, depth, signY, d);
}

export type GableSpec = {
  sign: 1 | -1;
  baseZ: number;
  apexZ: number;
  baseHalf: number;
  medallionWidth: number;
  medallionHeight: number;
  medallionCenterZ: number;
};

/** The two open gable frames at the ridge ends (x = ±ridgeHalf). */
export function gableSpecs(d: AssemblyDimensions): GableSpec[] {
  const width = d.roofGableMedallionWidth;
  const height = width * 0.75;
  const topZ = d.roofRidgeZ - d.roofGableHeight * 0.12;
  const count = Math.max(1, d.roofGableCount);
  const signs: (1 | -1)[] = count >= 2 ? [1, -1] : [1];
  return signs.map((sign) => ({
    sign,
    baseZ: d.roofGableBaseZ,
    apexZ: d.roofRidgeZ,
    baseHalf: d.roofGableBaseWidth / 2,
    medallionWidth: width,
    medallionHeight: height,
    medallionCenterZ: topZ - height / 2,
  }));
}

/** Curved profile of one đầu đao: fractions of (reach, height). */
export const DAU_DAO_PROFILE: [number, number][] = [
  [0, 0],
  [0.16, 0.05],
  [0.36, 0.15],
  [0.56, 0.3],
  [0.72, 0.48],
  [0.84, 0.66],
  [0.93, 0.84],
  [0.98, 0.94],
  [1, 1],
];

/** Base and tip radii of the tapered đầu đao sweep (metres). */
export const DAU_DAO_BASE_RADIUS = 0.14;
export const DAU_DAO_TIP_RADIUS = 0.055;

export type RidgeOrnamentSpec = {
  halfLength: number;
  moonOuter: number;
  moonInner: number;
  moonCenterZ: number;
  flameHalfWidth: number;
  flameHeight: number;
  dragonLength: number;
  dragonHeight: number;
  dragonBaseX: number;
};

/** Sizes and positions of the moon and two dragons on the ridge. */
export function ridgeOrnamentSpec(d: AssemblyDimensions): RidgeOrnamentSpec {
  const halfLength = Math.min(d.roofRidgeHalf, d.ridgeOrnamentLength / 2);
  const moonOuter = d.ridgeMoonDiameter / 2;
  const flameHeight = d.ridgeOrnamentHeight;
  const flameHalfWidth = d.ridgeOrnamentHeight * 0.75;
  const gap = d.ridgeOrnamentLength * 0.015;
  return {
    halfLength,
    moonOuter,
    moonInner: moonOuter * 0.62,
    moonCenterZ: d.roofRidgeZ + d.ridgeOrnamentHeight * 0.52,
    flameHalfWidth,
    flameHeight,
    dragonLength: Math.max(
      d.roofTileModuleWidth,
      halfLength - flameHalfWidth - gap,
    ),
    dragonHeight: d.ridgeOrnamentHeight * 0.92,
    dragonBaseX: halfLength,
  };
}
