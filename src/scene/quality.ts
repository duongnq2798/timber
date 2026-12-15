/**
 * Quality tiers for the "Nắng sớm" scene. The high tier keeps every effect on;
 * the low tier drops the expensive ones so the scene stays fluid on phones and
 * older laptops. The values are pure so they can be unit-tested without WebGL.
 */

import { createContext, useContext } from "react";

export type Tier = "high" | "low";

/**
 * The active tier is published through this context so any scene part can
 * adapt without prop drilling — the water reflector reads it to decide whether
 * to run its reflection pass, and the post grade reads it to drop AO/bloom.
 */
export const QualityContext = createContext<Tier>("high");

export function useQualityTier(): Tier {
  return useContext(QualityContext);
}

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

/** Ambient occlusion is only affordable on the high tier. */
export function aoEnabled(tier: Tier): boolean {
  return tier === "high";
}

/** Bloom is only affordable on the high tier. */
export function bloomEnabled(tier: Tier): boolean {
  return tier === "high";
}

/** Reflections are only affordable on the high tier (used by the pond water). */
export function reflectionsEnabled(tier: Tier): boolean {
  return tier === "high";
}
