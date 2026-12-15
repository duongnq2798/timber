"use client";

import { useState, type JSX } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { SCENE } from "@/lib/theme";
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
import { CameraRig } from "./CameraRig";

export { hasWebGL } from "@/ui/WebGLNotice";

/** Phones and tablets start on the low tier until the monitor says otherwise. */
function detectMobile(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  const coarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  return coarse || window.innerWidth < 768;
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
      camera={{ position: [17, 6, -17], fov: 42, near: 0.1, far: 200 }}
      onCreated={({ gl }) => {
        gl.toneMappingExposure = EXPOSURE;
      }}
    >
      <color attach="background" args={[SCENE.hazeWarm]} />
      <PerformanceMonitor
        onChange={({ fps }) => {
          const next = pickTier(fps, isMobile);
          setTier((current) => (current === next ? current : next));
        }}
        onDecline={() => setTier("low")}
      />
      <QualityContext.Provider value={tier}>
        <Lighting />
        <Ground />
        <Landscape />
        <ChuaMotCot />
        <Effects tier={tier} />
      </QualityContext.Provider>
      <CameraRig />
    </Canvas>
  );
}
