"use client";

import { useEffect, useMemo, useRef, type JSX } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { useView } from "@/lib/store";
import { PALETTE, SCENE } from "@/lib/theme";
import { SkyDome } from "./SkyDome";

export type LightingPreset = "demRam" | "day" | "dusk" | "night";

/** Elevation of the key light in the legacy daylight presets. */
export const SUN_ELEVATION_DEG = 25;
/**
 * The moonlight direction is high and to the left (brief V5); the visible
 * disc sits lower so it actually reads in the hero frame.
 */
export const MOON_ELEVATION_DEG = 35;
export const MOON_DISC_ELEVATION_DEG = 15;
export const MOON_AZIMUTH_DEG = 295;

/**
 * Direction from the origin to a light, built from an azimuth and elevation in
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
 * The đêm rằm direction is the default for every era now; the old daylight
 * presets are kept in code (and can be restored by the timeline later).
 */
export function resolveLighting(
  eraId: string,
  lighting: "day" | "dusk",
): LightingPreset {
  // Every era now renders the đêm rằm stage; the old presets stay in code.
  void eraId;
  void lighting;
  return "demRam";
}

type PointLightSpec = {
  position: [number, number, number];
  color: string;
  intensity: number;
  distance: number;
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
  /** Warm point light under the camera-side eave (đêm rằm only). */
  eaveLight?: PointLightSpec;
  /** Warm point light inside the pavilion (đêm rằm only). */
  interiorLight?: PointLightSpec;
  /** Sky glow colour (đêm rằm only). */
  glowColor?: string;
};

/**
 * The night rig shares the directional/ambient/hemisphere/fog slots with the
 * legacy presets so the crossfade never remounts. The old daylight presets
 * stay here for reference.
 */
