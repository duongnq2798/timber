"use client";

/*
 * The shadow camera and shadow map are live three.js objects handed to the
 * render loop; flipping their flags imperatively is the intended API. The
 * React Compiler's immutability rule does not model that, so it is disabled.
 */
/* eslint-disable react-hooks/immutability */

import { useLayoutEffect, useMemo, useRef, type JSX } from "react";
import * as THREE from "three";
import { Environment, Lightformer } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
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

/**
 * Tháp Rùa stands on a narrow grassy islet (19 m × 14.5 m). The shared 3/4
 * studio key throws its tall roof finials far past the islet edge, leaving
 * stray tip shadows on the paper floor and flattening the arcade relief. Keep
 * the same (-x, -z) azimuth but raise the sun to ~63°, which shortens the
 * cast shadow enough to stay connected and contained on the grass, and tighten
 * the fill slightly for stronger shadow contrast and deeper arcade interiors.
 */
export const THAP_RUA_SUN_POSITION: [number, number, number] = [-14, 42, -16];
export const THAP_RUA_SUN_INTENSITY = 2.6;
export const THAP_RUA_HEMISPHERE_INTENSITY = 0.85;
export const THAP_RUA_AMBIENT_INTENSITY = 0.08;
export const THAP_RUA_ENVIRONMENT_INTENSITY = 0.32;
export const THAP_RUA_SHADOW_RADIUS = 1.6;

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

export type StudioLighting = {
  sunPosition: [number, number, number];
  sunIntensity: number;
  hemisphereIntensity: number;
  ambientIntensity: number;
  environmentIntensity: number;
  shadowRadius: number;
};

/**
 * Per-monument studio overrides. Every monument except Tháp Rùa uses the
 * shared v0.7 wooden-maquette rig unchanged.
 */
export function studioLightingFor(monumentId: string): StudioLighting {
  if (monumentId === "thap-rua") {
    return {
      sunPosition: THAP_RUA_SUN_POSITION,
      sunIntensity: THAP_RUA_SUN_INTENSITY,
      hemisphereIntensity: THAP_RUA_HEMISPHERE_INTENSITY,
      ambientIntensity: THAP_RUA_AMBIENT_INTENSITY,
      environmentIntensity: THAP_RUA_ENVIRONMENT_INTENSITY,
      shadowRadius: THAP_RUA_SHADOW_RADIUS,
    };
  }
  return {
    sunPosition: SUN_POSITION,
    sunIntensity: SUN_INTENSITY,
    hemisphereIntensity: HEMISPHERE_INTENSITY,
    ambientIntensity: AMBIENT_INTENSITY,
    environmentIntensity: ENVIRONMENT_INTENSITY,
    shadowRadius: SHADOW_RADIUS,
  };
}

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
 * exploded stack) and the shadows they cast on the ground, in the light's own
 * view space. Each box corner above the ground plane is projected along the
 * sun ray down to `bounds.min.y`, so a tall monument's shadow never clips at
 * the frustum edge.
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

  const points: THREE.Vector3[] = [];
  for (const corner of boxCorners(bounds)) {
    points.push(corner);
    if (forward.y < 0 && corner.y > bounds.min.y) {
      const t = (bounds.min.y - corner.y) / forward.y;
      points.push(corner.clone().addScaledVector(forward, t));
    }
  }

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let minD = Number.POSITIVE_INFINITY;
  let maxD = Number.NEGATIVE_INFINITY;
  for (const point of points) {
    const rel = point.clone().sub(light);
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
  const pad = 1.5;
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
  const gl = useThree((state) => state.gl);
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const studio = useMemo(() => studioLightingFor(monumentId), [monumentId]);
  const frustum = useMemo(
    () =>
      shadowFrustumFor(
        studio.sunPosition,
        monumentBounds(monumentId, true),
      ),
    [monumentId, studio],
  );

  useLayoutEffect(() => {
    const light = lightRef.current;
    if (light === null) {
      return;
    }
    light.shadow.camera.updateProjectionMatrix();
    light.shadow.needsUpdate = true;
    gl.shadowMap.needsUpdate = true;
  }, [frustum, gl]);

  return (
    <>
      <hemisphereLight
        args={[HEMISPHERE_SKY, HEMISPHERE_GROUND]}
        intensity={studio.hemisphereIntensity}
      />
      <ambientLight color={AMBIENT_COLOR} intensity={studio.ambientIntensity} />

      <directionalLight
        ref={lightRef}
        position={studio.sunPosition}
        intensity={studio.sunIntensity}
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
        shadow-radius={studio.shadowRadius}
      />

      <Environment
        resolution={ENVIRONMENT_RESOLUTION}
        frames={1}
        environmentIntensity={studio.environmentIntensity}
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
