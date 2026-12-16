"use client";

import { useMemo, type JSX } from "react";
import * as THREE from "three";
import { buildingBounds } from "@/geometry/extents";
import { boxCorners } from "./camera";

/** Warm paper-studio backdrop, matching --giay in globals.css. */
export const STUDIO_BACKGROUND = "#EFE6D3";
/** Directional sun direction (from above, camera side). */
export const SUN_POSITION: [number, number, number] = [12, 13, -14];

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
 * exploded stack), in the light's own view space. Tight bounds plus a 4096
 * map give crisp texels; a small bias and normal bias avoid acne without
 * peter-panning.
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
    mapSize: 4096,
  };
}

/**
 * Light Studio: one directional sun with crisp shadows plus a soft hemisphere
 * and ambient fill. No fog, night sky, hills, forest, bloom or vignette.
 */
export function Lighting(): JSX.Element {
  const frustum = useMemo(() => shadowFrustumFor(), []);
  return (
    <>
      <hemisphereLight args={["#FFF8EC", "#D9C9AE"]} intensity={0.75} />
      <ambientLight color="#FFF3E0" intensity={0.25} />

      <directionalLight
        position={SUN_POSITION}
        intensity={2.6}
        color="#FFF6E4"
        castShadow
        shadow-mapSize={[frustum.mapSize, frustum.mapSize]}
        shadow-camera-left={frustum.left}
        shadow-camera-right={frustum.right}
        shadow-camera-top={frustum.top}
        shadow-camera-bottom={frustum.bottom}
        shadow-camera-near={frustum.near}
        shadow-camera-far={frustum.far}
        shadow-bias={-0.0002}
        shadow-normalBias={0.015}
        shadow-radius={1}
      />
    </>
  );
}
