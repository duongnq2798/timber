"use client";

import type {} from "@react-three/fiber";
import { useEffect, useMemo, type JSX } from "react";
import * as THREE from "three";

/** Far beyond the camera's view so the plane never shows an edge. */
const GROUND_HALF = 200;
/** Pond plinth underside datum: the shadow plane sits flush with it. */
export const GROUND_Y = -0.24;
/** Warm umber shadow tint on the dó-paper studio floor. */
export const SHADOW_COLOR = "#2A1A10";
export const SHADOW_OPACITY = 0.55;

/**
 * Shadow-catcher ground plane. It is transparent except where the sun casts a
 * shadow, so it blends into the `#EFE6D3` paper background with no horizon
 * seam while still receiving the crisp directional shadows.
 */
export function Ground(): JSX.Element {
  const material = useMemo(
    () =>
      new THREE.ShadowMaterial({
        color: new THREE.Color(SHADOW_COLOR),
        opacity: SHADOW_OPACITY,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  return (
    <mesh
      name="ground"
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, GROUND_Y, 0]}
      material={material}
      receiveShadow
    >
      <planeGeometry args={[GROUND_HALF * 2, GROUND_HALF * 2]} />
    </mesh>
  );
}
