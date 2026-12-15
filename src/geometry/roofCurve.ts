import { p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";

/**
 * Vertical lift of the eave line at position `u` along one eave.
 *
 * `u` runs from -1 (one corner) to 1 (the other corner), and `cornerLift` is
 * the rise at the corners. A smooth even power curve keeps the middle of the
 * eave almost straight so that only the corners curl up, as in Vietnamese
 * roofs.
 */
export function eaveLift(u: number, cornerLift: number): number {
  const t = Math.min(1, Math.abs(u));
  return cornerLift * t ** 4;
}

export type RoofSpec = {
  /** Height of the eave line above the floor. */
  eaveY: number;
  /** Half the width of the eave square. */
  eaveHalf: number;
  /** Height of the roof ridge. */
  ridgeY: number;
  /** Half the length of the ridge along x. */
  ridgeHalf: number;
  /** Rise of the eave at the corners. */
  cornerLift: number;
  /** Cited height of the ridge ornament above the ridge line. */
  ornamentHeight: number;
};

/**
 * Turn the cited building parameters into the numbers the roof geometry needs.
 *
 * eaveY = pillar.height + floor.zoneHeight + pavilion.floorToEave = 6.9.
 */
export function roofSpec(b: Building): RoofSpec {
  const eaveY =
    p(b, "pillar.height") + p(b, "floor.zoneHeight") + p(b, "pavilion.floorToEave");
  const eaveHalf = p(b, "roof.eaveSide") / 2;
  const ridgeY = eaveY + p(b, "roof.height");
  const ridgeHalf = p(b, "roof.ridgeLength") / 2;
  const cornerLift = p(b, "roof.cornerLift");
  const ornamentHeight = p(b, "ridge.ornamentHeight");

  return { eaveY, eaveHalf, ridgeY, ridgeHalf, cornerLift, ornamentHeight };
}

/** Local (unscaled) bounds of the extruded dragon silhouette in ridge.tsx. */
const DRAGON_SHAPE_LENGTH = 0.5;
const DRAGON_SHAPE_HEIGHT = 0.52;

export type RidgeOrnamentSpec = {
  /** Outer radius of the flaming moon disc. */
  moonOuter: number;
  /** Inner radius between the flames. */
  moonInner: number;
  /** Centre height of the moon disc. */
  moonCenterY: number;
  /** Top of the moon, which is the top of the whole ornament. */
  moonTopY: number;
  /** Base x of each dragon, at the ends of the ridge. */
  dragonBaseX: number;
  /** Base height of each dragon. */
  dragonBaseY: number;
  /** Scale of the dragon along the ridge so its head stops short of the moon. */
  dragonScaleX: number;
  /** Scale of the dragon vertically. */
  dragonScaleY: number;
};

/** Base radius of an đầu đao: 0.18 m across, thick enough to read at distance. */
export const DAU_DAO_BASE_RADIUS = 0.09;
/** Radius at the curled tip, before the lacquered finial. */
export const DAU_DAO_TIP_RADIUS = 0.02;

/** Local sweep of one đầu đao: (outward distance, height above the hip end). */
const DAU_DAO_PROFILE: [number, number][] = [
  [0, 0],
  [0.16, 0.05],
  [0.31, 0.13],
  [0.43, 0.25],
  [0.5, 0.4],
  [0.52, 0.56],
  [0.5, 0.68],
];

export type DauDaoPiece = {
  /** The hip end the piece grows out of. */
  base: [number, number, number];
  /** The highest point of the curl. */
  tip: [number, number, number];
  /** Horizontal unit vector pointing out of the corner. */
  outward: [number, number, number];
  /** Sweep samples in world space, from the base to the tip. */
  points: [number, number, number][];
  /** Tapered radius at each sample. */
  radii: number[];
  /** Index of the first sample that belongs to the lacquered tip. */
  tipFrom: number;
};

const DAU_DAO_SIGNS: [number, number][] = [
  [1, 1],
  [1, -1],
  [-1, -1],
  [-1, 1],
];

/**
 * Place the four đầu đao. Each piece starts exactly at its hip end
 * (±eaveHalf, eaveY + cornerLift, ±eaveHalf), continues the hip's outward
 * direction and curls up, tapering from a thick base to a fine lacquered tip.
 */
export function dauDaoSpec(spec: RoofSpec): DauDaoPiece[] {
  const baseY = spec.eaveY + spec.cornerLift;
  const root = Math.SQRT1_2;
  const last = DAU_DAO_PROFILE.length - 1;

  return DAU_DAO_SIGNS.map(([sx, sz]) => {
    const base: [number, number, number] = [sx * spec.eaveHalf, baseY, sz * spec.eaveHalf];
    const outward: [number, number, number] = [sx * root, 0, sz * root];
    const points: [number, number, number][] = DAU_DAO_PROFILE.map(([d, y]) => [
      base[0] + outward[0] * d,
      base[1] + y,
      base[2] + outward[2] * d,
    ]);
    const radii = DAU_DAO_PROFILE.map(
      (_, index) =>
        DAU_DAO_BASE_RADIUS +
        (DAU_DAO_TIP_RADIUS - DAU_DAO_BASE_RADIUS) * (index / last),
    );
    return { base, tip: points[last], outward, points, radii, tipFrom: last - 2 };
  });
}

/**
 * Size and place the ridge ornament from the cited `ridge.ornamentHeight`.
 * The moon's top sits exactly `ornamentHeight` above the ridge; the two
 * dragons are scaled to the same height and reach in from the ridge ends.
 */
export function ridgeOrnamentSpec(spec: RoofSpec): RidgeOrnamentSpec {
  const h = spec.ornamentHeight;
  const moonOuter = h * 0.38;
  const moonInner = h * 0.22;
  const moonCenterY = spec.ridgeY + h - moonOuter;
  const gap = 0.04 * (h / 0.6);
  const reach = Math.max(0.1, spec.ridgeHalf - moonOuter - gap);

  return {
    moonOuter,
    moonInner,
    moonCenterY,
    moonTopY: moonCenterY + moonOuter,
    dragonBaseX: spec.ridgeHalf,
    dragonBaseY: spec.ridgeY + 0.02 * (h / 0.6),
    dragonScaleX: reach / DRAGON_SHAPE_LENGTH,
    dragonScaleY: (h * 0.9) / DRAGON_SHAPE_HEIGHT,
  };
}
