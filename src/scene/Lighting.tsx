"use client";

import { useMemo, type JSX } from "react";
import * as THREE from "three";
import { Environment, Lightformer } from "@react-three/drei";
import { buildingBounds, monumentBounds } from "@/geometry/extents";
import { useTimber } from "@/lib/store";
import { boxCorners } from "./camera";

/** Warm paper-studio backdrop, matching --giay in globals.css. */
export const STUDIO_BACKGROUND = "#EFE6D3";

/**
 * v0.7 soft wooden-maquette studio: the key light sits in front of the stair
 * side (-z) and offset to the left (-x), a 3/4 key that lights the stair
 * faces, the struts and the roof tiles. Never a backlight.
 */
export const SUN_POSITION: [number, number, number] = [-14, 20, -16];
export const SUN_COLOR = "#FFF1DC";
export const SUN_INTENSITY = 2.2;

export const HEMISPHERE_SKY = "#FBF4E6";
export const HEMISPHERE_GROUND = "#E2D3BC";
export const HEMISPHERE_INTENSITY = 1.0;

export const AMBIENT_COLOR = "#F2EADB";
export const AMBIENT_INTENSITY = 0.1;

export const TONE_MAPPING_EXPOSURE = 0.95;
export const SHADOW_MAP_SIZE = 2048;
export const SHADOW_BIAS = -0.0005;
export const SHADOW_NORMAL_BIAS = 0.025;
export const SHADOW_RADIUS = 2.0;

/** Studio softbox rig rendered into the PMREM environment map. */
export const ENVIRONMENT_INTENSITY = 0.4;
export const ENVIRONMENT_RESOLUTION = 256;
export const STUDIO_SOFTBOXES: readonly {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  intensity: number;
  color: string;
}[] = [
  {
    position: [0, 12, 0],
    rotation: [Math.PI / 2, 0, 0],
    scale: [16, 16, 1],
    intensity: 1.6,
    color: "#FFF7E8",
  },
  {
    position: [-12, 6, -8],
    rotation: [0, Math.PI / 2, 0],
    scale: [10, 8, 1],
    intensity: 1.0,
    color: "#F7EFE2",
  },
  {
    position: [12, 5, 4],
    rotation: [0, -Math.PI / 2, 0],
    scale: [10, 8, 1],
    intensity: 0.6,
    color: "#EFE6D6",
  },
];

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
 * exploded stack), in the light's own view space.
 */
export function shadowFrustumFor(
  lightPosition: [number, number, number] = SUN_POSITION,
  bounds: THREE.Box3 = buildingBounds(true),
): ShadowFrustum {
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
 * Soft studio lighting for the wooden maquette: one warm 3/4 key with clean
 * soft shadows, a gentle hemisphere fill and a procedural softbox environment
 * so the bevelled wood edges catch thin highlights.
 */
export function Lighting(): JSX.Element {
  const monumentId = useTimber((state) => state.monumentId);
  const frustum = useMemo(
    () => shadowFrustumFor(SUN_POSITION, monumentBounds(monumentId, true)),
    [monumentId],
  );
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

      <Environment
        resolution={ENVIRONMENT_RESOLUTION}
        frames={1}
        environmentIntensity={ENVIRONMENT_INTENSITY}
      >
        {STUDIO_SOFTBOXES.map((softbox) => (
          <Lightformer
            key={`${softbox.position.join(",")}-${softbox.rotation.join(",")}`}
            form="rect"
            color={softbox.color}
            intensity={softbox.intensity}
            position={softbox.position}
            rotation={softbox.rotation}
            scale={softbox.scale}
          />
        ))}
      </Environment>
    </>
  );
}
