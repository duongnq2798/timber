"use client";

import type {} from "@react-three/fiber";
import { useMemo, type JSX } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getBuilding, p } from "@/lib/data/load";
import { PALETTE, SCENE, relativeLuminance } from "@/lib/theme";
import { Lotus, mulberry32 } from "@/geometry/lotus";

/** Fixed seed for the committed scene; the layout itself stays seed-driven. */
export const TREE_SEED = 20261215;

export const TREE_MIN_COUNT = 12;
export const TREE_MAX_COUNT = 18;
/** Tree clusters ring the site between these radii, well outside the lawn. */
export const TREE_MIN_RADIUS = 20;
export const TREE_MAX_RADIUS = 45;

/** Slender bamboo clumps stand just off the lawn edge, nearer than the trees. */
export const BAMBOO_MIN_RADIUS = 14;
export const BAMBOO_MAX_RADIUS = 20;
export const BAMBOO_MIN_COUNT = 3;
export const BAMBOO_MAX_COUNT = 5;

/**
 * Camera used for the hero framing (see `camera.ts`). The view cone is the
 * horizontal wedge from this point toward the stair/building; nothing is
 * allowed to stand in it.
 */
export const HERO_CAMERA: readonly [number, number] = [17, -17];
export const HERO_TARGET: readonly [number, number] = [0, 0];
/** Half-angle of the hero view cone, radians (~24°). */
export const HERO_CONE_RAD = 0.42;

/** Cool, dark trunks so the warm canopy greens read against the haze. */
export const TRUNK_COLOR = "#3B463D";

/** Three canopy tones drawn from the Đồng lúa palette. */
export const TREE_TONES = [PALETTE.bank, PALETTE.riceYoung, PALETTE.riceRipe] as const;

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

export type BambooCulm = {
  x: number;
  z: number;
  height: number;
  radius: number;
  lean: [number, number];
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
 * Soft, layered tree clusters on a wide ring outside the lawn. Each cluster
 * picks one of three palette tones; it never stands in the camera's hero view
 * cone over the stair, so the pagoda stays unobstructed. Deterministic for a
 * given seed.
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
    const distance = minRadius + random() * (TREE_MAX_RADIUS - minRadius);
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    if (inHeroView(x, z)) {
      continue;
    }
    const radius = 1.4 + random() * 1.2;
    // Keep neighbouring clusters from merging into one blob.
    if (
      clusters.some(
        (cluster) => Math.hypot(cluster.x - x, cluster.z - z) < radius + 2.5,
      )
    ) {
      continue;
    }
    const height = 4 + random() * 5;
    const canopy = TREE_TONES[Math.floor(random() * TREE_TONES.length)];
    // Guard the palette contract: the trunk always reads darker than its crown.
    const trunk =
      relativeLuminance(TRUNK_COLOR) < relativeLuminance(canopy)
        ? TRUNK_COLOR
        : PALETTE.ink;
    clusters.push({ x, z, radius, height, canopy, trunk });
  }

  return clusters;
}

/**
 * Slender bamboo culms just off the lawn edge. They never stand in the hero
 * view cone either, so they frame the composition without hiding the pagoda.
 */
export function bambooCulms(seed: number): BambooCulm[] {
  const building = getBuilding();
  const lawnInner = p(building, "pond.side") / 2 + 0.6;
  const minRadius = Math.max(BAMBOO_MIN_RADIUS, lawnInner + 1);

  const random = mulberry32(seed + 991);
  const target =
    BAMBOO_MIN_COUNT +
    Math.floor(random() * (BAMBOO_MAX_COUNT - BAMBOO_MIN_COUNT + 1));

  const culms: BambooCulm[] = [];
  let attempts = 0;
  while (culms.length < target && attempts < target * 300) {
    attempts += 1;
    const angle = random() * Math.PI * 2;
    const distance = minRadius + random() * (BAMBOO_MAX_RADIUS - minRadius);
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    if (inHeroView(x, z)) {
      continue;
    }
    culms.push({
      x,
      z,
      height: 4.5 + random() * 2.5,
      radius: 0.07 + random() * 0.03,
      lean: [(random() - 0.5) * 0.12, (random() - 0.5) * 0.12],
    });
  }
  return culms;
}

/** Smooth, deterministic displacement so the canopy edge is not a clean sphere. */
function canopyNoise(x: number, y: number, z: number, seed: number): number {
  return (
    Math.sin(x * 3.1 + seed * 0.7) *
    Math.cos(y * 2.7 + seed * 1.3) *
    Math.sin(z * 3.3 + seed * 0.3)
  );
}

const COOL = new THREE.Color(SCENE.shadowTint);
const WARM = new THREE.Color(SCENE.sunMorning);

/**
 * A soft-shaded canopy blob: an icosphere of detail 2+, slightly displaced and
 * coloured from a cool underside to a warm sunlit top. Kept smooth-shaded by
 * leaving the spherical normals in place.
 */
function canopyBlob(
  radius: number,
  x: number,
  y: number,
  z: number,
  tone: THREE.Color,
  seed: number,
): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(radius, 2);
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const cool = tone.clone().lerp(COOL, 0.5);
  const warm = tone.clone().lerp(WARM, 0.32);
  const colors = new Float32Array(position.count * 3);
  const color = new THREE.Color();

  for (let i = 0; i < position.count; i += 1) {
    const vx = position.getX(i);
    const vy = position.getY(i);
    const vz = position.getZ(i);
    const nx = vx / radius;
    const ny = vy / radius;
    const nz = vz / radius;
    const wobble = 1 + canopyNoise(nx, ny, nz, seed) * 0.09;
    position.setXYZ(i, vx * wobble, vy * wobble, vz * wobble);

    const top = THREE.MathUtils.smoothstep(ny, -0.45, 0.85);
    color.copy(cool).lerp(warm, top);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.translate(x, y, z);
  return geometry;
}

