"use client";

import { useEffect, useLayoutEffect, useRef, useState, type JSX } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { PerformanceMonitor, Stats } from "@react-three/drei";
import { SCENE } from "@/lib/theme";
import { useView } from "@/lib/store";
import { ChuaMotCot } from "./ChuaMotCot";
import { Effects, EXPOSURE } from "./Effects";
import { Lighting } from "./Lighting";
import {
  QualityContext,
  maxDpr,
  pickTier,
  type Tier,
} from "./quality";
import { Landscape } from "./Landscape";
import { Ground } from "./Ground";
import { Lanterns } from "./Lanterns";
import { CameraRig } from "./CameraRig";

export { hasWebGL } from "@/ui/WebGLNotice";

/*
 * The renderer's shadow map is a live three.js object that R3F hands to the
 * render loop; flipping `needsUpdate` imperatively is the intended API. The
 * React Compiler's immutability rule does not model that, so it is disabled.
 */
/* eslint-disable react-hooks/immutability */

/**
 * The scene is static between era/explode/tier changes, so the shadow map is
 * baked once and then frozen; this requests a single re-render of it when one
 * of those actually changes.
 */
function ShadowUpdater({ tier }: { tier: Tier }): null {
  const gl = useThree((state) => state.gl);
  const exploded = useView((state) => state.exploded);
  const eraId = useView((state) => state.eraId);
  // The accumulated contact shadows need fresh shadow maps while they bake;
  // after that the map is frozen until the next change.
  const warmup = useRef(60);

  useLayoutEffect(() => {
    warmup.current = 60;
    gl.shadowMap.needsUpdate = true;
  }, [gl, exploded, eraId, tier]);

  useFrame(() => {
    if (warmup.current > 0) {
      gl.shadowMap.needsUpdate = true;
      warmup.current -= 1;
    }
  });

  return null;
}

/**
 * Dev-only probe: after the scene settles, log how many meshes are actually
 * drawn so the static-merge work can be verified against the draw-call budget.
 */
function PerfProbe(): null {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") {
      return;
    }
    const timer = setTimeout(() => {
      let meshes = 0;
      let instanced = 0;
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh && object.visible) {
          if ((object as THREE.InstancedMesh).isInstancedMesh) {
            instanced += 1;
          } else {
            meshes += 1;
          }
        }
      });
      // The main pass draws one call per visible mesh/instanced mesh; the
      // composer's later passes add a handful more.
      const sceneDrawCalls = meshes + instanced;
      console.info(
        `[perf] visible meshes=${meshes} instanced=${instanced} ` +
          `sceneDrawCalls≈${sceneDrawCalls} lastPass=${gl.info.render.calls}`,
      );
    }, 8000);
    return () => clearTimeout(timer);
  }, [gl, scene]);

  return null;
}

/** Phones and tablets start on the low tier until the monitor says otherwise. */
function detectMobile(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  const coarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  return coarse || window.innerWidth < 768;
}

/**
 * Development-only frame counter, enabled with `?stats` on the page URL. It is
 * compiled out of production builds so the perf overlay never ships.
 */
function DevStats(): JSX.Element | null {
  if (process.env.NODE_ENV !== "development") {
    return null;
  }
  const enabled =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("stats");
  return enabled ? <Stats /> : null;
}

/**
 * The full viewport scene: a low three-quarter hero camera on the stair side,
 * the "Nắng sớm" morning light, the baked soft shadows, the post grade, the
 * unbroken lawn with its red-earth path, and the landscape fading into the
 * warm haze. A performance monitor drops the scene to the low tier when the
 * frame rate falls below 40 fps.
 */
export function Scene(): JSX.Element {
  const [isMobile] = useState(detectMobile);
  const [tier, setTier] = useState<Tier>(() => pickTier(60, isMobile));

  return (
    <Canvas
      shadows
      dpr={[1, maxDpr(tier)]}
      gl={{ antialias: false, powerPreference: "high-performance" }}
      // Far plane must clear the 400 m sky shell so the dome, moon and stars
      // are not clipped (they were sitting outside the old 200 m far plane).
      camera={{ position: [17, 6, -17], fov: 42, near: 0.1, far: 600 }}
      onCreated={({ gl }) => {
        gl.toneMappingExposure = EXPOSURE;
        // Bake the static shadow map once; ShadowUpdater re-requests it only
        // when the explode state, era or tier changes.
        gl.shadowMap.autoUpdate = false;
        gl.shadowMap.needsUpdate = true;
      }}
    >
      <color attach="background" args={[SCENE.fog]} />
      <PerformanceMonitor
        onChange={({ fps }) => {
          const next = pickTier(fps, isMobile);
          setTier((current) => (current === next ? current : next));
        }}
        onDecline={() => setTier("low")}
      />
      <DevStats />
      <QualityContext.Provider value={tier}>
        <Lighting />
        <Ground />
        <Landscape />
        <ChuaMotCot />
        <Lanterns />
        <ShadowUpdater tier={tier} />
        <PerfProbe />
        <Effects tier={tier} />
      </QualityContext.Provider>
      <CameraRig />
    </Canvas>
  );
}
