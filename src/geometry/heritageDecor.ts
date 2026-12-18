/**
 * Pure layout and gating data for the v2.1 heritage decor: five floating
 * lotus clusters on Hồ Linh Chiểu and the minimalist altar inside Liên Hoa
 * Đài. No React and no three.js here, so the placement invariants can be
 * unit tested in a node environment.
 *
 * The lotus cluster is a decorative prop, not one of the thirteen structural
 * `PartId`s: it never joins the assembly census, the provenance tiers or the
 * `Mộc bản` (wooden) finish.
 */
import * as THREE from "three";
import { derived } from "@/geometry/derived";
import { STEP_WALL_THICKNESS } from "@/geometry/dimensions";
import { stepsSpec } from "@/geometry/steps";
import { getBuilding } from "@/lib/data/load";
import { ACTIVE_MONUMENT } from "@/lib/monument";
import { getMonumentManifest } from "@/lib/monumentManifest";
import { hasMonumentDetailSpec } from "@/geometry/detailOverlaySpecs";
import type { FinishMode, ShadingMode, ViewMode } from "@/lib/store";
import { PART_STAGE, getStage, partLanded } from "@/scene/assembly";

type Vec3 = [number, number, number];

/** Public URL of the normalized lotusCluster heritage sculpt. */
export const LOTUS_CLUSTER_MODEL_URL = `${ACTIVE_MONUMENT.assets.heritageModelsBase}/lotusCluster.glb`;

/** Soft jade-green museum glaze for the lotus clusters (v2.1 spec). */
export const LOTUS_GLAZE_COLOR = "#5E7866";
export const LOTUS_GLAZE_ROUGHNESS = 0.58;
export const LOTUS_GLAZE_METALNESS = 0;

/** Dark ironwood of the minimalist altar inside Liên Hoa Đài. */
export const ALTAR_WOOD_COLOR = "#33241A";
export const ALTAR_WOOD_ROUGHNESS = 0.82;

/** Aged bronze for the incense burner and the memorial tablet. */
export const ALTAR_BRONZE_COLOR = "#8C7248";
export const ALTAR_BRONZE_ROUGHNESS = 0.45;
export const ALTAR_BRONZE_METALNESS = 0.35;

/** Minimum distance from the pond centre so nothing touches the stone pillar. */
export const LOTUS_PILLAR_CLEARANCE_M = 1.4;
/** Minimum gap between a cluster and the pond's inner brick wall. */
export const LOTUS_WALL_CLEARANCE_M = 0.7;
/**
 * Plan footprint radius of one cluster at scale 1: the normalized sculpt
 * spans about 1.38 m by 1.05 m in plan, so 0.8 m covers its reach.
 */
export const LOTUS_CLUSTER_FOOTPRINT_M = 0.8;
/** How far a cluster rides above the water plane. */
export const LOTUS_FLOAT_Y_M = 0.02;

/** The altar sits this far behind the floor centre (+z), facing the stair. */
export const SHRINE_CENTRE_Z_M = 0.55;

/** One hand-placed lotus cluster: position, yaw and gentle scale variation. */
export type LotusClusterSpot = {
  x: number;
  z: number;
  rotationYDeg: number;
  scale: number;
};

/**
 * Five asymmetric clusters floating on the pond. Every spot keeps its
 * footprint clear of the pillar ring, the stair corridor and the pond wall
 * (verified by `lotusClusterLayoutValid` in the unit tests).
 */
export const LOTUS_CLUSTERS: readonly LotusClusterSpot[] = [
  { x: -3.7, z: 2.4, rotationYDeg: 35, scale: 1.15 },
  { x: 4.2, z: 3.6, rotationYDeg: -20, scale: 0.9 },
  { x: -4.9, z: -2.8, rotationYDeg: 100, scale: 1.0 },
  { x: 3.1, z: -4.5, rotationYDeg: -70, scale: 0.85 },
  { x: 5.7, z: 0.8, rotationYDeg: 10, scale: 1.05 },
];

/**
 * World matrices for the five lotus instances: each spot's position, yaw and
 * uniform scale, lifted to `waterY + LOTUS_FLOAT_Y_M`.
 */
export function lotusClusterMatrices(waterY: number): THREE.Matrix4[] {
  const dummy = new THREE.Object3D();
  return LOTUS_CLUSTERS.map((spot) => {
    dummy.position.set(spot.x, waterY + LOTUS_FLOAT_Y_M, spot.z);
    dummy.rotation.set(0, THREE.MathUtils.degToRad(spot.rotationYDeg), 0);
    dummy.scale.setScalar(spot.scale);
    dummy.updateMatrix();
    return dummy.matrix.clone();
  });
}

/** Plan radius a cluster covers at its own scale. */
export function lotusFootprintRadius(spot: LotusClusterSpot): number {
  return LOTUS_CLUSTER_FOOTPRINT_M * spot.scale;
}

type PondClearances = {
  innerHalf: number;
  stairHalfX: number;
  stairFarZ: number;
  stairNearZ: number;
};

function pondClearances(): PondClearances {
  const building = getBuilding();
  const d = derived(building);
  const stairs = stepsSpec(building);
  return {
    innerHalf: d.pondInnerHalf,
    stairHalfX: stairs.width / 2 + STEP_WALL_THICKNESS,
    stairFarZ: stairs.startZ,
    stairNearZ: stairs.startZ + stairs.count * stairs.tread,
  };
}

