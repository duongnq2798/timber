"use client";

import type { JSX } from "react";
import { useMemo } from "react";
import * as THREE from "three";
import { SCENE } from "@/lib/theme";

/** Radius of the sky shell; far inside the camera's far plane, far outside the scene. */
const SKY_RADIUS = 400;

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vDirection;

  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform vec3 uSunColor;
  uniform vec3 uSunDirection;
  varying vec3 vDirection;

  void main() {
    vec3 dir = normalize(vDirection);
    // Warm cream at the horizon rising to a soft blue-green zenith.
    float up = clamp(dir.y, 0.0, 1.0);
    vec3 sky = mix(uHorizon, uZenith, smoothstep(0.0, 0.4, up));
    // Below the horizon the dome keeps the warm haze colour so no hard line
    // ever shows where the ground fades into the distance.
    sky = mix(sky, uHorizon, smoothstep(0.0, -0.18, dir.y));

    // A broad warm glow plus a soft disc where the morning sun sits.
    float sun = max(dot(dir, normalize(uSunDirection)), 0.0);
    // A wide, soft warm wash plus a brighter core and disc at the sun.
    float glow = pow(sun, 2.0) * 0.55 + pow(sun, 18.0) * 0.6;
    float disc = smoothstep(0.9975, 0.9995, sun);
    sky += uSunColor * glow + vec3(1.0, 0.94, 0.8) * disc * 1.6;

    gl_FragColor = vec4(sky, 1.0);
  }
`;

/**
 * The "Nắng sớm" sky: a warm horizon (#F6E2B8) fading to a soft blue-green
 * zenith (#A9C6C8), with a soft golden sun glow and disc. A plain shell rather
 * than a physical sky so the gradient stays under the colour script's control.
 */
export function SkyDome({
  sunPosition,
  glowPosition = sunPosition,
  horizon = SCENE.skyHorizon,
  zenith = SCENE.skyZenith,
  sunColor = SCENE.sunMorning,
}: {
  sunPosition: [number, number, number];
  /** Direction of the visible atmospheric glow; defaults to the key sun. */
  glowPosition?: [number, number, number];
  horizon?: string;
  zenith?: string;
  sunColor?: string;
}): JSX.Element {
  const uniforms = useMemo(
    () => ({
      uHorizon: { value: new THREE.Color(horizon) },
      uZenith: { value: new THREE.Color(zenith) },
      uSunColor: { value: new THREE.Color(sunColor) },
      uSunDirection: { value: new THREE.Vector3(...glowPosition).normalize() },
    }),
    [glowPosition, horizon, zenith, sunColor],
  );

  return (
    <mesh scale={SKY_RADIUS} frustumCulled={false} name="sky-dome">
      <sphereGeometry args={[1, 32, 16]} />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={VERTEX_SHADER}
        fragmentShader={FRAGMENT_SHADER}
        side={THREE.BackSide}
        depthWrite={false}
        fog={false}
        toneMapped={false}
      />
    </mesh>
  );
}
