import * as THREE from "three";
import { kvcDatums, type KvcDatums } from "@/geometry/kvcDetails";

/**
 * The 96 turned con tiện spindles of the Khuê Văn Các gallery balustrade.
 *
 * `balustrade.glb` carries only the rails and corner posts; the spindles are
 * one GPU InstancedMesh of a single lathe profile, mounted inside the
 * balustrade part group so every finish, provenance shading, the selection
 * highlight, explode and the build timeline treat them as part of the
 * balustrade. Placements are in the Sculta part frame (three.js Y-up, before
 * the monument's `scultaModelRotationY`).
 */

/** Part that hosts the spindles. */
export const KVC_BALUSTER_HOST = "balustrade";

/** Rail and spindle constants mirrored from model-builder/src/khue-van-cac/parts/gallery.ts. */
export const KVC_RAIL = {
  inset: 0.06,
  height: 0.08,
  postSize: 0.12,
} as const;
const WELD = 0.01;

export const KVC_BALUSTER_SPACING = 0.2;
/** Radial segments of the lathe: rounder close-up profile than the old baked segs=6. */
export const KVC_BALUSTER_SEGMENTS = 10;

/** Unit-height turned baluster (con tiện) profile: radius, height fraction. */
export const KVC_BALUSTER_PROFILE: readonly (readonly [number, number])[] = [
  [0.028, 0],
  [0.042, 0.06],
  [0.026, 0.25],
  [0.02, 0.5],
  [0.04, 0.78],
  [0.03, 1],
];

export type KvcBalusterLayout = {
  /** Spindle foot height, sunk `WELD` into the bottom rail. */
  baseY: number;
  /** Spindle height, reaching `WELD` into the top rail. */
  height: number;
  /** Plan positions (x, z) of every spindle centre. */
  spots: [number, number][];
};

/** Spindle spots along the four rails, evenly spaced between the corner posts. */
export function kvcBalusterLayout(datums: KvcDatums = kvcDatums()): KvcBalusterLayout {
  const r = datums.galleryHalf - KVC_RAIL.inset;
  const usable = 2 * r - KVC_RAIL.postSize;
  const count = Math.max(1, Math.round(usable / KVC_BALUSTER_SPACING));
  const along = Array.from({ length: count }, (_, i) => -usable / 2 + ((i + 0.5) * usable) / count);
  const spots = along.flatMap((t): [number, number][] => [
    [t, r],
    [t, -r],
    [-r, t],
    [r, t],
  ]);
  return {
    baseY: datums.galleryTop + KVC_RAIL.height - WELD,
    height: datums.railingHeight - 2 * KVC_RAIL.height + 2 * WELD,
    spots,
  };
}

/** One instance matrix per spindle. */
export function kvcBalusterMatrices(layout: KvcBalusterLayout = kvcBalusterLayout()): THREE.Matrix4[] {
  return layout.spots.map(([x, z]) => new THREE.Matrix4().makeTranslation(x, layout.baseY, z));
}

/**
 * The shared spindle lathe in metres, foot at y = 0. Both ends sit inside the
 * rails, so the lathe stays open (no caps) and costs
 * `(profile - 1) * segments * 2` triangles.
 */
export function kvcBalusterGeometry(height: number = kvcBalusterLayout().height): THREE.LatheGeometry {
  const points = KVC_BALUSTER_PROFILE.map(([radius, h]) => new THREE.Vector2(radius, h * height));
  const geometry = new THREE.LatheGeometry(points, KVC_BALUSTER_SEGMENTS);
  geometry.name = "kvc-baluster";
  return geometry;
}
