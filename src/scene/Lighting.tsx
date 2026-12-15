"use client";

import { useEffect, useMemo, useRef, type JSX } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import {
  AccumulativeShadows,
  Environment,
  Lightformer,
  RandomizedLight,
  Sky,
} from "@react-three/drei";
import { useView } from "@/lib/store";
import { getEra } from "@/lib/timeline";
import { PALETTE, SCENE } from "@/lib/theme";

export type LightingPreset = "day" | "dusk" | "night";

/**
 * The morning key sits at 25° elevation so the stair side faces the camera and
 * the đầu đao catch a rim light, as the "Nắng sớm" colour script asks.
 */
export const SUN_ELEVATION_DEG = 25;

/**
 * Direction from the origin to the sun, built from an azimuth and elevation in
 * degrees. Azimuth 0° looks down +z; 90° down +x. The default distance is far
 * enough that the directional light's rays are effectively parallel.
 */
export function sunVector(
  azimuthDeg: number,
  elevationDeg: number = SUN_ELEVATION_DEG,
  distance = 40,
): [number, number, number] {
  const elevation = THREE.MathUtils.degToRad(elevationDeg);
  const azimuth = THREE.MathUtils.degToRad(azimuthDeg);
  const horizontal = Math.cos(elevation) * distance;
  return [
    Math.sin(azimuth) * horizontal,
    Math.sin(elevation) * distance,
    Math.cos(azimuth) * horizontal,
  ];
}

/**
 * Today uses the store's toggle; any other era uses its own recorded light.
 * `dawn` shares the morning day preset, `night` keeps its own darker one.
 */
export function resolveLighting(
  eraId: string,
  lighting: "day" | "dusk",
): LightingPreset {
  if (eraId === "today") {
    return lighting;
  }
  const era = getEra(eraId);
  if (era.scene.lighting === "night") {
    return "night";
  }
  return era.scene.lighting === "dusk" ? "dusk" : "day";
}

type SkyParams = {
  turbidity: number;
  rayleigh: number;
  mieCoefficient: number;
  mieDirectionalG: number;
};

type Preset = {
  sunColor: string;
  sunIntensity: number;
  sunPosition: [number, number, number];
  ambientColor: string;
  ambientIntensity: number;
  hemisphereSky: string;
  hemisphereGround: string;
  hemisphereIntensity: number;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  sky: SkyParams;
  shadowColor: string;
  shadowOpacity: number;
  keyColor: string;
  keyIntensity: number;
  fillColor: string;
  fillIntensity: number;
  groundColor: string;
  groundIntensity: number;
};

/**
 * Three lighting presets share one rig: a warm key, a cool sky fill and a warm
 * ground bounce. Only the values change between eras; the components stay put
 * so the crossfade in `useFrame` never remounts the scene.
 */
const PRESETS: Record<LightingPreset, Preset> = {
  day: {
    sunColor: SCENE.sunMorning,
    sunIntensity: 3.0,
    sunPosition: sunVector(200),
    ambientColor: SCENE.shadowTint,
    ambientIntensity: 0.35,
    hemisphereSky: SCENE.shadowTint,
    hemisphereGround: PALETTE.bank,
    hemisphereIntensity: 0.55,
    fogColor: SCENE.hazeWarm,
    fogNear: 26,
    fogFar: 78,
    sky: {
      turbidity: 9,
      rayleigh: 2.4,
      mieCoefficient: 0.02,
      mieDirectionalG: 0.9,
    },
    shadowColor: SCENE.shadowTint,
    shadowOpacity: 0.62,
    keyColor: SCENE.sunMorning,
    keyIntensity: 3.2,
    fillColor: "#BCD4D8",
    fillIntensity: 0.8,
    groundColor: SCENE.hazeWarm,
    groundIntensity: 0.5,
  },
  dusk: {
    sunColor: SCENE.sunDusk,
    sunIntensity: 2.4,
    sunPosition: sunVector(250, 8),
    ambientColor: "#3E4A55",
    ambientIntensity: 0.4,
    hemisphereSky: "#6E7A86",
    hemisphereGround: PALETTE.earthDeep,
    hemisphereIntensity: 0.5,
    fogColor: "#C99B72",
    fogNear: 22,
    fogFar: 70,
    sky: {
      turbidity: 14,
      rayleigh: 3,
      mieCoefficient: 0.03,
      mieDirectionalG: 0.95,
    },
    shadowColor: "#3A4450",
    shadowOpacity: 0.55,
    keyColor: SCENE.sunDusk,
    keyIntensity: 2.8,
    fillColor: "#7A8EA6",
    fillIntensity: 0.9,
    groundColor: PALETTE.earth,
    groundIntensity: 0.6,
  },
  night: {
    sunColor: "#AFC3D8",
    sunIntensity: 0.5,
    sunPosition: sunVector(120, 38),
    ambientColor: "#2A3540",
    ambientIntensity: 0.22,
    hemisphereSky: "#26323E",
    hemisphereGround: "#141A1C",
    hemisphereIntensity: 0.3,
    fogColor: "#1B232B",
    fogNear: 18,
    fogFar: 60,
    sky: {
      turbidity: 2,
      rayleigh: 0.6,
      mieCoefficient: 0.005,
      mieDirectionalG: 0.6,
    },
    shadowColor: "#101820",
    shadowOpacity: 0.5,
    keyColor: "#8FA6C0",
    keyIntensity: 0.8,
    fillColor: "#2E4256",
    fillIntensity: 0.6,
    groundColor: "#26323A",
    groundIntensity: 0.4,
  },
};

const LIGHTING_FADE_S = 0.6;

function scaleVector(
  [x, y, z]: [number, number, number],
  scale: number,
): [number, number, number] {
  return [x * scale, y * scale, z * scale];
}

