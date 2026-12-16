/**
 * Quality tiers for the Light Studio scene. The high tier keeps the device
 * pixel ratio sharp; the low tier renders at 1x so phones and older laptops
 * stay fluid. The values are pure so they can be unit-tested without WebGL.
 */

export type Tier = "high" | "low";

/** Below this frame rate a desktop scene drops to the low tier. */
export const LOW_TIER_FPS = 40;

/**
 * Device pixel ratio caps. The high tier stays sharp but never renders more
 * than 1.5× the CSS pixels; the low tier renders at 1× to protect fill rate.
 */
export const HIGH_TIER_MAX_DPR = 1.5;
export const LOW_TIER_MAX_DPR = 1;

/**
 * Pick a tier from the measured frame rate and whether the device is a phone or
 * tablet. Mobile starts low because its GPU is the unknown, and a measured rate
 * below {@link LOW_TIER_FPS} always means low.
 */
export function pickTier(fps: number, isMobile: boolean): Tier {
  if (isMobile) {
    return "low";
  }
  return fps < LOW_TIER_FPS ? "low" : "high";
}

/** Maximum device pixel ratio for a tier. */
export function maxDpr(tier: Tier): number {
  return tier === "high" ? HIGH_TIER_MAX_DPR : LOW_TIER_MAX_DPR;
}
