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
