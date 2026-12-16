"use client";

/*
 * The camera and controls are live three.js objects that R3F hands to the
 * render loop; positioning them imperatively is the intended API. The React
 * Compiler's immutability rule does not model that, so it is disabled here.
 */
/* eslint-disable react-hooks/immutability */

import { useEffect, useMemo, useRef, type JSX } from "react";
import * as THREE from "three";
import { OrbitControls } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useTimber } from "@/lib/store";
import type { ShotName } from "@/lib/shot";
import { frameFor, onCameraReset, shotFraming, type Framing } from "./camera";

/** The exploded stack is tall; allow the camera to pull back far enough. */
const MAX_DISTANCE = 90;

/**
 * Frames the pagoda centred (HERO_RIGHT_BIAS = 0) on mount and when the
 * viewport changes, and re-frames once when entering `explode`. Dragging the
 * explode slider never moves the camera. `R` resets to the current framing.
 */
export function CameraRig({ shot = null }: { shot?: ShotName | null }): JSX.Element {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const mode = useTimber((state) => state.mode);
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);

  const framing: Framing = useMemo(() => {
    const aspect = size.width / Math.max(1, size.height);
    if (shot !== null) {
      return shotFraming(shot, aspect);
    }
    return frameFor(aspect, mode === "explode");
  }, [size.width, size.height, mode, shot]);

  useEffect(() => {
    camera.position.set(...framing.position);
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = framing.fov;
      camera.updateProjectionMatrix();
    }
    const orbit = controls.current;
    if (orbit !== null) {
      orbit.target.set(...framing.target);
      orbit.update();
    } else {
      camera.lookAt(...framing.target);
    }
  }, [camera, framing]);

  // `R` resets the camera to the current framing (e.g. after the user orbits).
  useEffect(() => {
    return onCameraReset(() => {
      camera.position.set(...framing.position);
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = framing.fov;
        camera.updateProjectionMatrix();
      }
      const orbit = controls.current;
      if (orbit !== null) {
        orbit.target.set(...framing.target);
        orbit.update();
      } else {
        camera.lookAt(...framing.target);
      }
    });
  }, [camera, framing]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      enablePan={false}
      minPolarAngle={0.15}
      maxPolarAngle={Math.PI / 2 - 0.06}
      minDistance={9}
      maxDistance={MAX_DISTANCE}
    />
  );
}
