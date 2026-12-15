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
  uniform vec3 uGlow;
  uniform vec3 uMoonColor;
  uniform vec3 uMoonDirection;
  varying vec3 vDirection;

  float hash13(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  void main() {
    vec3 dir = normalize(vDirection);
    vec3 moonDir = normalize(uMoonDirection);

    // Deep indigo dome: #2A2D58 at the horizon to #0B1230 overhead.
    float up = clamp(dir.y, 0.0, 1.0);
    vec3 sky = mix(uHorizon, uZenith, smoothstep(0.0, 0.68, up));
    sky = mix(sky, uHorizon, 1.0 - smoothstep(-0.2, 0.0, dir.y));

    // A low plum glow band just above the horizon on the moon side.
    vec2 flatDir = normalize(vec2(dir.x, dir.z) + 1e-5);
    vec2 flatMoon = normalize(vec2(moonDir.x, moonDir.z) + 1e-5);
    float side = pow(max(dot(flatDir, flatMoon), 0.0), 3.0);
    float band =
      smoothstep(-0.03, 0.05, dir.y) * (1.0 - smoothstep(0.06, 0.2, dir.y));
    sky += uGlow * band * side * 0.8;

    // Sparse, faint stars above the haze.
    vec3 cell = floor(dir * 260.0);
    float star = smoothstep(0.996, 0.9995, hash13(cell));
    star *= smoothstep(0.05, 0.28, dir.y) * 0.9;
    sky += vec3(0.82, 0.86, 1.0) * star;

    // The full moon: a soft halo and a bright disc.
    float m = max(dot(dir, moonDir), 0.0);
    float halo = pow(m, 220.0) * 0.5 + pow(m, 16.0) * 0.1;
    float disc = smoothstep(0.99975, 0.99993, m);
    sky += uMoonColor * halo + uMoonColor * disc * 1.5;

    gl_FragColor = vec4(sky, 1.0);
  }
`;

/**
 * The "Đêm rằm" sky: an indigo gradient, a low plum glow band on the moon
 * side, a full moon with a soft halo, and sparse faint stars.
 */
export function SkyDome({
  moonPosition,
  horizon = SCENE.nightHorizon,
  zenith = SCENE.nightZenith,
  glow = SCENE.duskGlow,
  moonColor = SCENE.moon,
}: {
  moonPosition: [number, number, number];
  horizon?: string;
  zenith?: string;
  glow?: string;
  moonColor?: string;
}): JSX.Element {
  const uniforms = useMemo(
    () => ({
      uHorizon: { value: new THREE.Color(horizon) },
      uZenith: { value: new THREE.Color(zenith) },
      uGlow: { value: new THREE.Color(glow) },
      uMoonColor: { value: new THREE.Color(moonColor) },
      uMoonDirection: { value: new THREE.Vector3(...moonPosition).normalize() },
    }),
    [moonPosition, horizon, zenith, glow, moonColor],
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
