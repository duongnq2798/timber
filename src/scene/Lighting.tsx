"use client";

import { useMemo, type JSX } from "react";
import * as THREE from "three";
import { buildingBounds } from "@/geometry/extents";
import { boxCorners } from "./camera";

/** Warm paper-studio backdrop, matching --giay in globals.css. */
export const STUDIO_BACKGROUND = "#EFE6D3";

/**
 * Light Studio sun from material-spec.json: azimuth 230°, elevation 40°,
 * distance 40 → a single warm key from screen-right that throws a crisp
 * shadow to screen-left, as in visual-reference.jpg.
 */
export const SUN_POSITION: [number, number, number] = [-23.5, 25.7, -19.7];
export const SUN_COLOR = "#FFF2DF";
export const SUN_INTENSITY = 3.0;

/**
 * DEVIATIONS from material-spec.json's lighting block, deliberate and made
 * for the visual critic round 1 (see commit 28089fa):
 * - HEMISPHERE_INTENSITY: 0.85 → 2.4
 * - AMBIENT_INTENSITY: 0.12 → 0.3
 * The fill was lifted so lim-wood grain and the pale stone/plaster stay
 * readable in shade at native exposure (beam front luma ≥ 45, pillar shade
 * luma ≥ 110) without changing the sun, shadow frustum, shadow-catcher or
 * camera. Colours, sun direction/intensity, shadow map size/bias/radius and
 * tone mapping/exposure below match the spec.
 */
export const HEMISPHERE_SKY = "#F6EFE0";
export const HEMISPHERE_GROUND = "#D8CBB4";
export const HEMISPHERE_INTENSITY = 2.4;

export const AMBIENT_COLOR = "#F2EADB";
export const AMBIENT_INTENSITY = 0.3;

export const TONE_MAPPING_EXPOSURE = 1.05;
export const SHADOW_MAP_SIZE = 2048;
export const SHADOW_BIAS = -0.0004;
export const SHADOW_NORMAL_BIAS = 0.02;
export const SHADOW_RADIUS = 1.5;

export type ShadowFrustum = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  near: number;
  far: number;
  mapSize: number;
};

/**
 * Tight orthographic shadow frustum around the scene bounds (including the
 * exploded stack), in the light's own view space. The spec's fixed ±14/16/-8
 * box would clip the exploded ridge ornament, so the frustum stays tight
 * around the building at the spec's 2048 px map size.
 */
export function shadowFrustumFor(
  lightPosition: [number, number, number] = SUN_POSITION,
): ShadowFrustum {
  const bounds = buildingBounds(true);
  const light = new THREE.Vector3(...lightPosition);
  const target = new THREE.Vector3(0, 0, 0);
  const forward = target.clone().sub(light).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(forward, up).normalize();
  const camUp = new THREE.Vector3().crossVectors(right, forward).normalize();

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let minD = Number.POSITIVE_INFINITY;
  let maxD = Number.NEGATIVE_INFINITY;
  for (const corner of boxCorners(bounds)) {
    const rel = corner.clone().sub(light);
    const x = rel.dot(right);
    const y = rel.dot(camUp);
    const depth = rel.dot(forward);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    minD = Math.min(minD, depth);
    maxD = Math.max(maxD, depth);
  }
  const pad = 0.6;
  return {
    left: minX - pad,
    right: maxX + pad,
    top: maxY + pad,
    bottom: minY - pad,
    near: Math.max(0.1, minD - pad),
    far: maxD + pad,
    mapSize: SHADOW_MAP_SIZE,
  };
}

/**
 * Light Studio: one directional sun with crisp shadows plus a soft warm
 * hemisphere and ambient fill. No fog, night sky, hills, forest, bloom or
 * vignette; no post-processing.
 */
export function Lighting(): JSX.Element {
  const frustum = useMemo(() => shadowFrustumFor(), []);
  return (
    <>
      <hemisphereLight
        args={[HEMISPHERE_SKY, HEMISPHERE_GROUND]}
        intensity={HEMISPHERE_INTENSITY}
      />
      <ambientLight color={AMBIENT_COLOR} intensity={AMBIENT_INTENSITY} />

      <directionalLight
        position={SUN_POSITION}
        intensity={SUN_INTENSITY}
        color={SUN_COLOR}
        castShadow
        shadow-mapSize={[frustum.mapSize, frustum.mapSize]}
        shadow-camera-left={frustum.left}
        shadow-camera-right={frustum.right}
        shadow-camera-top={frustum.top}
        shadow-camera-bottom={frustum.bottom}
        shadow-camera-near={frustum.near}
        shadow-camera-far={frustum.far}
        shadow-bias={SHADOW_BIAS}
        shadow-normalBias={SHADOW_NORMAL_BIAS}
        shadow-radius={SHADOW_RADIUS}
      />
    </>
  );
}
