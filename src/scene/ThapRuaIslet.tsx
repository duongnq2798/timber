"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, type JSX } from "react";
import * as THREE from "three";
import { heritageMaterial } from "@/geometry/heritageMaterials";

/**
 * Natural islet dressing for Tháp Rùa (Gò Rùa), mounted inside the moving
 * `turtleIslet` part group so explode and build animations carry it along.
 * Only the heritage grass slot is used (`glazed_green`), so the instances
 * share the islet's weathered meadow material; they never cast shadows and
 * never join the static merge. Coordinates are the turtleIslet GLB frame:
 * level grass top at y = 0, waterline at y = -0.55, bank half-axes 9.5 x 7.25
 * at the waterline (the widest ring), entry steps toward +Z.
 *
 * Three instanced meshes keep the cost to three draw calls:
 *   - grass tufts: low meadow cover plus taller clustered grass up to ~0.6 m
 *     (some hugging the plinth) and straw-ochre dry clusters,
 *   - reeds: tall slender olive-straw clumps along the damp bank/waterline,
 *   - earth: small irregular bare-earth / ochre dirt mounds along the path,
 *     around the plinth footing and in worn mid-field patches.
 */

const ISLET_A = 9.5;
const ISLET_B = 7.25;
const WATER_Y = -0.55;
const BANK_HEIGHT = 0.55;
const TOP_INSET = 1.0;
const TOP_RX = ISLET_A - TOP_INSET;
const TOP_RZ = ISLET_B - TOP_INSET;
const TOP_UNDULATION = 0.58;
// Plinth footprint in the islet frame: tier1 6.28 x 4.54 plus PLINTH_MARGIN
// 0.10 on every side (coping = full plinth footprint). Grass grows right up
// to this edge with only a few-centimetre guard.
const PLINTH_HALF_X = 3.24;
const PLINTH_HALF_Z = 2.37;
const PLINTH_GUARD = 0.04;
const STAIR_HALF_WIDTH = 0.74;

/** Mirrors model-builder/src/thap-rua/parts/base.ts shore profile. */
const SHORE_UNDULATION = [0.03, 0.025, 0.018, 0.012, 0.008, 0.005] as const;
const SHORE_COURSES: readonly (readonly [number, number, number])[] = [
  [0.0, 0.0, 1.15],
  [0.06, 0.06, 1.12],
  [0.14, 0.16, 1.08],
  [0.26, 0.3, 1.02],
  [0.42, 0.46, 0.95],
  [0.6, 0.64, 0.86],
  [0.76, 0.8, 0.76],
  [0.9, 0.93, 0.66],
  [1.0, 1.0, 0.58],
];

type InstanceSpec = {
  matrix: THREE.Matrix4;
  color: THREE.Color;
};

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Deterministic PRNG so the islet dressing is identical on every render. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shoreIndent(theta: number): number {
  let sum = 0;
  for (let layer = 0; layer < SHORE_UNDULATION.length; layer += 1) {
    const s = Math.sin(2 * (layer + 1) * theta);
    sum += (SHORE_UNDULATION[layer] ?? 0) * s * s;
  }
  return sum;
}

function topScale(theta: number): number {
  return 1 - TOP_UNDULATION * shoreIndent(theta);
}

/** Point on the sloped turf bank at height fraction t (0 waterline, 1 top). */
function shorePoint(
  t: number,
  theta: number,
): { x: number; y: number; z: number } {
  let k = 0;
  while (
    k < SHORE_COURSES.length - 2 &&
    t > (SHORE_COURSES[k + 1]?.[0] ?? 1)
  ) {
    k += 1;
  }
  const c0 = SHORE_COURSES[k] ?? [0, 0, 1];
  const c1 = SHORE_COURSES[Math.min(k + 1, SHORE_COURSES.length - 1)] ?? c0;
  const span = c1[0] - c0[0];
  const f = span === 0 ? 0 : clamp01((t - c0[0]) / span);
  const inset = c0[1] + (c1[1] - c0[1]) * f;
  const strength = c0[2] + (c1[2] - c0[2]) * f;
  const scale = 1 - strength * shoreIndent(theta);
  return {
    x: (ISLET_A - inset) * scale * Math.cos(theta),
    y: WATER_Y + BANK_HEIGHT * t,
    z: (ISLET_B - inset) * scale * Math.sin(theta),
  };
}

