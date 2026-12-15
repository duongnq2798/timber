"use client";

import { useEffect, useMemo, useRef, type JSX } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";
import { GradientTexture, OrbitControls } from "@react-three/drei";
import { getBuilding, p } from "@/lib/data/load";
import { useView } from "@/lib/store";
import { getEra } from "@/lib/timeline";
import { PALETTE, SCENE } from "@/lib/theme";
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
          colors={[SCENE.skyHorizon, SCENE.skyZenith, PALETTE.haze]}
          size={512}
        />
      </meshBasicMaterial>
    </mesh>
  );
}

const LIGHTING_FADE_S = 0.6;

function Lighting(): JSX.Element {
  const eraId = useView((state) => state.eraId);
  const lighting = useView((state) => state.lighting);
  const preset = resolveLighting(eraId, lighting);
  const dusk = preset === "dusk";

  const hemisphere = useRef<THREE.HemisphereLight>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const reducedMotion = useRef(false);
  const initialized = useRef(false);

  useEffect(() => {
    reducedMotion.current =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const target = useMemo(
    () => ({
      hemisphere: dusk ? 0.35 : 0.7,
      ambient: dusk ? 0.25 : 0.4,
      sun: dusk ? 1.7 : 2.2,
      position: new THREE.Vector3(...(dusk ? [12, 5, 10] : [10, 16, 8])),
      color: new THREE.Color(dusk ? SCENE.sunDusk : SCENE.sunDay),
    }),
    [dusk],
  );

  // Crossfade the lights whenever the era changes. The first frame snaps to
  // the target so the scene does not start from three.js defaults.
  useFrame((_, delta) => {
    const hemisphereLight = hemisphere.current;
    const ambientLight = ambient.current;
    const sunLight = sun.current;
    if (hemisphereLight === null || ambientLight === null || sunLight === null) {
      return;
    }

    if (!initialized.current) {
      hemisphereLight.intensity = target.hemisphere;
      ambientLight.intensity = target.ambient;
      sunLight.intensity = target.sun;
      sunLight.position.copy(target.position);
      sunLight.color.copy(target.color);
      initialized.current = true;
      return;
    }

    const t = reducedMotion.current
      ? 1
      : Math.min(1, delta / LIGHTING_FADE_S);
    hemisphereLight.intensity = THREE.MathUtils.lerp(
      hemisphereLight.intensity,
      target.hemisphere,
      t,
    );
    ambientLight.intensity = THREE.MathUtils.lerp(
      ambientLight.intensity,
      target.ambient,
      t,
    );
    sunLight.intensity = THREE.MathUtils.lerp(
      sunLight.intensity,
      target.sun,
      t,
    );
    sunLight.position.lerp(target.position, t);
    sunLight.color.lerp(target.color, t);
  });

  return (
    <>
      <hemisphereLight ref={hemisphere} args={[PALETTE.haze, PALETTE.bank]} />
      <ambientLight ref={ambient} />
      <directionalLight
        ref={sun}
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