const PRESETS: Record<LightingPreset, Preset> = {
  demRam: {
    // The moon is the only shadow caster: cool, ~0.6, high behind the pagoda
    // so it backlights the roof and its halo frames the đầu đao.
    sunColor: SCENE.moonLight,
    sunIntensity: 0.7,
    sunPosition: sunVector(MOON_AZIMUTH_DEG, MOON_ELEVATION_DEG),
    ambientColor: "#141A34",
    ambientIntensity: 0.3,
    hemisphereSky: SCENE.nightHorizon,
    hemisphereGround: SCENE.groundNight,
    hemisphereIntensity: 0.4,
    fogColor: SCENE.fog,
    fogNear: 30,
    fogFar: 120,
    skyHorizon: SCENE.nightHorizon,
    skyZenith: SCENE.nightZenith,
    shadowColor: "#05070F",
    shadowOpacity: 0,
    keyColor: SCENE.moonLight,
    keyIntensity: 0.6,
    fillColor: SCENE.nightHorizon,
    fillIntensity: 0.4,
    groundColor: SCENE.interiorGlow,
    groundIntensity: 0.35,
    horizonColor: SCENE.duskGlow,
    horizonIntensity: 0.5,
    frontColor: SCENE.moonLight,
    frontIntensity: 0.2,
    glowColor: SCENE.duskGlow,
    eaveLight: {
      position: [2.7, 6.4, -2.7],
      color: SCENE.interiorGlow,
      intensity: 22,
      distance: 10,
    },
    interiorLight: {
      position: [0, 5.8, 0],
      color: SCENE.interiorGlow,
      intensity: 28,
      distance: 9,
    },
  },
  day: {
    sunColor: SCENE.sunMorning,
    sunIntensity: 4.2,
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

/** Where the moon disc and halo are drawn, lower than the light direction. */
const MOON_DISC_POSITION = sunVector(
  MOON_AZIMUTH_DEG,
  MOON_DISC_ELEVATION_DEG,
);

const LIGHTING_FADE_S = 0.6;

function scaleVector(
  [x, y, z]: [number, number, number],
  scale: number,
): [number, number, number] {
  return [x * scale, y * scale, z * scale];
}

/**
 * Moon, sky, low ambient, two warm interior point lights and the environment.
 * The moon directional light is the only shadow caster; the under-roof glow
 * comes from the warm point lights, which is the hero effect of đêm rằm.
 */
export function Lighting(): JSX.Element {
  const eraId = useView((state) => state.eraId);
  const lighting = useView((state) => state.lighting);
  const preset = resolveLighting(eraId, lighting);
  const settings = PRESETS[preset];

  const moon = useRef<THREE.DirectionalLight>(null);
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

  // Crossfade the lights whenever the preset changes. The first frame snaps to
  // the target so the scene does not start from three.js defaults.
  useFrame((_, delta) => {
    const moonLight = moon.current;
    const hemisphereLight = hemisphere.current;
    const ambientLight = ambient.current;
    if (moonLight === null || hemisphereLight === null || ambientLight === null) {
      return;
    }

    const fogLayer = fog.current;
    const t = reducedMotion.current ? 1 : Math.min(1, delta / LIGHTING_FADE_S);

    if (!initialized.current) {
      moonLight.intensity = target.sunIntensity;
      moonLight.position.copy(target.sunPosition);
      moonLight.color.copy(target.sunColor);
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

    moonLight.intensity = THREE.MathUtils.lerp(
      moonLight.intensity,
      target.sunIntensity,
      t,
    );
    moonLight.position.lerp(target.sunPosition, t);
    moonLight.color.lerp(target.sunColor, t);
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
      <hemisphereLight ref={hemisphere} args={[SCENE.nightHorizon, SCENE.groundNight]} />
      <ambientLight ref={ambient} />

      {/* The moon: cool directional light and the only shadow map. */}
      <directionalLight
        ref={moon}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-16}
        shadow-camera-right={16}
        shadow-camera-top={18}
        shadow-camera-bottom={-10}
        shadow-camera-near={0.5}
        shadow-camera-far={90}
        shadow-bias={-0.0005}
      />

      {/* Cool camera-side rim so the bank and railing separate from the dark. */}
      <directionalLight
        position={[16, 9, -16]}
        intensity={0.8}
        color={SCENE.moonLight}
      />

      {/* Warm key under the camera-side eave and inside the pavilion. */}
      {settings.eaveLight ? (
        <pointLight
          position={settings.eaveLight.position}
          color={settings.eaveLight.color}
          intensity={settings.eaveLight.intensity}
          distance={settings.eaveLight.distance}
          decay={2}
        />
      ) : null}
      {settings.interiorLight ? (
        <pointLight
          position={settings.interiorLight.position}
          color={settings.interiorLight.color}
          intensity={settings.interiorLight.intensity}
          distance={settings.interiorLight.distance}
          decay={2}
        />
      ) : null}

      {/* Image-based fill from procedural light formers — no file is loaded. */}
      <Environment key={`env-${preset}`} resolution={128} frames={1}>
        <Lightformer
          form="rect"
          intensity={settings.keyIntensity}
          color={settings.keyColor}
          position={scaleVector(settings.sunPosition, 0.25)}
          scale={[12, 8, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="ring"
          intensity={settings.groundIntensity}
          color={settings.groundColor}
          position={[0, 6.4, 0]}
          scale={5}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={settings.horizonIntensity}
          color={settings.horizonColor}
          position={[
            settings.sunPosition[0] * 0.5,
            2,
            settings.sunPosition[2] * 0.5,
          ]}
          scale={[40, 6, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={settings.frontIntensity}
          color={settings.frontColor}
          position={[16, 9, -16]}
          scale={[18, 10, 1]}
          target={[0, 0, 0]}
        />
      </Environment>

      <SkyDome
        moonPosition={preset === "demRam" ? MOON_DISC_POSITION : settings.sunPosition}
        horizon={settings.skyHorizon}
        zenith={settings.skyZenith}
        glow={settings.glowColor ?? settings.horizonColor}
        moonColor={SCENE.moon}
      />
      <fog ref={fog} attach="fog" args={[SCENE.fog, 30, 120]} />
    </>
  );
}