/** Inside the undulating level top, with an optional margin (1 = rim). */
function insideTop(x: number, z: number, margin = 0.96): boolean {
  const theta = Math.atan2(z / TOP_RZ, x / TOP_RX);
  return (
    Math.hypot(x / TOP_RX, z / TOP_RZ) <= margin * topScale(theta)
  );
}

function inPlinth(x: number, z: number, margin = PLINTH_GUARD): boolean {
  return (
    Math.abs(x) < PLINTH_HALF_X + margin &&
    Math.abs(z) < PLINTH_HALF_Z + margin
  );
}

/** In the recessed entry stair mouth on the +Z front of the plinth. */
function inStairMouth(x: number, z: number): boolean {
  return Math.abs(x) < STAIR_HALF_WIDTH && z > PLINTH_HALF_Z - 0.05;
}

/** Narrow clear corridor around the shader's worn dirt path (+Z steps). */
function onPath(x: number, z: number, halfWidth = 0.85): boolean {
  if (z < PLINTH_HALF_Z - 0.2) {
    return false;
  }
  const centre = Math.sin(z * 0.8) * 0.35;
  return Math.abs(x - centre) < halfWidth;
}

function makeMatrix(
  x: number,
  y: number,
  z: number,
  yaw: number,
  tiltX: number,
  tiltZ: number,
  sx: number,
  sy: number,
  sz: number,
): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(
      new THREE.Euler(tiltX, yaw, tiltZ, "YXZ"),
    ),
    new THREE.Vector3(sx, sy, sz),
  );
}

// ---------------------------------------------------------------------------
// Geometries
// ---------------------------------------------------------------------------

type BladeOptions = {
  blades: number;
  segs: number;
  height: number;
  halfWidth: number;
  lean: number;
  spread: number;
};