/** Builds the merged canopy and trunk geometry for the whole landscape once. */
function buildForest(seed: number): {
  canopy: THREE.BufferGeometry | null;
  trunk: THREE.BufferGeometry | null;
} {
  const clusters = treeClusters(seed);
  const canopyGeometries: THREE.BufferGeometry[] = [];
  const trunkGeometries: THREE.BufferGeometry[] = [];

  clusters.forEach((tree, index) => {
    const tone = new THREE.Color(tree.canopy);
    const r = tree.radius;
    const h = tree.height;
    const blobs: [number, number, number, number][] = [
      [0, h * 0.72, 0, r],
      [r * 0.62, h * 0.6, r * 0.18, r * 0.7],
      [-r * 0.52, h * 0.8, -r * 0.16, r * 0.64],
      [r * 0.08, h * 0.9, -r * 0.5, r * 0.55],
      [-r * 0.1, h * 0.55, r * 0.58, r * 0.6],
    ];
    blobs.forEach(([ox, oy, oz, radius], blobIndex) => {
      canopyGeometries.push(
        canopyBlob(
          radius,
          tree.x + ox,
          oy,
          tree.z + oz,
          tone,
          seed + index * 17 + blobIndex * 3,
        ),
      );
    });

    const trunk = new THREE.CylinderGeometry(
      r * 0.09,
      r * 0.14,
      h * 0.62,
      7,
    );
    trunk.translate(tree.x, h * 0.31, tree.z);
    trunkGeometries.push(trunk);
  });

  return {
    canopy: canopyGeometries.length > 0 ? mergeGeometries(canopyGeometries) : null,
    trunk: trunkGeometries.length > 0 ? mergeGeometries(trunkGeometries) : null,
  };
}

/** Merged slender bamboo culms with a small, fresh-green leaf tuft. */
function buildBamboo(seed: number): {
  culm: THREE.BufferGeometry | null;
  leaf: THREE.BufferGeometry | null;
} {
  const culms = bambooCulms(seed);
  const culmGeometries: THREE.BufferGeometry[] = [];
  const leafGeometries: THREE.BufferGeometry[] = [];

  culms.forEach((culm) => {
    const geometry = new THREE.CylinderGeometry(
      culm.radius,
      culm.radius * 1.1,
      culm.height,
      5,
    );
    geometry.translate(
      culm.x + culm.lean[0] * culm.height * 0.5,
      culm.height * 0.5,
      culm.z + culm.lean[1] * culm.height * 0.5,
    );
    culmGeometries.push(geometry);

    // A small, airy tuft rather than a heavy blob: bamboo reads as thin lines.
    const tufts: [number, number, number, number][] = [
      [0, 0.98, 0, 0.09],
      [0.05, 0.9, -0.03, 0.07],
      [-0.04, 0.93, 0.04, 0.06],
    ];
    for (const [ox, oy, oz, scale] of tufts) {
      const leaf = new THREE.IcosahedronGeometry(culm.height * scale, 1);
      leaf.scale(0.5, 1.5, 0.5);
      leaf.translate(
        culm.x + culm.lean[0] * culm.height + ox,
        culm.height * oy,
        culm.z + culm.lean[1] * culm.height + oz,
      );
      leafGeometries.push(leaf);
    }
  });

  return {
    culm: culmGeometries.length > 0 ? mergeGeometries(culmGeometries) : null,
    leaf: leafGeometries.length > 0 ? mergeGeometries(leafGeometries) : null,
  };
}

/**
 * The landscape around the pagoda: instanced lotus in the pond, merged soft
 * tree canopies fading into the haze, and a few slender bamboo clumps near the
 * lawn edge. Mounted once by `Scene`.
 */
export function Landscape(): JSX.Element {
  const forest = useMemo(() => buildForest(TREE_SEED), []);
  const bamboo = useMemo(() => buildBamboo(TREE_SEED), []);

  const canopyMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0,
      }),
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
  const bambooLeafMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(PALETTE.bank),
        roughness: 0.9,
        metalness: 0,
      }),
    [],
  );
  // Bamboo culms are a pale yellow-green, not the dark tree-trunk tone, so
  // they read as thin bamboo rather than black sticks against the haze.
  const bambooCulmMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color("#A7B26A"),
        roughness: 0.8,
        metalness: 0,
      }),
    [],
  );

  return (
    <group name="landscape">
      <Lotus />
      {forest.canopy !== null ? (
        <mesh geometry={forest.canopy} material={canopyMaterial} castShadow />
      ) : null}
      {forest.trunk !== null ? (
        <mesh geometry={forest.trunk} material={trunkMaterial} castShadow />
      ) : null}
      {bamboo.culm !== null ? (
        <mesh geometry={bamboo.culm} material={bambooCulmMaterial} castShadow />
      ) : null}
      {bamboo.leaf !== null ? (
        <mesh geometry={bamboo.leaf} material={bambooLeafMaterial} castShadow />
      ) : null}
    </group>
  );
}
