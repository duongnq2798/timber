"use client";

import type { JSX } from "react";

/** Warm paper-studio backdrop, matching --giay in globals.css. */
export const STUDIO_BACKGROUND = "#EFE6D3";
/** Directional sun direction (from above, camera side). */
export const SUN_POSITION: [number, number, number] = [10, 16, -12];

/**
 * Light Studio: one directional sun with crisp shadows plus a soft hemisphere
 * and ambient fill. No fog, night sky, hills, forest, bloom or vignette.
 */
export function Lighting(): JSX.Element {
  return (
    <>
      <hemisphereLight args={["#FFF8EC", "#D9C9AE"]} intensity={0.75} />
      <ambientLight color="#FFF3E0" intensity={0.25} />

      <directionalLight
        position={SUN_POSITION}
        intensity={2.6}
        color="#FFF6E4"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={20}
        shadow-camera-bottom={-12}
        shadow-camera-near={0.5}
        shadow-camera-far={90}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-radius={1}
      />
    </>
  );
}
