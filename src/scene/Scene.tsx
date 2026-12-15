"use client";

import type { JSX } from "react";
import * as THREE from "three";
import { Canvas } from "@react-three/fiber";
import { GradientTexture, OrbitControls } from "@react-three/drei";
import { getBuilding, p } from "@/lib/data/load";
import { useView } from "@/lib/store";
import { getEra } from "@/lib/timeline";
import { PALETTE } from "@/lib/theme";
import { ChuaMotCot } from "./ChuaMotCot";

export { hasWebGL } from "@/ui/WebGLNotice";

type LightingPreset = "day" | "dusk";

/** Today uses the store's toggle; any other era uses its own recorded light. */
function resolveLighting(
  eraId: string,
  lighting: "day" | "dusk",
): LightingPreset {
  if (eraId === "today") {
    return lighting;
  }
  const era = getEra(eraId);
  return era.scene.lighting === "dusk" || era.scene.lighting === "night"
    ? "dusk"
    : "day";
}

const HORIZON = "#DCE3D0";
const HORIZON_GREEN = "#C9D6BD";

function Sky(): JSX.Element {
  return (
    <mesh scale={120} renderOrder={-1}>
      <sphereGeometry args={[1, 32, 16]} />
      <meshBasicMaterial
        side={THREE.BackSide}
        fog={false}
        depthWrite={false}
        toneMapped={false}
      >
        <GradientTexture
          stops={[0, 0.5, 1]}
          colors={[HORIZON_GREEN, HORIZON, PALETTE.haze]}
          size={512}
        />
      </meshBasicMaterial>
    </mesh>
  );
}

function Lighting(): JSX.Element {
  const eraId = useView((state) => state.eraId);
  const lighting = useView((state) => state.lighting);
  const preset = resolveLighting(eraId, lighting);
  const dusk = preset === "dusk";

  return (
    <>
      <hemisphereLight
        args={[PALETTE.haze, PALETTE.bank, dusk ? 0.35 : 0.7]}
      />
      <ambientLight intensity={dusk ? 0.25 : 0.4} />
      <directionalLight
        position={dusk ? [12, 5, 10] : [10, 16, 8]}
        color={dusk ? "#FFB86B" : "#FFF3D6"}
        intensity={dusk ? 1.7 : 2.2}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={18}
        shadow-camera-bottom={-6}
        shadow-camera-near={0.5}
        shadow-camera-far={60}
        shadow-bias={-0.0005}
      />
      <fog attach="fog" args={[PALETTE.haze, 22, 60]} />
    </>
  );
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
 * The full viewport scene: a perspective camera on the stair side, soft hazy
 * daylight, a lawn ring that fades into the fog, and the assembled building.
 */
export function Scene(): JSX.Element {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      gl={{ antialias: true }}
      camera={{ position: [14, 8, -14], fov: 42, near: 0.1, far: 200 }}
    >
      <color attach="background" args={[PALETTE.haze]} />
      <Sky />
      <Lighting />
      <Lawn />
      <ChuaMotCot />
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
