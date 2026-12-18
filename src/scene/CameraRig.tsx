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
import { useFrame, useThree } from "@react-three/fiber";
import { useTimber } from "@/lib/store";
import type { ShotName } from "@/lib/shot";
import {
  CAMERA_PRESET_ANIMATION_MS,
  frameFor,
  lerpFraming,
  presetFraming,
  shotFraming,
  type Framing,
} from "./camera";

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
  const gl = useThree((state) => state.gl);
  const size = useThree((state) => state.size);
  const mode = useTimber((state) => state.mode);
  const monumentId = useTimber((state) => state.monumentId);
  const cameraPreset = useTimber((state) => state.cameraPreset);
  const cameraPresetTick = useTimber((state) => state.cameraPresetTick);
  const cameraResetTick = useTimber((state) => state.cameraResetTick);
  const isExplode = mode === "explode";
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const glide = useRef<{ from: Framing; to: Framing; startedAt: number } | null>(
    null,
  );

  const framing: Framing = useMemo(() => {
    const aspect = size.width / Math.max(1, size.height);
    const options = {
      topInsetPx,
      bottomInsetPx,
      viewportHeightPx: size.height,
      monumentId,
    };
    if (shot !== null) {
      return shotFraming(shot, aspect, options);
    }
    if (isExplode) {
      return frameFor(aspect, true, options);
    }
    return presetFraming(cameraPreset, aspect, options);
  }, [
    size.width,
    size.height,
    isExplode,
    cameraPreset,
    monumentId,
    shot,
    topInsetPx,
    bottomInsetPx,
  ]);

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

  const setDamping = useCallback((enabled: boolean) => {
    const orbit = controls.current;
    if (orbit !== null) {
      orbit.enableDamping = enabled;
    }
  }, []);

  const cancelGlide = useCallback(() => {
    if (glide.current !== null) {
      glide.current = null;
      setDamping(true);
    }
  }, [setDamping]);

  // Smoothly glide to a camera preset; a user drag, wheel or touch cancels the
  // glide at once so the camera never fights the pointer.
  const glideTo = useCallback(
    (next: Framing) => {
      cancelGlide();
      const reduced =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced || typeof performance === "undefined") {
        applyFraming(next);
        return;
      }
      const orbit = controls.current;
      const from: Framing = {
        position: [
          camera.position.x,
          camera.position.y,
          camera.position.z,
        ],
        target:
          orbit !== null
            ? [orbit.target.x, orbit.target.y, orbit.target.z]
            : [...next.target],
        fov: camera instanceof THREE.PerspectiveCamera ? camera.fov : next.fov,
      };
      glide.current = { from, to: next, startedAt: performance.now() };
      setDamping(false);
    },
    [applyFraming, camera, cancelGlide, setDamping],
  );

  // Drive the glide inside R3F's render loop so it stays frame-synced, and
  // keep OrbitControls damping off while it runs so damping never pulls back.
  useFrame(() => {
    const active = glide.current;
    if (active === null) {
      return;
    }
    const progress = Math.min(
      1,
      Math.max(0, (performance.now() - active.startedAt) / CAMERA_PRESET_ANIMATION_MS),
    );
    applyFraming(lerpFraming(active.from, active.to, progress));
    if (progress >= 1) {
      glide.current = null;
      setDamping(true);
    }
  });

  // Cancel the glide on any pointer, wheel or touch input on the canvas.
  useEffect(() => {
    const element = gl.domElement;
    const stop = () => cancelGlide();
    element.addEventListener("pointerdown", stop);
    element.addEventListener("wheel", stop, { passive: true });
    element.addEventListener("touchstart", stop, { passive: true });
    return () => {
      element.removeEventListener("pointerdown", stop);
      element.removeEventListener("wheel", stop);
      element.removeEventListener("touchstart", stop);
    };
  }, [gl, cancelGlide]);

  useEffect(() => cancelGlide, [cancelGlide]);

  // Reframe on mount, resize, entering/leaving explode, a new shot, a layout
  // change that moves the header/mode bar (insets change), or R — but never on
  // overview <-> build, where entering build glides via the preset tick and
  // the action bar changes the footer without asking for a new pose.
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
    const enteringBuild =
      previous !== null &&
      previous.mode !== "build" &&
      mode === "build" &&
      shot === null;
    if (enteringBuild && previous.trigger !== trigger) {
      // Entering build from explode glides from the current pose via the
      // preset tick instead of jumping to hero.
      return;
    }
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

  // A new camera preset glides smoothly to its pose; `?shot=` keeps its
  // fixed capture framing and never moves.
  const lastPresetTick = useRef(cameraPresetTick);
  useEffect(() => {
    if (cameraPresetTick === lastPresetTick.current) {
      return;
    }
    lastPresetTick.current = cameraPresetTick;
    if (shot !== null) {
      return;
    }
    glideTo(framing);
  }, [cameraPresetTick, framing, glideTo, shot]);

  // `R` resets the camera preset to hero and jumps straight back to its pose.
  const lastResetTick = useRef(cameraResetTick);
  useEffect(() => {
    if (cameraResetTick === lastResetTick.current) {
      return;
    }
    lastResetTick.current = cameraResetTick;
    cancelGlide();
    applyFraming(framing);
  }, [applyFraming, cameraResetTick, cancelGlide, framing]);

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
      onStart={cancelGlide}
    />
  );
}
