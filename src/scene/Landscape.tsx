"use client";

import type {} from "@react-three/fiber";
import { useMemo, type JSX } from "react";
import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import { PALETTE, relativeLuminance } from "@/lib/theme";
import { Lotus, lerpHex, mulberry32 } from "@/geometry/lotus";

/** Fixed seed for the committed scene; the layout itself stays seed-driven. */
export const TREE_SEED = 20261215;

export const TREE_MIN_COUNT = 10;
export const TREE_MAX_COUNT = 16;
/** Tree clusters ring the site between these radii, well outside the lawn. */
export const TREE_MIN_RADIUS = 14;
export const TREE_MAX_RADIUS = 30;

/**
 * Camera used for the hero framing (see `Scene`). The view cone is the
 * horizontal wedge from this point toward the stair/building; nothing is
 * allowed to stand in it.
 */
export const HERO_CAMERA: readonly [number, number] = [14, -14];
export const HERO_TARGET: readonly [number, number] = [0, 0];
/** Half-angle of the hero view cone, radians (~22°). */
export const HERO_CONE_RAD = 0.38;

/** Cool, dark trunks so the warm canopy greens read against the haze. */
export const TRUNK_COLOR = "#3B463D";

export type TreeCluster = {
  x: number;
  z: number;
  /** Canopy radius in metres. */
  radius: number;
  /** Overall tree height in metres. */
  height: number;
  canopy: string;
  trunk: string;
};

/** True when a ground point lies inside the camera's hero view cone. */
export function inHeroView(x: number, z: number): boolean {
  const vx = x - HERO_CAMERA[0];
  const vz = z - HERO_CAMERA[1];
  const tx = HERO_TARGET[0] - HERO_CAMERA[0];
  const tz = HERO_TARGET[1] - HERO_CAMERA[1];
  const dot = vx * tx + vz * tz;
  if (dot <= 0) {
    return false;
  }
  const cos = dot / (Math.hypot(vx, vz) * Math.hypot(tx, tz));
  return cos >= Math.cos(HERO_CONE_RAD);
}

/**
 * Low-poly tree clusters on a ring outside the lawn. They never stand in the
 * camera's hero view cone over the stair, so the pagoda stays unobstructed.
 * Deterministic for a given seed.
 */
export function treeClusters(seed: number): TreeCluster[] {
  const building = getBuilding();
  const lawnInner = p(building, "pond.side") / 2 + 0.6;
  const minRadius = Math.max(TREE_MIN_RADIUS, lawnInner + 1);

  const random = mulberry32(seed);
  const target =
    TREE_MIN_COUNT +
    Math.floor(random() * (TREE_MAX_COUNT - TREE_MIN_COUNT + 1));

  const clusters: TreeCluster[] = [];
  let attempts = 0;
  while (clusters.length < target && attempts < target * 400) {
    attempts += 1;
    const angle = random() * Math.PI * 2;
    const distance =
      minRadius + random() * (TREE_MAX_RADIUS - minRadius);
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    if (inHeroView(x, z)) {
      continue;
    }
    const radius = 1.6 + random() * 2.2;
    // Keep neighbouring clusters from merging into one blob.
    if (
      clusters.some(
        (cluster) => Math.hypot(cluster.x - x, cluster.z - z) < radius + 1.5,
      )
    ) {
      continue;
    }
    const height = 4 + random() * 5;
    const canopy = lerpHex(
      PALETTE.bank,
      PALETTE.riceYoung,
      0.25 + random() * 0.5,
    );
    // Guard the palette contract: the trunk always reads darker than its crown.
    const trunk =
      relativeLuminance(TRUNK_COLOR) < relativeLuminance(canopy)
        ? TRUNK_COLOR
        : PALETTE.ink;
    clusters.push({ x, z, radius, height, canopy, trunk });
  }

  return clusters;
}

type Tree = TreeCluster & { canopyMaterial: THREE.MeshStandardMaterial };

/**
 * The landscape around the pagoda: instanced lotus in the pond and low-poly
 * tree clusters fading into the haze. Mounted once by `Scene`.
 */
export function Landscape(): JSX.Element {
  const trees = useMemo<Tree[]>(
    () =>
      treeClusters(TREE_SEED).map((cluster) => ({
        ...cluster,
        canopyMaterial: new THREE.MeshStandardMaterial({
          color: new THREE.Color(cluster.canopy),
          roughness: 0.95,
          metalness: 0,
          flatShading: true,
        }),
      })),
    [],
  );
  const trunkMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(TRUNK_COLOR),
        roughness: 0.9,
        metalness: 0,
      }),
    [],
  );

  return (
    <group name="landscape">
      <Lotus />
      {trees.map((tree, index) => (
        <group key={index} position={[tree.x, 0, tree.z]}>
          <mesh
            position={[0, tree.height * 0.3, 0]}
            material={trunkMaterial}
            castShadow
          >
            <cylinderGeometry
              args={[
                tree.radius * 0.1,
                tree.radius * 0.16,
                tree.height * 0.6,
                6,
              ]}
            />
          </mesh>
          <mesh
            position={[0, tree.height * 0.7, 0]}
            material={tree.canopyMaterial}
            castShadow
          >
            <icosahedronGeometry args={[tree.radius, 0]} />
          </mesh>
          <mesh
            position={[
              tree.radius * 0.4,
              tree.height * 0.58,
              tree.radius * 0.2,
            ]}
            material={tree.canopyMaterial}
            castShadow
          >
            <icosahedronGeometry args={[tree.radius * 0.7, 0]} />
          </mesh>
          <mesh
            position={[
              -tree.radius * 0.3,
              tree.height * 0.82,
              -tree.radius * 0.15,
            ]}
            material={tree.canopyMaterial}
            castShadow
          >
            <icosahedronGeometry args={[tree.radius * 0.6, 0]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
