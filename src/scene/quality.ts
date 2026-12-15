/**
 * Quality tiers for the "Nắng sớm" scene. The high tier keeps every effect on;
 * the low tier drops the expensive ones so the scene stays fluid on phones and
 * older laptops. The values are pure so they can be unit-tested without WebGL.
 */

import { createContext, useContext } from "react";

export type Tier = "high" | "low";

/**
 * The active tier is published through this context so any scene part can
 * adapt without prop drilling — the water reflector in V3c reads it to decide
 * whether to run its resolution-512 reflection pass.
 */
export const QualityContext = createContext<Tier>("high");

export function useQualityTier(): Tier {
  return useContext(QualityContext);
}

/** Below this frame rate a desktop scene drops to the low tier. */
export const LOW_TIER_FPS = 40;

/** On the low tier the device pixel ratio is capped to keep the fill rate sane. */
export const LOW_TIER_MAX_DPR = 1.25;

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

/** Ambient occlusion is only affordable on the high tier. */
export function aoEnabled(tier: Tier): boolean {
  return tier === "high";
}

/** Reflections are only affordable on the high tier (used by the water in V3c). */
export function reflectionsEnabled(tier: Tier): boolean {
  return tier === "high";
}