/**
 * Sun, sky, image-based fill and accumulated soft shadows. The direct light,
 * ambient and hemisphere intensities crossfade between presets; the sky and
 * light-former colours follow the preset immediately.
 */
export function Lighting(): JSX.Element {
  const eraId = useView((state) => state.eraId);
  const lighting = useView((state) => state.lighting);
  const preset = resolveLighting(eraId, lighting);
  const settings = PRESETS[preset];

  const sun = useRef<THREE.DirectionalLight>(null);
  const hemisphere = useRef<THREE.HemisphereLight>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const fog = useRef<THREE.Fog>(null);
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
      sunColor: new THREE.Color(settings.sunColor),
      sunIntensity: settings.sunIntensity,
      sunPosition: new THREE.Vector3(...settings.sunPosition),
      ambientColor: new THREE.Color(settings.ambientColor),
      ambientIntensity: settings.ambientIntensity,
      hemisphereSky: new THREE.Color(settings.hemisphereSky),
      hemisphereGround: new THREE.Color(settings.hemisphereGround),
      hemisphereIntensity: settings.hemisphereIntensity,
      fogColor: new THREE.Color(settings.fogColor),
      fogNear: settings.fogNear,
      fogFar: settings.fogFar,
    }),
    [settings],
  );

  // Crossfade the lights whenever the era changes. The first frame snaps to
  // the target so the scene does not start from three.js defaults.
  useFrame((_, delta) => {
    const sunLight = sun.current;
    const hemisphereLight = hemisphere.current;
    const ambientLight = ambient.current;
    if (sunLight === null || hemisphereLight === null || ambientLight === null) {
      return;
    }

    const fogLayer = fog.current;
    const t = reducedMotion.current ? 1 : Math.min(1, delta / LIGHTING_FADE_S);

    if (!initialized.current) {
      sunLight.intensity = target.sunIntensity;
      sunLight.position.copy(target.sunPosition);
      sunLight.color.copy(target.sunColor);
      hemisphereLight.intensity = target.hemisphereIntensity;
      hemisphereLight.color.copy(target.hemisphereSky);
      hemisphereLight.groundColor.copy(target.hemisphereGround);
      ambientLight.intensity = target.ambientIntensity;
      ambientLight.color.copy(target.ambientColor);
      if (fogLayer !== null) {
        fogLayer.color.copy(target.fogColor);
        fogLayer.near = target.fogNear;
        fogLayer.far = target.fogFar;
      }
      initialized.current = true;
      return;
    }

    sunLight.intensity = THREE.MathUtils.lerp(
      sunLight.intensity,
      target.sunIntensity,
      t,
    );
    sunLight.position.lerp(target.sunPosition, t);
    sunLight.color.lerp(target.sunColor, t);
    hemisphereLight.intensity = THREE.MathUtils.lerp(
      hemisphereLight.intensity,
      target.hemisphereIntensity,
      t,
    );
    hemisphereLight.color.lerp(target.hemisphereSky, t);
    hemisphereLight.groundColor.lerp(target.hemisphereGround, t);
    ambientLight.intensity = THREE.MathUtils.lerp(
      ambientLight.intensity,
      target.ambientIntensity,
      t,
    );
    ambientLight.color.lerp(target.ambientColor, t);
    if (fogLayer !== null) {
      fogLayer.color.lerp(target.fogColor, t);
      fogLayer.near = THREE.MathUtils.lerp(fogLayer.near, target.fogNear, t);
      fogLayer.far = THREE.MathUtils.lerp(fogLayer.far, target.fogFar, t);
    }
  });

  return (
    <>
      <hemisphereLight ref={hemisphere} args={[PALETTE.haze, PALETTE.bank]} />
      <ambientLight ref={ambient} />

      {/* Golden key: low morning sun on the stair side. */}
      <directionalLight
        ref={sun}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={18}
        shadow-camera-bottom={-6}
        shadow-camera-near={0.5}
        shadow-camera-far={80}
        shadow-bias={-0.0005}
      />

      {/* Image-based fill from procedural light formers — no file is loaded. */}
      <Environment key={preset} resolution={128} frames={1}>
        <Lightformer
          form="rect"
          intensity={settings.keyIntensity}
          color={settings.keyColor}
          position={scaleVector(settings.sunPosition, 0.25)}
          scale={[14, 9, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={settings.fillIntensity}
          color={settings.fillColor}
          position={[-12, 7, 10]}
          scale={[16, 10, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="ring"
          intensity={settings.groundIntensity}
          color={settings.groundColor}
          position={[0, -9, 0]}
          scale={12}
          target={[0, 0, 0]}
        />
      </Environment>

      {/* Hazy morning sky that the warm fog blends the distance into. */}
      <Sky
        distance={4500}
        sunPosition={settings.sunPosition}
        turbidity={settings.sky.turbidity}
        rayleigh={settings.sky.rayleigh}
        mieCoefficient={settings.sky.mieCoefficient}
        mieDirectionalG={settings.sky.mieDirectionalG}
      />
      <fog ref={fog} attach="fog" args={[SCENE.hazeWarm, 26, 78]} />

      {/* Soft contact shadows accumulated once per lighting preset. */}
      <AccumulativeShadows
        key={preset}
        temporal
        frames={60}
        alphaTest={0.85}
        opacity={settings.shadowOpacity}
        scale={50}
        resolution={1024}
        color={settings.shadowColor}
        position={[0, 0.02, 0]}
      >
        <RandomizedLight
          amount={8}
          radius={4}
          ambient={0.5}
          intensity={1}
          position={settings.sunPosition}
          bias={0.001}
          mapSize={512}
        />
      </AccumulativeShadows>
    </>
  );
}