/** Double-sided tuft of bent blades, FrontSide-safe (both windings emitted). */
function buildBladeTuftGeometry(opts: BladeOptions): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let b = 0; b < opts.blades; b += 1) {
    const angle = (b / opts.blades) * Math.PI * 2 + (b % 2) * 0.37;
    const out = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const side = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
    const v = 0.78 + 0.44 * (0.5 + 0.5 * Math.sin(b * 2.17 + 0.6));
    const height = opts.height * v;
    const lean = opts.lean * (0.7 + 0.6 * v);
    const halfWidth = opts.halfWidth * (0.85 + 0.3 * (b % 3));
    const normal = new THREE.Vector3()
      .addScaledVector(out, 0.35)
      .addScaledVector(up, 1)
      .normalize();

    const rows: { left: THREE.Vector3; right: THREE.Vector3 }[] = [];
    for (let s = 0; s <= opts.segs; s += 1) {
      const t = s / opts.segs;
      const centre = new THREE.Vector3()
        .addScaledVector(out, opts.spread + lean * t * t)
        .addScaledVector(up, height * t);
      const w = halfWidth * (1 - t * 0.86);
      rows.push({
        left: centre.clone().addScaledVector(side, -w),
        right: centre.clone().addScaledVector(side, w),
      });
    }

    const pushVertex = (p: THREE.Vector3, u: number, w: number): void => {
      positions.push(p.x, p.y, p.z);
      normals.push(normal.x, normal.y, normal.z);
      uvs.push(u, w);
    };

    for (let s = 0; s < opts.segs; s += 1) {
      const a = rows[s];
      const c = rows[s + 1];
      if (a === undefined || c === undefined) {
        continue;
      }
      const u0 = s / opts.segs;
      const u1 = (s + 1) / opts.segs;
      const quad: [THREE.Vector3, number, number][] = [
        [a.left, u0, 0.25],
        [a.right, u0, 0.75],
        [c.right, u1, 0.75],
        [a.left, u0, 0.25],
        [c.right, u1, 0.75],
        [c.left, u1, 0.25],
        [a.left, u0, 0.25],
        [c.right, u1, 0.75],
        [a.right, u0, 0.75],
        [a.left, u0, 0.25],
        [c.left, u1, 0.25],
        [c.right, u1, 0.75],
      ];
      for (const [p, u, w] of quad) {
        pushVertex(p, u, w);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

/** Low irregular bare-earth mound (unit radius/height, double-sided). */
function buildEarthMoundGeometry(): THREE.BufferGeometry {
  const segs = 10;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const ringR = (i: number): number =>
    0.78 + 0.34 * (0.5 + 0.5 * Math.sin(i * 2.31 + 1.2));
  const centre = new THREE.Vector3(0, 1, 0);
  const inner: THREE.Vector3[] = [];
  const outer: THREE.Vector3[] = [];
  const innerN: THREE.Vector3[] = [];
  const outerN: THREE.Vector3[] = [];
  for (let i = 0; i < segs; i += 1) {
    const a = (i / segs) * Math.PI * 2;
    const r = ringR(i);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    inner.push(new THREE.Vector3(0.56 * r * cos, 0.58, 0.56 * r * sin));
    outer.push(new THREE.Vector3(r * cos, 0, r * sin));
    innerN.push(new THREE.Vector3(0.25 * cos, 0.95, 0.25 * sin).normalize());
    outerN.push(new THREE.Vector3(0.5 * cos, 0.86, 0.5 * sin).normalize());
  }
  const upN = new THREE.Vector3(0, 1, 0);
  const tri = (
    p0: THREE.Vector3,
    n0: THREE.Vector3,
    p1: THREE.Vector3,
    n1: THREE.Vector3,
    p2: THREE.Vector3,
    n2: THREE.Vector3,
  ): void => {
    const u0 = p0.x * 0.2 + 0.5;
    const v0 = p0.z * 0.2 + 0.5;
    const u1 = p1.x * 0.2 + 0.5;
    const v1 = p1.z * 0.2 + 0.5;
    const u2 = p2.x * 0.2 + 0.5;
    const v2 = p2.z * 0.2 + 0.5;
    positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    normals.push(n0.x, n0.y, n0.z, n1.x, n1.y, n1.z, n2.x, n2.y, n2.z);
    uvs.push(u0, v0, u1, v1, u2, v2);
    // Reversed winding so the shared FrontSide material shows both sides.
    positions.push(p0.x, p0.y, p0.z, p2.x, p2.y, p2.z, p1.x, p1.y, p1.z);
    normals.push(n0.x, n0.y, n0.z, n2.x, n2.y, n2.z, n1.x, n1.y, n1.z);
    uvs.push(u0, v0, u2, v2, u1, v1);
  };
  for (let i = 0; i < segs; i += 1) {
    const j = (i + 1) % segs;
    const pi = inner[i];
    const pj = inner[j];
    const oi = outer[i];
    const oj = outer[j];
    const ni = innerN[i];
    const nj = innerN[j];
    const noi = outerN[i];
    const noj = outerN[j];
    if (
      pi === undefined ||
      pj === undefined ||
      oi === undefined ||
      oj === undefined ||
      ni === undefined ||
      nj === undefined ||
      noi === undefined ||
      noj === undefined
    ) {
      continue;
    }
    tri(centre, upN, pi, ni, pj, nj);
    tri(pi, ni, oi, noi, oj, noj);
    tri(pi, ni, oj, noj, pj, nj);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeBoundingSphere();
  return geometry;
}

// ---------------------------------------------------------------------------
// Layouts
// ---------------------------------------------------------------------------

/** Scatter a cluster of tufts around a centre on the level top. */
function scatterCluster(
  rand: () => number,
  cx: number,
  cz: number,
  radius: number,
  count: number,
  out: InstanceSpec[],
  tint: (rand: () => number) => THREE.Color,
  size: (rand: () => number) => [number, number],
  yawTilt: (rand: () => number) => [number, number, number],
  avoidPath: boolean,
): void {
  let placed = 0;
  let guard = 0;
  while (placed < count && guard < count * 12) {
    guard += 1;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * radius;
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    if (
      !insideTop(x, z, 0.97) ||
      inPlinth(x, z, PLINTH_GUARD) ||
      inStairMouth(x, z)
    ) {
      continue;
    }
    if (avoidPath && onPath(x, z, 0.8)) {
      continue;
    }
    const [sx, sy] = size(rand);
    const [yaw, tiltX, tiltZ] = yawTilt(rand);
    out.push({
      matrix: makeMatrix(x, -0.012, z, yaw, tiltX, tiltZ, sx, sy, sx),
      color: tint(rand),
    });
    placed += 1;
  }
}

function buildGrassTufts(): InstanceSpec[] {
  const rand = mulberry32(0x7a9c3e1);
  const tufts: InstanceSpec[] = [];

  const meadowTint = (r: () => number): THREE.Color => {
    const dry = r();
    const bright = 0.78 + r() * 0.3;
    return new THREE.Color(
      (0.72 + dry * 0.26) * bright,
      (0.82 + dry * 0.18) * bright,
      (0.58 + dry * 0.16) * bright,
    );
  };
  const ochreTint = (r: () => number): THREE.Color => {
    const bright = 0.82 + r() * 0.28;
    return new THREE.Color(
      1.95 * bright,
      1.08 * bright,
      0.52 * bright,
    );
  };

  const yawTilt =
    (spread: number) =>
    (r: () => number): [number, number, number] => [
      r() * Math.PI * 2,
      (r() - 0.5) * spread,
      (r() - 0.5) * spread,
    ];

  // 1. Low meadow cover across the level top.
  let guard = 0;
  let placed = 0;
  while (placed < 300 && guard < 6000) {
    guard += 1;
    const r = Math.sqrt(rand()) * 0.97;
    const theta = rand() * Math.PI * 2;
    const x = TOP_RX * r * Math.cos(theta);
    const z = TOP_RZ * r * Math.sin(theta);
    if (
      !insideTop(x, z, 0.96) ||
      inPlinth(x, z, PLINTH_GUARD) ||
      inStairMouth(x, z) ||
      onPath(x, z, 0.85)
    ) {
      continue;
    }
    const tall = rand() < 0.18;
    const scale = (tall ? 1.25 : 0.5) + rand() * (tall ? 0.55 : 0.6);
    const [yaw, tiltX, tiltZ] = yawTilt(0.28)(rand);
    tufts.push({
      matrix: makeMatrix(x, -0.012, z, yaw, tiltX, tiltZ, scale, scale, scale),
      color: meadowTint(rand),
    });
    placed += 1;
  }

  // 2. Taller grass clusters, including several hugging the plinth perimeter.
  const tallCentres: [number, number, number][] = [];
  // Plinth-hugging clumps right against the coping on all four sides.
  const plinthClumps: [number, number][] = [
    [PLINTH_HALF_X + 0.2, 1.2],
    [PLINTH_HALF_X + 0.26, -1.5],
    [-PLINTH_HALF_X - 0.24, 0.5],
    [-PLINTH_HALF_X - 0.2, -1.8],
    [1.85, PLINTH_HALF_Z + 0.18],
    [-2.0, PLINTH_HALF_Z + 0.22],
    [1.6, -PLINTH_HALF_Z - 0.2],
    [-1.5, -PLINTH_HALF_Z - 0.24],
  ];
  for (const [x, z] of plinthClumps) {
    tallCentres.push([x, z, 0.5 + rand() * 0.3]);
  }
  // Mid-field clumps.
  for (let i = 0; i < 8; i += 1) {
    const r = 0.5 + rand() * 0.32;
    const theta = rand() * Math.PI * 2;
    const x = TOP_RX * r * Math.cos(theta);
    const z = TOP_RZ * r * Math.sin(theta);
    if (inPlinth(x, z, 0.2) || onPath(x, z, 0.95)) {
      continue;
    }
    tallCentres.push([x, z, 0.5 + rand() * 0.5]);
  }
  // Rim clumps inside the top edge.
  for (let i = 0; i < 6; i += 1) {
    const theta = (i / 6) * Math.PI * 2 + rand() * 0.6;
    const s = topScale(theta);
    const x = TOP_RX * 0.84 * s * Math.cos(theta);
    const z = TOP_RZ * 0.84 * s * Math.sin(theta);
    if (onPath(x, z, 0.95)) {
      continue;
    }
    tallCentres.push([x, z, 0.45 + rand() * 0.35]);
  }
  for (const [cx, cz, radius] of tallCentres) {
    scatterCluster(
      rand,
      cx,
      cz,
      radius,
      9 + Math.floor(rand() * 6),
      tufts,
      meadowTint,
      (r) => {
        const sx = 0.72 + r() * 0.55;
        const sy = 1.35 + r() * 2.05; // 0.22–0.54 m tall
        return [sx, sy];
      },
      yawTilt(0.34),
      true,
    );
  }

  // 3. Straw-ochre dry grass clusters.
  let ochrePlaced = 0;
  let ochreGuard = 0;
  while (ochrePlaced < 8 && ochreGuard < 80) {
    ochreGuard += 1;
    const r = 0.45 + rand() * 0.42;
    const theta = rand() * Math.PI * 2;
    const cx = TOP_RX * r * Math.cos(theta);
    const cz = TOP_RZ * r * Math.sin(theta);
    if (inPlinth(cx, cz, 0.2) || onPath(cx, cz, 0.95)) {
      continue;
    }
    scatterCluster(
      rand,
      cx,
      cz,
      0.55 + rand() * 0.5,
      8 + Math.floor(rand() * 4),
      tufts,
      ochreTint,
      (rr) => {
        const sx = 0.75 + rr() * 0.5;
        const sy = 0.95 + rr() * 1.25; // 0.15–0.35 m
        return [sx, sy];
      },
      yawTilt(0.3),
      true,
    );
    ochrePlaced += 1;
  }

  // 4. Dense low fringe hugging the plinth base on every side, so the turf
  // meets the stonework instead of leaving a bare gap around the footing.
  const fringeCount = 150;
  for (let i = 0; i < fringeCount; i += 1) {
    const side = i % 4;
    const along = rand();
    const off = PLINTH_GUARD + 0.01 + rand() * 0.16;
    let x: number;
    let z: number;
    if (side === 0) {
      x = PLINTH_HALF_X + off;
      z = (along * 2 - 1) * PLINTH_HALF_Z;
    } else if (side === 1) {
      x = -PLINTH_HALF_X - off;
      z = (along * 2 - 1) * PLINTH_HALF_Z;
    } else if (side === 2) {
      x = (along * 2 - 1) * PLINTH_HALF_X;
      z = PLINTH_HALF_Z + off;
    } else {
      x = (along * 2 - 1) * PLINTH_HALF_X;
      z = -PLINTH_HALF_Z - off;
    }
    if (
      !insideTop(x, z, 0.96) ||
      inPlinth(x, z, PLINTH_GUARD) ||
      inStairMouth(x, z) ||
      onPath(x, z, 0.85)
    ) {
      continue;
    }
    const tall = rand() < 0.3;
    const scale = (tall ? 1.05 : 0.5) + rand() * (tall ? 0.75 : 0.55);
    const [yaw, tiltX, tiltZ] = yawTilt(0.32)(rand);
    tufts.push({
      matrix: makeMatrix(x, -0.012, z, yaw, tiltX, tiltZ, scale, scale, scale),
      color: meadowTint(rand),
    });
  }

  // 5. Ragged low tufts on the upper bank for a soft rim transition.
  for (let i = 0; i < 70; i += 1) {
    const theta = rand() * Math.PI * 2;
    const t = 0.8 + rand() * 0.16;
    const p = shorePoint(t, theta);
    if (onPath(p.x, p.z, 0.85) && p.z > 0) {
      continue;
    }
    const scale = 0.55 + rand() * 0.65;
    const [yaw, tiltX, tiltZ] = yawTilt(0.3)(rand);
    tufts.push({
      matrix: makeMatrix(
        p.x,
        p.y - 0.03,
        p.z,
        yaw,
        tiltX,
        tiltZ,
        scale,
        scale * (0.9 + rand() * 0.5),
        scale,
      ),
      color: meadowTint(rand),
    });
  }

  return tufts;
}

function buildReeds(): InstanceSpec[] {
  const rand = mulberry32(0x5eef1a7);
  const reeds: InstanceSpec[] = [];
  // Clumps around the damp bank, skipping the +Z path landing.
  for (let c = 0; c < 15; c += 1) {
    const theta0 = (c / 15) * Math.PI * 2 + (rand() - 0.5) * 0.3;
    const t0 = 0.06 + rand() * 0.3;
    const count = 7 + Math.floor(rand() * 4);
    for (let i = 0; i < count; i += 1) {
      const theta = theta0 + (rand() - 0.5) * 0.24;
      const t = Math.min(0.5, Math.max(0.03, t0 + (rand() - 0.5) * 0.14));
      const p = shorePoint(t, theta);
      if (p.z > 0 && Math.abs(p.x) < 1.05) {
        continue;
      }
      const sx = 0.8 + rand() * 0.45;
      const sy = 0.62 + rand() * 0.5; // base reed ~0.9 m → 0.55–1.0 m
      const bright = 0.8 + rand() * 0.3;
      reeds.push({
        matrix: makeMatrix(
          p.x,
          p.y - 0.05,
          p.z,
          rand() * Math.PI * 2,
          (rand() - 0.5) * 0.22,
          (rand() - 0.5) * 0.22,
          sx,
          sy,
          sx,
        ),
        color: new THREE.Color(1.38 * bright, 1.06 * bright, 0.56 * bright),
      });
    }
  }
  return reeds;
}

function buildEarthMounds(): InstanceSpec[] {
  const rand = mulberry32(0x1d17e44);
  const mounds: InstanceSpec[] = [];
  const patches: [number, number, number][] = [
    // Along the dirt path edges.
    [1.25, 3.0, 0.5],
    [-1.3, 3.75, 0.5],
    [1.35, 4.5, 0.55],
    [-1.2, 5.1, 0.5],
    // Right at the plinth footing.
    [PLINTH_HALF_X + 0.14, PLINTH_HALF_Z + 0.14, 0.3],
    [-PLINTH_HALF_X - 0.14, PLINTH_HALF_Z + 0.14, 0.3],
    [PLINTH_HALF_X + 0.15, -PLINTH_HALF_Z - 0.14, 0.3],
    [-PLINTH_HALF_X - 0.14, -PLINTH_HALF_Z - 0.15, 0.3],
  ];
  // Mid-field and rim worn spots.
  let mid = 0;
  let guard = 0;
  while (mid < 5 && guard < 80) {
    guard += 1;
    const r = 0.42 + rand() * 0.45;
    const theta = rand() * Math.PI * 2;
    const x = TOP_RX * r * Math.cos(theta);
    const z = TOP_RZ * r * Math.sin(theta);
    if (inPlinth(x, z, 0.2) || onPath(x, z, 0.9)) {
      continue;
    }
    patches.push([x, z, 0.45 + rand() * 0.3]);
    mid += 1;
  }
  for (const [cx, cz, radius] of patches) {
    const count = 3 + Math.floor(rand() * 3);
    for (let i = 0; i < count; i += 1) {
      const a = rand() * Math.PI * 2;
      const rr = Math.sqrt(rand()) * radius;
      const x = cx + Math.cos(a) * rr;
      const z = cz + Math.sin(a) * rr;
      if (!insideTop(x, z, 0.94) || inPlinth(x, z, 0.01)) {
        continue;
      }
      const rx = 0.22 + rand() * 0.34;
      const rz = 0.18 + rand() * 0.3;
      const h = 0.045 + rand() * 0.065;
      const bright = 0.85 + rand() * 0.25;
      mounds.push({
        matrix: makeMatrix(
          x,
          -0.015,
          z,
          rand() * Math.PI * 2,
          0,
          0,
          rx,
          h,
          rz,
        ),
        color: new THREE.Color(1.85 * bright, 0.86 * bright, 0.54 * bright),
      });
    }
  }
  return mounds;
}

type InstancedLayerProps = {
  name: string;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  instances: readonly InstanceSpec[];
};

function InstancedLayer({
  name,
  geometry,
  material,
  instances,
}: InstancedLayerProps): JSX.Element {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const args = useMemo<
    [THREE.BufferGeometry, THREE.MeshStandardMaterial, number]
  >(() => [geometry, material, instances.length], [geometry, material, instances.length]);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (mesh === null) {
      return;
    }
    instances.forEach((instance, index) => {
      mesh.setMatrixAt(index, instance.matrix);
      mesh.setColorAt(index, instance.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor !== null) {
      mesh.instanceColor.needsUpdate = true;
    }
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [instances]);

  return (
    <instancedMesh
      ref={meshRef}
      name={name}
      args={args}
      castShadow={false}
      receiveShadow
      frustumCulled={false}
      userData={{ noMerge: true, semanticMaterial: "glazed_green" }}
    />
  );
}

/**
 * Instanced natural islet dressing for Tháp Rùa: clustered low/tall grass,
 * straw-ochre dry tufts, bank reeds and small bare-earth mounds. Like the
 * islet itself the layers follow the active finish and provenance shading
 * through the part group's material swap (`semanticMaterial: glazed_green`).
 */
export function ThapRuaIslet(): JSX.Element {
  const grassGeometry = useMemo(
    () =>
      buildBladeTuftGeometry({
        blades: 5,
        segs: 2,
        height: 0.16,
        halfWidth: 0.013,
        lean: 0.085,
        spread: 0.012,
      }),
    [],
  );
  const reedGeometry = useMemo(
    () =>
      buildBladeTuftGeometry({
        blades: 4,
        segs: 3,
        height: 0.9,
        halfWidth: 0.012,
        lean: 0.22,
        spread: 0.02,
      }),
    [],
  );
  const earthGeometry = useMemo(() => buildEarthMoundGeometry(), []);
  const tufts = useMemo(() => buildGrassTufts(), []);
  const reeds = useMemo(() => buildReeds(), []);
  const mounds = useMemo(() => buildEarthMounds(), []);
  const material = useMemo(
    () => heritageMaterial("glazed_green", "thap-rua"),
    [],
  );

  useEffect(
    () => () => {
      grassGeometry.dispose();
      reedGeometry.dispose();
      earthGeometry.dispose();
    },
    [grassGeometry, reedGeometry, earthGeometry],
  );

  return (
    <>
      <InstancedLayer
        name="thap-rua-islet-grass"
        geometry={grassGeometry}
        material={material}
        instances={tufts}
      />
      <InstancedLayer
        name="thap-rua-islet-reeds"
        geometry={reedGeometry}
        material={material}
        instances={reeds}
      />
      <InstancedLayer
        name="thap-rua-islet-earth"
        geometry={earthGeometry}
        material={material}
        instances={mounds}
      />
    </>
  );
}
