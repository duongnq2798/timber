"use client";

/*
 * The camera and controls are live three.js objects that R3F hands to the
 * render loop; positioning them imperatively is the intended API. The React
 * Compiler's immutability rule does not model that, so it is disabled here.
 */
/* eslint-disable react-hooks/immutability */

import { useCallback, useEffect, useMemo, useRef, type JSX } from "react";
import * as THREE from "three";
import { OrbitControls } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useTimber } from "@/lib/store";
import type { ShotName } from "@/lib/shot";
import { frameFor, onCameraReset, shotFraming, type Framing } from "./camera";

/** The exploded stack is tall; allow the camera to pull back far enough. */
const MAX_DISTANCE = 90;

declare global {
  interface Window {
    /**
     * Read-only probe for the e2e suite: the current world-space Y of a part
     * group (e.g. `roofTiles`), or null when the part is not mounted yet.
     */
    __timberPartWorldY?: (partId: string) => number | null;
  }
}

/**
 * Frames the pagoda centred (HERO_RIGHT_BIAS = 0) on mount and when the
 * viewport changes, and re-frames once when entering `explode`. Dragging the
 * explode slider never moves the camera. `R` resets to the current framing.
 */
type CameraRigProps = {
  shot?: ShotName | null;
  topInsetPx?: number;
  bottomInsetPx?: number;
};

export function CameraRig({
  shot = null,
  topInsetPx = 0,
  bottomInsetPx = 0,
}: CameraRigProps): JSX.Element {
  const camera = useThree((state) => state.camera);
  const scene = useThree((state) => state.scene);
  const size = useThree((state) => state.size);
  const mode = useTimber((state) => state.mode);
  const isExplode = mode === "explode";
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);

  const framing: Framing = useMemo(() => {
    const aspect = size.width / Math.max(1, size.height);
    const options = {
      topInsetPx,
      bottomInsetPx,
      viewportHeightPx: size.height,
    };
    if (shot !== null) {
      return shotFraming(shot, aspect, options);
    }
    return frameFor(aspect, isExplode, options);
  }, [size.width, size.height, isExplode, shot, topInsetPx, bottomInsetPx]);

  const applyFraming = useCallback(
    (next: Framing) => {
      camera.position.set(...next.position);
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = next.fov;
        camera.updateProjectionMatrix();
      }
      const orbit = controls.current;
      if (orbit !== null) {
        orbit.target.set(...next.target);
        orbit.update();
      } else {
        camera.lookAt(...next.target);
      }
    },
    [camera],
  );

  // Reframe on mount, resize, entering/leaving explode, a new shot, a layout
  // change that moves the header/mode bar (insets change), or R — but never on
  // overview <-> build, where the action bar changes the footer without the
  // user asking for a new camera pose.
  const applied = useRef<{
    trigger: string;
    insets: string;
    mode: string;
  } | null>(null);
  useEffect(() => {
    const trigger = `${isExplode}|${size.width}|${size.height}|${shot ?? ""}`;
    const insetsKey = `${topInsetPx}|${bottomInsetPx}`;
    const previous = applied.current;
    const chromeModeChange =
      previous !== null &&
      previous.mode !== mode &&
      !isExplode &&
      previous.trigger === trigger;
    applied.current = { trigger, insets: insetsKey, mode };
    if (previous === null || previous.trigger !== trigger) {
      applyFraming(framing);
      return;
    }
    if (previous.insets !== insetsKey && !chromeModeChange) {
      applyFraming(framing);
    }
  }, [
    applyFraming,
    framing,
    isExplode,
    mode,
    size.width,
    size.height,
    shot,
    topInsetPx,
    bottomInsetPx,
  ]);

  // `R` resets the camera to the current framing (e.g. after the user orbits).
  useEffect(() => {
    return onCameraReset(() => applyFraming(framing));
  }, [applyFraming, framing]);

  // Read-only world-space probe so e2e can verify the parts actually move
  // when explode mode animates.
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const probe = new THREE.Vector3();
    window.__timberPartWorldY = (partId: string): number | null => {
      const part = scene.getObjectByName(`assembly-${partId}`);
      if (part === undefined) {
        return null;
      }
      part.updateWorldMatrix(true, false);
      part.getWorldPosition(probe);
      return probe.y;
    };
    return () => {
      delete window.__timberPartWorldY;
    };
  }, [scene]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      enablePan={false}
      minPolarAngle={0.15}
      maxPolarAngle={Math.PI / 2 - 0.06}
      minDistance={2.5}
      maxDistance={MAX_DISTANCE}
    />
  );
}
