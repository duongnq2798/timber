"use client";

/*
 * The camera and controls are live three.js objects that R3F hands to the
 * render loop; positioning them imperatively is the intended API. The React
 * Compiler's immutability rule does not model that, so it is disabled here.
 */
/* eslint-disable react-hooks/immutability */

import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from "react";
import * as THREE from "three";
import { OrbitControls } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useView } from "@/lib/store";
import { useTour } from "@/lib/tour";
import { frameFor } from "./camera";
import { Tour } from "./Tour";

/** Idle time before the camera begins its slow orbit. */
const IDLE_MS = 6000;
/** OrbitControls speed that works out to about 3°/s (6·speed deg/s). */
const AUTO_ROTATE_SPEED = 0.5;
/** The exploded stack is tall; allow the camera to pull back far enough. */
const MAX_DISTANCE = 90;

/**
 * Frames the building on mount and whenever the viewport or explode state
 * changes, then drifts the camera in a slow orbit after a spell of no input.
 * Any pointer or wheel input stops the orbit and restarts the idle timer; it
 * never runs under `prefers-reduced-motion`.
 */
export function CameraRig(): JSX.Element {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const gl = useThree((state) => state.gl);
  const exploded = useView((state) => state.exploded);
  const tourActive = useTour((state) => state.active);

  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [orbiting, setOrbiting] = useState(false);

  const framing = useMemo(
    () => frameFor(size.width / Math.max(1, size.height), exploded),
    [size.width, size.height, exploded],
  );

  // Reset the camera to the computed framing. Runs on mount, on resize and
  // when the joinery explodes, so the building always stays fully in frame.
  useEffect(() => {
    // The tour owns the camera while it runs; this re-frames on its end.
    if (tourActive) {
      return;
    }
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
  }, [camera, framing, tourActive]);

  const startIdleTimer = useCallback(() => {
    if (idleTimer.current !== null) {
      clearTimeout(idleTimer.current);
      idleTimer.current = null;
    }
    if (reducedMotion) {
      return;
    }
    idleTimer.current = setTimeout(() => setOrbiting(true), IDLE_MS);
  }, [reducedMotion]);

  const onUserInput = useCallback(() => {
    setOrbiting(false);
    startIdleTimer();
  }, [startIdleTimer]);

  // Track the preference live, and stop any orbit already in progress when it
  // turns on. Under reduced motion the camera never moves on its own, so the
  // screen-space part labels stay put between frames.
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      setReducedMotion(query.matches);
      if (query.matches) {
        setOrbiting(false);
      }
    };
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  // Stop the idle orbit as soon as the tour takes over; resume it after.
  useEffect(() => {
    if (tourActive) {
      if (idleTimer.current !== null) {
        clearTimeout(idleTimer.current);
        idleTimer.current = null;
      }
    } else {
      startIdleTimer();
    }
  }, [tourActive, startIdleTimer]);

  useEffect(() => {
    startIdleTimer();
    return () => {
      if (idleTimer.current !== null) {
        clearTimeout(idleTimer.current);
      }
    };
  }, [startIdleTimer]);

  // Wheel and pointer-down are the inputs OrbitControls may not surface as a
  // `start` event on every browser; listen for them directly as well.
  useEffect(() => {
    const element = gl.domElement;
    element.addEventListener("pointerdown", onUserInput);
    element.addEventListener("wheel", onUserInput, { passive: true });
    return () => {
      element.removeEventListener("pointerdown", onUserInput);
      element.removeEventListener("wheel", onUserInput);
    };
  }, [gl, onUserInput]);

  return (
    <>
      <Tour />
      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping
        enablePan={false}
        enabled={!tourActive}
        minPolarAngle={0.15}
        maxPolarAngle={Math.PI / 2 - 0.06}
        minDistance={9}
        maxDistance={MAX_DISTANCE}
        autoRotate={orbiting && !reducedMotion && !tourActive}
        autoRotateSpeed={AUTO_ROTATE_SPEED}
        onStart={onUserInput}
      />
    </>
  );
}
