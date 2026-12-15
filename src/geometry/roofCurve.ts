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

  return { eaveY, eaveHalf, ridgeY, ridgeHalf, cornerLift };
}
