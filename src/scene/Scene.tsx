"use client";

import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
} from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { PerformanceMonitor, Stats } from "@react-three/drei";
import { useTimber } from "@/lib/store";
import { parseFinish, parseShot, shotState, type ShotName } from "@/lib/shot";
import type { FinishMode } from "@/lib/store";
import { ChuaMotCot } from "./ChuaMotCot";
import { LookdevScene } from "./LookdevScene";
import { Lighting, STUDIO_BACKGROUND, TONE_MAPPING_EXPOSURE } from "./Lighting";
import { maxDpr, pickTier, type Tier } from "./quality";
import { Ground } from "./Ground";
import { CameraRig } from "./CameraRig";
import { heritageTexturesPending } from "@/geometry/heritageMaterials";
import {
  heritageDecorRendered,
  monumentHasHeritageDecor,
} from "@/geometry/heritageDecor";

export { hasWebGL } from "@/ui/WebGLNotice";

/*
 * The renderer's shadow map is a live three.js object that R3F hands to the
 * render loop; flipping `needsUpdate` imperatively is the intended API. The
 * React Compiler's immutability rule does not model that, so it is disabled.
 */
/* eslint-disable react-hooks/immutability */

/**
 * The shadow map is baked once and frozen (`shadowMap.autoUpdate = false`).
 * It is re-requested whenever `buildPlaying` is true or `buildProgress` or
 * `explodeT` changes, so the shadows never freeze mid-animation.
 */
function ShadowUpdater(): null {
  const gl = useThree((state) => state.gl);
  const buildPlaying = useTimber((state) => state.buildPlaying);
  const buildProgress = useTimber((state) => state.buildProgress);
  const explodeT = useTimber((state) => state.explodeT);
  const shading = useTimber((state) => state.shading);
  const finish = useTimber((state) => state.finish);
  const monumentId = useTimber((state) => state.monumentId);

  useLayoutEffect(() => {
    gl.shadowMap.needsUpdate = true;
  }, [gl, buildPlaying, buildProgress, explodeT, shading, finish, monumentId]);

  useFrame(() => {
    if (useTimber.getState().buildPlaying) {
      gl.shadowMap.needsUpdate = true;
    }
  });

  return null;
}

/** Development-only frame counter, enabled with `?stats` on the page URL. */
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
 * Applies the deterministic capture contract: `?shot=` forces a fixed state
 * and, once the scene has rendered a few frames, exposes the read-only
 * `window.__timberShotReady` flag. `?finish=` picks the finish tab, on its
 * own or on top of the shot's state.
 */
function ShotController({
  shot,
  finish,
}: {
  shot: ShotName | null;
  finish: FinishMode | null;
}): null {
  const frames = useRef(0);

  useEffect(() => {
    if (shot === null) {
      if (finish !== null) {
        useTimber.setState({ finish });
      }
      return;
    }
    window.__timberShotReady = false;
    window.__timberDecorReady = false;
    useTimber.setState(
      finish === null ? shotState(shot) : { ...shotState(shot), finish },
    );
  }, [shot, finish]);

  useFrame(() => {
    if (
      shot === null ||
      window.__timberShotReady === true ||
      window.__timberModelsReady !== true ||
      heritageTexturesPending() > 0
    ) {
      return;
    }
    const { finish: active, shading, monumentId } = useTimber.getState();
    const needsDecor =
      shot !== "lookdev" &&
      heritageDecorRendered(active, shading) &&
      monumentHasHeritageDecor(monumentId);
    if (needsDecor && window.__timberDecorReady !== true) {
      return;
    }
    frames.current += 1;
    if (frames.current >= 8) {
      window.__timberShotReady = true;
    }
  });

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
 * Full-bleed Light Studio viewport: warm paper background, a transparent
 * shadow-catcher floor, one crisp directional sun, the procedural pagoda and
 * the camera rig. A performance monitor drops the DPR on slow devices.
 */
export function Scene({
  topInsetPx = 0,
  bottomInsetPx = 0,
}: {
  topInsetPx?: number;
  bottomInsetPx?: number;
}): JSX.Element {
  const [isMobile] = useState(detectMobile);
  const [tier, setTier] = useState<Tier>(() => pickTier(60, isMobile));
  const [shot] = useState<ShotName | null>(() =>
    typeof window === "undefined" ? null : parseShot(window.location.search),
  );
  const [finishParam] = useState<FinishMode | null>(() =>
    typeof window === "undefined" ? null : parseFinish(window.location.search),
  );
  const selectPart = useTimber((state) => state.selectPart);
  const monumentId = useTimber((state) => state.monumentId);

  return (
    <Canvas
      shadows="percentage"
      dpr={[1, maxDpr(tier)]}
      gl={{
        antialias: true,
        powerPreference: "high-performance",
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: TONE_MAPPING_EXPOSURE,
        outputColorSpace: THREE.SRGBColorSpace,
      }}
      camera={{ position: [17, 6, -17], fov: 42, near: 0.1, far: 600 }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = TONE_MAPPING_EXPOSURE;
        gl.outputColorSpace = THREE.SRGBColorSpace;
        gl.shadowMap.type = THREE.PCFShadowMap;
        gl.shadowMap.autoUpdate = false;
        gl.shadowMap.needsUpdate = true;
      }}
      onPointerMissed={() => selectPart(null)}
    >
      <color attach="background" args={[STUDIO_BACKGROUND]} />
      <PerformanceMonitor
        onChange={({ fps }) => {
          const next = pickTier(fps, isMobile);
          setTier((current) => (current === next ? current : next));
        }}
      />
      <DevStats />
      <Lighting />
      {shot === "lookdev" ? null : <Ground />}
      <Suspense fallback={null}>
        {shot === "lookdev" ? <LookdevScene /> : <ChuaMotCot key={monumentId} />}
      </Suspense>
      <ShadowUpdater />
      <ShotController shot={shot} finish={finishParam} />
      <CameraRig
        shot={shot}
        topInsetPx={topInsetPx}
        bottomInsetPx={bottomInsetPx}
      />
    </Canvas>
  );
}
