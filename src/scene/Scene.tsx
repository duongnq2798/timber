"use client";

import { useState, type JSX } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, PerformanceMonitor } from "@react-three/drei";
import { getBuilding, p } from "@/lib/data/load";
import { PALETTE } from "@/lib/theme";
import { ChuaMotCot } from "./ChuaMotCot";
import { Effects } from "./Effects";
import { Lighting } from "./Lighting";
import {
  LOW_TIER_MAX_DPR,
  QualityContext,
  pickTier,
  type Tier,
} from "./quality";
import { Landscape } from "./Landscape";

export { hasWebGL } from "@/ui/WebGLNotice";

/** Phones and tablets start on the low tier until the monitor says otherwise. */
function detectMobile(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  const coarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  return coarse || window.innerWidth < 768;
}

function Lawn(): JSX.Element {
  const inner = p(getBuilding(), "pond.side") / 2 + 0.6;

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} receiveShadow>
      <ringGeometry args={[inner, 80, 96, 1]} />
      <meshStandardMaterial color={PALETTE.riceYoung} roughness={1} />
    </mesh>
  );
}

/**
 * The full viewport scene: a perspective camera on the stair side, the "Nắng
 * sớm" morning light, the accumulated soft shadows, the post grade and a lawn
 * ring that fades into the warm haze. A performance monitor drops the scene to
 * the low tier when the frame rate falls below 40 fps.
 */
export function Scene(): JSX.Element {
  const [isMobile] = useState(detectMobile);
  const [tier, setTier] = useState<Tier>(() => pickTier(60, isMobile));
  const maxDpr = tier === "low" ? LOW_TIER_MAX_DPR : 2;

  return (
    <Canvas
      shadows
      dpr={[1, maxDpr]}
      gl={{ antialias: false, powerPreference: "high-performance" }}
      camera={{ position: [14, 8, -14], fov: 42, near: 0.1, far: 200 }}
    >
      <color attach="background" args={[PALETTE.haze]} />
      <PerformanceMonitor
        onChange={({ fps }) => {
          const next = pickTier(fps, isMobile);
          setTier((current) => (current === next ? current : next));
        }}
      />
      <QualityContext.Provider value={tier}>
        <Lighting />
        <Lawn />
        <Landscape />
        <ChuaMotCot />
        <Effects tier={tier} />
      </QualityContext.Provider>
      <OrbitControls
        target={[0, 5, 0]}
        minPolarAngle={0.15}
        maxPolarAngle={Math.PI / 2 - 0.06}
        minDistance={9}
        maxDistance={44}
        enablePan={false}
      />
    </Canvas>
  );
}
