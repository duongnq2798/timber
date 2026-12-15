"use client";

import type {} from "@react-three/fiber";
import { useMemo, type JSX } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getBuilding, p } from "@/lib/data/load";
import { SCENE } from "@/lib/theme";
import { lawnCover } from "@/geometry/textures";
import { mulberry32 } from "@/geometry/lotus";

/** Fixed seed so the committed lawn looks the same on every load. */
export const GROUND_SEED = 20261215;

/** Half-extent of the ground plane; far beyond the fog so no edge is ever seen. */
const GROUND_HALF = 200;
/** Metres per lawn-texture tile. Large enough that tiling never reads as slabs. */
const LAWN_TILE_METRES = 26;
const LAWN_REPEAT = (GROUND_HALF * 2) / LAWN_TILE_METRES;

/** Width of the red-earth path and of its darker packed edge. */
export const PATH_WIDTH = 2.6;
export const PATH_EDGE_WIDTH = 0.16;
/** The path runs from the foot of the stair out to the far edge of the view. */
const PATH_END_Z = -72;

/** The lawn fades into the night fog at the horizon. */
const LAWN_FAR = SCENE.fog;

/** Distant rounded mounds that break the horizon into soft hills. */
export function moundGeometry(seed: number): THREE.BufferGeometry | null {
  const random = mulberry32(seed + 7);
  const count = 16;
  const geometries: THREE.BufferGeometry[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + (random() - 0.5) * 0.3;
    const distance = 58 + random() * 40;
    const radius = 14 + random() * 16;
    const height = 4 + random() * 8;
    const mound = new THREE.SphereGeometry(1, 16, 12);
    mound.scale(radius, height, radius);
    mound.translate(
      Math.cos(angle) * distance,
      height * 0.12,
      Math.sin(angle) * distance,
    );
    geometries.push(mound);
  }
  return geometries.length > 0 ? mergeGeometries(geometries) : null;
}

/**
 * The ground: a warm yellow-green lawn that runs unbroken to the horizon,
 * fades through a soft colour gradient into the warm haze, and is broken by
 * rounded distant mounds instead of a hard horizon line. The red-earth path
 * leads from the bottom of the stair outward toward the viewer — the signature
 * of the Đồng lúa photograph.
 */
export function Ground(): JSX.Element {
  const building = getBuilding();
  const pondHalf = p(building, "pond.side") / 2;

  const lawn = useMemo(() => {
    const texture = lawnCover(GROUND_SEED);
    texture.repeat.set(LAWN_REPEAT, LAWN_REPEAT);
    // The bright daytime lawn map multiplied by the near-black ground tone
    // gives a barely-visible dark lawn with subtle variation at night.
    const material = new THREE.MeshStandardMaterial({
      color: SCENE.groundNight,
      map: texture,
      roughness: 1,
      metalness: 0,
      // A whisper of moonlight so the near ground is not pure black.
      emissive: new THREE.Color("#050A08"),
      emissiveIntensity: 1,
    });
    const far = new THREE.Color(LAWN_FAR);
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uFar = { value: far };
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
varying vec3 vGroundWorld;`,
        )
        .replace(
          "#include <worldpos_vertex>",
          `#include <worldpos_vertex>
vGroundWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform vec3 uFar;
varying vec3 vGroundWorld;`,
        )
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
float groundDist = length(vGroundWorld.xz);
float groundFar = smoothstep(18.0, 95.0, groundDist);
diffuseColor.rgb = mix(diffuseColor.rgb, uFar, groundFar * 0.6);`,
        );
    };
    material.customProgramCacheKey = () => "timber-lawn-gradient-v1";
    return material;
  }, []);

  const pathMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#2A2118",
        roughness: 0.95,
        metalness: 0,
      }),
    [],
  );
  const pathEdgeMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#1E1812",
        roughness: 0.95,
        metalness: 0,
      }),
    [],
  );
  const moundMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#182036",
        roughness: 1,
        metalness: 0,
      }),
    [],
  );

  const mounds = useMemo(() => moundGeometry(GROUND_SEED), []);

  const pathStartZ = -pondHalf - 0.1;
  const pathLength = pathStartZ - PATH_END_Z;
  const pathCenterZ = (pathStartZ + PATH_END_Z) / 2;
  const edgeOffset = PATH_WIDTH / 2 - PATH_EDGE_WIDTH / 2;

  return (
    <group name="ground">
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.02, 0]}
        material={lawn}
        receiveShadow
      >
        <planeGeometry args={[GROUND_HALF * 2, GROUND_HALF * 2]} />
      </mesh>

      {mounds !== null ? (
        <mesh geometry={mounds} material={moundMaterial} name="horizon-mounds" />
      ) : null}

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.005, pathCenterZ]}
        material={pathMaterial}
        receiveShadow
      >
        <planeGeometry args={[PATH_WIDTH, pathLength]} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[side * edgeOffset, -0.004, pathCenterZ]}
          material={pathEdgeMaterial}
          receiveShadow
        >
          <planeGeometry args={[PATH_EDGE_WIDTH, pathLength]} />
        </mesh>
      ))}
    </group>
  );
}
