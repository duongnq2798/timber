"use client";

import type {} from "@react-three/fiber";
import { useEffect, useMemo, type JSX } from "react";
import * as THREE from "three";
import { getMonument, getMonumentGroundY } from "@/lib/monument";
import { useTimber } from "@/lib/store";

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
  const monumentId = useTimber((state) => state.monumentId);
  const groundY = useMemo(() => {
    try {
      return getMonumentGroundY(getMonument(monumentId)) ?? GROUND_Y;
    } catch {
      return GROUND_Y;
    }
  }, [monumentId]);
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
      position={[0, groundY, 0]}
      material={material}
      receiveShadow
    >
      <planeGeometry args={[GROUND_HALF * 2, GROUND_HALF * 2]} />
    </mesh>
  );
}
