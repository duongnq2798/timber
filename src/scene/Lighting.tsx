"use client";

import { useEffect, useMemo, useRef, type JSX } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import {
  AccumulativeShadows,
  Environment,
  Lightformer,
  RandomizedLight,
} from "@react-three/drei";
import { useView } from "@/lib/store";
import { getEra } from "@/lib/timeline";
import { PALETTE, SCENE } from "@/lib/theme";
import { SkyDome } from "./SkyDome";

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
 * Direction of the visible morning glow: lower and swung toward the hero
 * camera so the soft sun sits in the upper-right of the sky, while the key
 * light keeps its 25° elevation for the rim light.
 */
const SKY_GLOW = sunVector(292, 16);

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
  skyHorizon: string;
  skyZenith: string;
  shadowColor: string;
  shadowOpacity: number;
  keyColor: string;
  keyIntensity: number;
  fillColor: string;
  fillIntensity: number;
  groundColor: string;
  groundIntensity: number;
  horizonColor: string;
  horizonIntensity: number;
  frontColor: string;
  frontIntensity: number;
};

/**
 * Three lighting presets share one rig: a warm golden key, a cool sky fill and
 * a warm ground bounce. Only the values change between eras; the components
 * stay put so the crossfade in `useFrame` never remounts the scene.
 */
const PRESETS: Record<LightingPreset, Preset> = {
  day: {
    sunColor: SCENE.sunMorning,
    sunIntensity: 4.2,
    // Behind the pagoda from the hero camera: the low sun rims the đầu đao
    // and drops a warm glow into the sky above the roof.
    sunPosition: sunVector(258),
    ambientColor: SCENE.shadowTint,
    ambientIntensity: 0.45,
    hemisphereSky: SCENE.skyZenith,
    hemisphereGround: "#C9A46A",
    hemisphereIntensity: 0.85,
    fogColor: SCENE.hazeWarm,
    fogNear: 35,
    fogFar: 110,
    skyHorizon: SCENE.skyHorizon,
    skyZenith: SCENE.skyZenith,
    shadowColor: SCENE.shadowTint,
    shadowOpacity: 0.55,
    keyColor: SCENE.sunMorning,
    keyIntensity: 4.0,
    fillColor: SCENE.skyZenith,
    fillIntensity: 1.25,
    groundColor: "#D9B98A",
    groundIntensity: 0.6,
    horizonColor: SCENE.sunMorning,
    horizonIntensity: 1.5,
    frontColor: SCENE.skyZenith,
    frontIntensity: 1.1,
  },
  dusk: {
    sunColor: SCENE.sunDusk,
    sunIntensity: 3.0,
    sunPosition: sunVector(250, 8),
    ambientColor: "#4A5560",
    ambientIntensity: 0.35,
    hemisphereSky: "#6E7A86",
    hemisphereGround: PALETTE.earthDeep,
    hemisphereIntensity: 0.55,
    fogColor: "#C99B72",
    fogNear: 28,
    fogFar: 95,
    skyHorizon: "#F0B87A",
    skyZenith: "#7E8FA6",
    shadowColor: "#3A4450",
    shadowOpacity: 0.55,
    keyColor: SCENE.sunDusk,
    keyIntensity: 3.0,
    fillColor: "#7A8EA6",
    fillIntensity: 0.9,
    groundColor: PALETTE.earth,
    groundIntensity: 0.6,
    horizonColor: SCENE.sunDusk,
    horizonIntensity: 1.2,
    frontColor: "#7A8EA6",
    frontIntensity: 0.8,
  },
  night: {
    sunColor: "#AFC3D8",
    sunIntensity: 0.6,
    sunPosition: sunVector(120, 38),
    ambientColor: "#2A3540",
    ambientIntensity: 0.25,
    hemisphereSky: "#26323E",
    hemisphereGround: "#141A1C",
    hemisphereIntensity: 0.35,
    fogColor: "#1B232B",
    fogNear: 24,
    fogFar: 90,
    skyHorizon: "#26323E",
    skyZenith: "#101A26",
    shadowColor: "#101820",
    shadowOpacity: 0.5,
    keyColor: "#8FA6C0",
    keyIntensity: 0.9,
    fillColor: "#2E4256",
    fillIntensity: 0.7,
    groundColor: "#26323A",
    groundIntensity: 0.4,
    horizonColor: "#2E4256",
    horizonIntensity: 0.2,
    frontColor: "#2E4256",
    frontIntensity: 0.5,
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
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={18}
        shadow-camera-bottom={-6}
        shadow-camera-near={0.5}
        shadow-camera-far={80}
        shadow-bias={-0.0005}
      />

      {/* Cool camera-side fill: lifts the shadowed stone and stair to grey. */}
      <directionalLight
        position={[16, 9, -16]}
        intensity={0.7}
        color={SCENE.skyZenith}
      />

      {/* Image-based fill from procedural light formers — no file is loaded. */}
      <Environment key={`env-${preset}`} resolution={128} frames={1}>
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
        {/* A broad warm horizon band so the water reflects a golden sky. */}
        <Lightformer
          form="rect"
          intensity={settings.horizonIntensity}
          color={settings.horizonColor}
          position={[
            settings.sunPosition[0] * 0.5,
            2,
            settings.sunPosition[2] * 0.5,
          ]}
          scale={[40, 8, 1]}
          target={[0, 0, 0]}
        />
        {/* Cool fill from the camera side, so shadowed stone reads grey. */}
        <Lightformer
          form="rect"
          intensity={settings.frontIntensity}
          color={settings.frontColor}
          position={[16, 9, -16]}
          scale={[18, 10, 1]}
          target={[0, 0, 0]}
        />
      </Environment>

      {/* Warm-horizon / cool-zenith sky with a soft sun glow. */}
      <SkyDome
        sunPosition={settings.sunPosition}
        glowPosition={preset === "day" ? SKY_GLOW : settings.sunPosition}
        horizon={settings.skyHorizon}
        zenith={settings.skyZenith}
        sunColor={settings.sunColor}
      />
      <fog ref={fog} attach="fog" args={[SCENE.hazeWarm, 35, 110]} />

      {/* Soft contact shadows accumulated once per lighting preset, then frozen. */}
      <AccumulativeShadows
        key={`shadows-${preset}`}
        temporal
        frames={40}
        alphaTest={0.85}
        opacity={settings.shadowOpacity}
        scale={50}
        resolution={512}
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
          mapSize={256}
        />
      </AccumulativeShadows>
    </>
  );
}
