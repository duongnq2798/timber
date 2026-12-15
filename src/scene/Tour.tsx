"use client";

/*
 * The tour drives the live camera and OrbitControls target imperatively; that
 * is the intended R3F/three.js API, which the React Compiler's immutability
 * rule does not model.
 */
/* eslint-disable react-hooks/immutability */

import { useEffect, useRef, type JSX } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import {
  TOUR_STOPS,
  effectiveFlightMs,
  stopPoseForViewport,
  tourFrameAction,
  useTour,
} from "@/lib/tour";

function easeInOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped < 0.5
    ? 4 * clamped ** 3
    : 1 - (-2 * clamped + 2) ** 3 / 2;
}

type ControlsWithTarget = { target: THREE.Vector3 };

/**
 * Animates the camera along the tour script: each stop flies from the current
 * pose over its flight time, then holds (with an optional slow push-in). The
 * store owns the stop index and cues; this component only moves the camera.
 */
export function Tour(): JSX.Element | null {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const controls = useThree(
    (state) => state.controls,
  ) as unknown as ControlsWithTarget | null;

  const active = useTour((state) => state.active);
  const playing = useTour((state) => state.playing);
  const index = useTour((state) => state.index);
  const transition = useTour((state) => state.transition);

  const reducedMotion = useRef(false);
  const elapsed = useRef(0);
  const fromPos = useRef(new THREE.Vector3());
  const fromTarget = useRef(new THREE.Vector3());
  const toPos = useRef(new THREE.Vector3());
  const toTarget = useRef(new THREE.Vector3());
  const flightMs = useRef(0);
  const holdMs = useRef(0);
  const pushIn = useRef(0);
  // A navigation made while paused still flies; a plain pause freezes.
  const forceFlight = useRef(false);
  const scratch = useRef(new THREE.Vector3());
  const scratchTarget = useRef(new THREE.Vector3());

  // Track the preference live, like CameraRig: a visitor can change it while
  // the page is open, and the next flight should honour it.
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = (): void => {
      reducedMotion.current = query.matches;
    };
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  // Start a flight whenever the tour starts or the stop changes.
  useEffect(() => {
    if (!active) {
      return;
    }
    const stop = TOUR_STOPS[index];
    const pose = stopPoseForViewport(stop.id, size.width, size.height);

    fromPos.current.copy(camera.position);
    if (controls !== null) {
      fromTarget.current.copy(controls.target);
    } else {
      camera.getWorldDirection(scratch.current);
      fromTarget.current
        .copy(camera.position)
        .addScaledVector(scratch.current, 10);
    }
    toPos.current.set(...pose.position);
    toTarget.current.set(...pose.target);
    flightMs.current = effectiveFlightMs(stop, reducedMotion.current);
    holdMs.current = stop.holdMs;
    pushIn.current = stop.pushIn ?? 0;
    elapsed.current = 0;
    // A stop chosen while paused must still fly there; reduced motion cuts.
    forceFlight.current =
      flightMs.current > 0 && !useTour.getState().playing;

    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }

    if (flightMs.current === 0) {
      camera.position.copy(toPos.current);
      camera.lookAt(toTarget.current);
      if (controls !== null) {
        controls.target.copy(toTarget.current);
      }
    }
  }, [
    active,
    index,
    transition,
    size.width,
    size.height,
    camera,
    controls,
  ]);

  useFrame((_, delta) => {
    if (!active) {
      return;
    }
    // Freeze a plain pause, but let a navigation made while paused fly.
    if (!playing && !forceFlight.current) {
      return;
    }
    elapsed.current += delta * 1000;

    const action = tourFrameAction({
      active,
      playing,
      forceFlight: forceFlight.current,
      elapsedMs: elapsed.current,
      flightMs: flightMs.current,
      holdMs: holdMs.current,
    });
    if (action === "idle") {
      return;
    }

    const flight = flightMs.current;
    const hold = Math.max(1, holdMs.current);

    if (action === "fly") {
      const t = easeInOutCubic(elapsed.current / flight);
      scratch.current.lerpVectors(fromPos.current, toPos.current, t);
      scratchTarget.current.lerpVectors(fromTarget.current, toTarget.current, t);
    } else {
      // The forced flight is over; the pause holds at the destination.
      forceFlight.current = false;
      if (!playing) {
        scratch.current.copy(toPos.current);
        scratchTarget.current.copy(toTarget.current);
      } else {
        const holdT = Math.min(1, (elapsed.current - flight) / hold);
        scratch.current.copy(toPos.current);
        // A slow push-in during the hold keeps the arrival shot alive.
        if (pushIn.current > 0) {
          scratch.current.lerp(toTarget.current, pushIn.current * holdT);
        }
        scratchTarget.current.copy(toTarget.current);

        if (action === "advance") {
          useTour.getState().next();
          return;
        }
      }
    }

    camera.position.copy(scratch.current);
    camera.lookAt(scratchTarget.current);
    if (controls !== null) {
      controls.target.copy(scratchTarget.current);
    }
  });

  return null;
}