/** True when the cluster's whole footprint stays outside the pillar ring. */
export function lotusClearOfPillar(spot: LotusClusterSpot): boolean {
  const reach = LOTUS_PILLAR_CLEARANCE_M + lotusFootprintRadius(spot);
  return Math.hypot(spot.x, spot.z) >= reach;
}

/** True when the cluster keeps the spec's 0.7 m gap from the pond wall. */
export function lotusWithinPond(
  spot: LotusClusterSpot,
  clearances: PondClearances = pondClearances(),
): boolean {
  const reach = lotusFootprintRadius(spot) + LOTUS_WALL_CLEARANCE_M;
  return (
    Math.abs(spot.x) <= clearances.innerHalf - reach &&
    Math.abs(spot.z) <= clearances.innerHalf - reach
  );
}

/** True when the cluster's footprint misses the stair corridor on -z. */
export function lotusClearOfStairs(
  spot: LotusClusterSpot,
  clearances: PondClearances = pondClearances(),
): boolean {
  const r = lotusFootprintRadius(spot);
  const inX =
    spot.x > -clearances.stairHalfX - r && spot.x < clearances.stairHalfX + r;
  const inZ =
    spot.z > clearances.stairFarZ - r && spot.z < clearances.stairNearZ + r;
  return !(inX && inZ);
}

/** True when every committed cluster satisfies all three placement rules. */
export function lotusClusterLayoutValid(): boolean {
  const clearances = pondClearances();
  return LOTUS_CLUSTERS.every(
    (spot) =>
      lotusClearOfPillar(spot) &&
      lotusWithinPond(spot, clearances) &&
      lotusClearOfStairs(spot, clearances),
  );
}

/** Centroid of the five clusters, used by the `heritage-lotus` shot framing. */
export function lotusClusterCentroid(): { x: number; z: number } {
  const total = LOTUS_CLUSTERS.length;
  const sum = LOTUS_CLUSTERS.reduce(
    (acc, spot) => ({ x: acc.x + spot.x, z: acc.z + spot.z }),
    { x: 0, z: 0 },
  );
  return { x: sum.x / total, z: sum.z / total };
}

/** One procedural piece of the altar: a box or a cylinder. */
export type ShrineBox = {
  kind: "wood" | "bronze";
  position: Vec3;
  size: Vec3;
};

export type ShrineCylinder = {
  kind: "bronze";
  position: Vec3;
  radius: number;
  height: number;
};

export type ShrineLayout = {
  floorTopY: number;
  centreZ: number;
  boxes: ShrineBox[];
  cylinders: ShrineCylinder[];
};

/**
 * The minimalist altar: three clean ironwood boxes (plinth, body, table top)
 * plus an aged-bronze incense burner and memorial tablet, resting exactly on
 * the Liên Hoa Đài floor and set slightly behind its centre so the interior
 * depth reads from the stair.
 */
export function shrineLayout(): ShrineLayout {
  const d = derived(getBuilding());
  const f = d.floorTopY;
  const z = SHRINE_CENTRE_Z_M;
  return {
    floorTopY: f,
    centreZ: z,
    boxes: [
      {
        kind: "wood",
        position: [0, f + 0.03, z],
        size: [1.0, 0.06, 0.44],
      },
      {
        kind: "wood",
        position: [0, f + 0.37, z],
        size: [0.88, 0.62, 0.34],
      },
      {
        kind: "wood",
        position: [0, f + 0.705, z],
        size: [1.06, 0.05, 0.46],
      },
      {
        kind: "bronze",
        position: [0, f + 0.88, z + 0.13],
        size: [0.14, 0.3, 0.025],
      },
    ],
    cylinders: [
      {
        kind: "bronze",
        position: [0, f + 0.795, z - 0.13],
        radius: 0.085,
        height: 0.13,
      },
    ],
  };
}

/**
 * Whether the decor renders at all: only in the `Hoàn thiện` finish and never
 * under provenance shading, where the tier colours must stay the only signal.
 */
export function heritageDecorRendered(
  finish: FinishMode,
  shading: ShadingMode,
): boolean {
  return finish === "heritage" && shading !== "provenance";
}

/**
 * Whether a monument mounts any finish-only decor in `Hoàn thiện`: the
 * manifest decor (Chùa Một Cột lotus and altar) or any Stage 6.5 detail
 * overlay spec (Khuê Văn Các today, or any monument whose detail manifest
 * declares `sceneOverlays`). Captures wait for it before they are ready.
 */
export function monumentHasHeritageDecor(monumentId: string): boolean {
  const decor = getMonumentManifest(monumentId).decor;
  return (
    (decor.enabled && decor.kind !== "none") ||
    hasMonumentDetailSpec(monumentId)
  );
}

/**
 * The lotus clusters appear once the pond part has landed in the build
 * assembly. They hide in explode mode, where the lifted pond would leave them
 * floating in mid-air.
 */
export function lotusDecorVisible(
  mode: ViewMode,
  buildProgress: number,
): boolean {
  if (mode === "explode") {
    return false;
  }
  if (mode !== "build") {
    return true;
  }
  return partLanded(buildProgress, getStage(PART_STAGE.pond));
}

/**
 * The altar appears once the walls stage has landed in the build assembly —
 * an altar standing in a pavilion without its railings would read as broken.
 */
export function shrineDecorVisible(
  mode: ViewMode,
  buildProgress: number,
): boolean {
  if (mode === "explode") {
    return false;
  }
  if (mode !== "build") {
    return true;
  }
  return partLanded(buildProgress, getStage(PART_STAGE.walls));
}
