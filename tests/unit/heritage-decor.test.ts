import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { DROP_FRACTION, getStage } from "@/scene/assembly";
import { derived } from "@/geometry/derived";
import { STEP_WALL_THICKNESS } from "@/geometry/dimensions";
import { stepsSpec } from "@/geometry/steps";
import { getBuilding } from "@/lib/data/load";
import {
  ALTAR_BRONZE_COLOR,
  ALTAR_BRONZE_METALNESS,
  ALTAR_BRONZE_ROUGHNESS,
  LOTUS_CLUSTER_FOOTPRINT_M,
  LOTUS_CLUSTER_MODEL_URL,
  LOTUS_CLUSTERS,
  LOTUS_FLOAT_Y_M,
  LOTUS_PILLAR_CLEARANCE_M,
  LOTUS_WALL_CLEARANCE_M,
  SHRINE_CENTRE_Z_M,
  heritageDecorRendered,
  lotusClusterCentroid,
  lotusClusterLayoutValid,
  lotusClusterMatrices,
  lotusDecorVisible,
  lotusFootprintRadius,
  shrineDecorVisible,
  shrineLayout,
} from "@/geometry/heritageDecor";

const root = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "..");

type GlbNode = {
  mesh?: number;
  translation?: number[];
  scale?: number[];
};

type GlbJson = {
  materials?: { name?: string }[];
  nodes?: GlbNode[];
  meshes?: { primitives: { attributes: Record<string, number> }[] }[];
  accessors?: {
    min?: number[];
    max?: number[];
    componentType?: number;
    normalized?: boolean;
  }[];
};

/** KHR_mesh_quantization stores normalized integers; map bounds to floats. */
function normalizedDivisor(accessor: {
  componentType?: number;
  normalized?: boolean;
}): number {
  if (accessor.normalized !== true) {
    return 1;
  }
  return accessor.componentType === 5121
    ? 255
    : accessor.componentType === 5123
      ? 65535
      : 32767;
}

function parseGlbJson(file: string): GlbJson {
  const buffer = readFileSync(file);
  expect(buffer.readUInt32LE(0), file).toBe(0x46546c67);
  const jsonLength = buffer.readUInt32LE(12);
  return JSON.parse(buffer.subarray(20, 20 + jsonLength).toString("utf8")) as GlbJson;
}

describe("lotus clusters on Hồ Linh Chiểu", () => {
  it("places five asymmetric clusters with gentle scale and yaw variation", () => {
    expect(LOTUS_CLUSTERS).toHaveLength(5);
    const positions = new Set(LOTUS_CLUSTERS.map((spot) => `${spot.x},${spot.z}`));
    expect(positions.size).toBe(5);
    const rotations = new Set(LOTUS_CLUSTERS.map((spot) => spot.rotationYDeg));
    expect(rotations.size).toBe(5);
    for (const spot of LOTUS_CLUSTERS) {
      expect(spot.scale).toBeGreaterThanOrEqual(0.85);
      expect(spot.scale).toBeLessThanOrEqual(1.15);
    }
    expect(new Set(LOTUS_CLUSTERS.map((spot) => spot.scale)).size).toBeGreaterThan(1);
  });

  it("keeps every cluster off the pillar, off the stair corridor and 0.7 m inside the pond wall", () => {
    const building = getBuilding();
    const d = derived(building);
    const stairs = stepsSpec(building);
    const stairHalfX = stairs.width / 2 + STEP_WALL_THICKNESS;
    const stairFarZ = stairs.startZ;
    const stairNearZ = stairs.startZ + stairs.count * stairs.tread;

    for (const spot of LOTUS_CLUSTERS) {
      const r = LOTUS_CLUSTER_FOOTPRINT_M * spot.scale;
      expect(r).toBe(lotusFootprintRadius(spot));
      // Clear of the central stone pillar (spec: r > 1.4 m).
      expect(Math.hypot(spot.x, spot.z), `${spot.x},${spot.z}`).toBeGreaterThan(
        LOTUS_PILLAR_CLEARANCE_M,
      );
      // Clear of the stair corridor on -z.
      const overlapsStairs =
        spot.x > -stairHalfX - r &&
        spot.x < stairHalfX + r &&
        spot.z > stairFarZ - r &&
        spot.z < stairNearZ + r;
      expect(overlapsStairs, `${spot.x},${spot.z}`).toBe(false);
      // At least 0.7 m from the pond's inner brick wall.
      const reach = r + LOTUS_WALL_CLEARANCE_M;
      expect(Math.abs(spot.x), `${spot.x},${spot.z}`).toBeLessThanOrEqual(
        d.pondInnerHalf - reach,
      );
      expect(Math.abs(spot.z), `${spot.x},${spot.z}`).toBeLessThanOrEqual(
        d.pondInnerHalf - reach,
      );
    }
    expect(lotusClusterLayoutValid()).toBe(true);
  });

  it("floats just above the water datum and clusters around the pond centre", () => {
    expect(LOTUS_FLOAT_Y_M).toBeGreaterThan(0);
    expect(LOTUS_FLOAT_Y_M).toBeLessThan(0.05);
    expect(derived(getBuilding()).waterY).toBe(0);
    const centroid = lotusClusterCentroid();
    expect(Math.abs(centroid.x)).toBeLessThan(2);
    expect(Math.abs(centroid.z)).toBeLessThan(2);
  });

  it("ships the normalized lotusCluster sculpt under 250 KB with the glazed_green slot", () => {
    expect(LOTUS_CLUSTER_MODEL_URL).toBe(
      "/models/chua-mot-cot/heritage/lotusCluster.glb",
    );
    const file = path.join(root, "public", "models", "chua-mot-cot", "heritage", "lotusCluster.glb");
    expect(existsSync(file)).toBe(true);
    expect(statSync(file).size).toBeLessThanOrEqual(250 * 1024);
    const json = parseGlbJson(file);
    expect((json.materials ?? []).map((material) => material.name)).toEqual([
      "glazed_green",
    ]);
    const primitive = json.meshes?.[0]?.primitives[0];
    expect(primitive?.attributes.POSITION).toBeTypeOf("number");
    expect(primitive?.attributes.NORMAL).toBeTypeOf("number");
    expect(primitive?.attributes.TEXCOORD_0).toBeTypeOf("number");
    // The sculpt is anchored base-down at the waterline, 0.32 m tall.
    const position = json.accessors?.[primitive?.attributes.POSITION ?? -1];
    const node = json.nodes?.find((candidate) => candidate.mesh !== undefined);
    const divisor = normalizedDivisor(position ?? {});
    const scaleY = node?.scale?.[1] ?? 1;
    const offsetY = node?.translation?.[1] ?? 0;
    const lo = ((position?.min?.[1] ?? 0) / divisor) * scaleY + offsetY;
    const hi = ((position?.max?.[1] ?? 0) / divisor) * scaleY + offsetY;
    expect(lo).toBeCloseTo(0, 2);
    expect(hi).toBeCloseTo(0.32, 2);
  });
});

describe("altar inside Liên Hoa Đài", () => {
  it("rests on the floor, sits behind the centre (+z) and uses 3-5 clean shapes", () => {
    const d = derived(getBuilding());
    const layout = shrineLayout();
    expect(layout.floorTopY).toBe(d.floorTopY);
    expect(layout.centreZ).toBe(SHRINE_CENTRE_Z_M);
    expect(SHRINE_CENTRE_Z_M).toBeGreaterThan(0);
    expect(layout.boxes.length + layout.cylinders.length).toBeGreaterThanOrEqual(3);
    expect(layout.boxes.length + layout.cylinders.length).toBeLessThanOrEqual(5);

    // The lowest piece sits exactly on the floor top.
    const bottoms = [
      ...layout.boxes.map((box) => box.position[1] - box.size[1] / 2),
      ...layout.cylinders.map((cylinder) => cylinder.position[1] - cylinder.height / 2),
    ];
    expect(Math.min(...bottoms)).toBeCloseTo(d.floorTopY, 6);

    const halfFloor = d.floorSide / 2;
    for (const box of layout.boxes) {
      const [x, y, z] = box.position;
      const [w, h, depth] = box.size;
      expect(y - h / 2).toBeGreaterThanOrEqual(d.floorTopY - 1e-9);
      expect(Math.abs(x) + w / 2).toBeLessThan(halfFloor);
      expect(z + depth / 2).toBeLessThan(halfFloor);
      // Clear of the column grid (columns sit at +-columnHalf).
      expect(Math.abs(x) + w / 2).toBeLessThan(d.columnHalf);
      expect(Math.abs(z) + depth / 2).toBeLessThan(d.columnHalf);
    }
    for (const cylinder of layout.cylinders) {
      const [x, y, z] = cylinder.position;
      expect(y - cylinder.height / 2).toBeGreaterThanOrEqual(d.floorTopY - 1e-9);
      expect(Math.abs(x) + cylinder.radius).toBeLessThan(halfFloor);
      expect(Math.abs(z) + cylinder.radius).toBeLessThan(d.columnHalf);
    }
    // The wood altar carries the aged bronze tablet and burner.
    expect(layout.boxes.filter((box) => box.kind === "wood")).toHaveLength(3);
    expect(layout.boxes.filter((box) => box.kind === "bronze")).toHaveLength(1);
    expect(layout.cylinders).toHaveLength(1);
    expect(layout.cylinders[0]?.kind).toBe("bronze");
    expect(ALTAR_BRONZE_COLOR).toBe("#8C7248");
    expect(ALTAR_BRONZE_METALNESS).toBe(0.35);
    expect(ALTAR_BRONZE_ROUGHNESS).toBe(0.45);
  });
});

describe("heritage decor gating", () => {
  it("renders only in the heritage finish and never under provenance shading", () => {
    expect(heritageDecorRendered("heritage", "material")).toBe(true);
    expect(heritageDecorRendered("heritage", "provenance")).toBe(false);
    expect(heritageDecorRendered("wooden", "material")).toBe(false);
    expect(heritageDecorRendered("wooden", "provenance")).toBe(false);
  });

  it("shows the lotus only after the pond lands and the altar only after the walls land", () => {
    expect(lotusDecorVisible("overview", 0)).toBe(true);
    expect(shrineDecorVisible("overview", 0)).toBe(true);
    expect(lotusDecorVisible("explode", 1)).toBe(false);
    expect(shrineDecorVisible("explode", 1)).toBe(false);

    expect(lotusDecorVisible("build", 0)).toBe(false);
    expect(shrineDecorVisible("build", 0)).toBe(false);

    const pond = getStage("bank");
    const pondLanded = pond.start + pond.duration * DROP_FRACTION + 1e-6;
    expect(lotusDecorVisible("build", pondLanded)).toBe(true);
    expect(shrineDecorVisible("build", pondLanded)).toBe(false);

    const walls = getStage("walls");
    const wallsLanded = walls.start + walls.duration * DROP_FRACTION + 1e-6;
    expect(shrineDecorVisible("build", wallsLanded)).toBe(true);
    expect(shrineDecorVisible("build", walls.start)).toBe(false);
  });
});

describe("heritage performance guards", () => {
  const read = (rel: string): string =>
    readFileSync(path.join(root, rel), "utf8");

  it("never auto-preloads heritage maps or sculpts on the wooden mount", () => {
    const scene = read("src/scene/ChuaMotCot.tsx");
    expect(scene).not.toMatch(
      /preloadHeritageMaterials|preloadHeritageSculpts|scheduleIdleHeritagePreload/,
    );
    const parts = read("src/scene/ScultaPart.tsx");
    expect(parts).not.toMatch(/preloadHeritage/);
    const preload = parts.slice(
      parts.indexOf("export function preloadScultaParts"),
      parts.indexOf("if (typeof window"),
    );
    expect(preload).toContain("SCULTA_PART_IDS");
    expect(preload).not.toMatch(/heritage|LOTUS/);
  });

  it("places the five lotus instances at the committed spots", () => {
    const waterY = derived(getBuilding()).waterY;
    const matrices = lotusClusterMatrices(waterY);
    expect(matrices).toHaveLength(LOTUS_CLUSTERS.length);
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    matrices.forEach((matrix, index) => {
      matrix.decompose(position, rotation, scale);
      const spot = LOTUS_CLUSTERS[index]!;
      expect(position.x).toBeCloseTo(spot.x, 6);
      expect(position.y).toBeCloseTo(waterY + LOTUS_FLOAT_Y_M, 6);
      expect(position.z).toBeCloseTo(spot.z, 6);
      expect(scale.x).toBeCloseTo(spot.scale, 6);
      expect(scale.y).toBeCloseTo(spot.scale, 6);
      expect(scale.z).toBeCloseTo(spot.scale, 6);
      const expected = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        THREE.MathUtils.degToRad(spot.rotationYDeg),
      );
      expect(Math.abs(rotation.dot(expected))).toBeCloseTo(1, 6);
    });
  });

  it("draws the lotus clusters with one instanced mesh outside the shadow pass", () => {
    const decor = read("src/scene/HeritageDecor.tsx");
    expect(decor.match(/<instancedMesh/g)).toHaveLength(1);
    expect(decor).toContain("LOTUS_CLUSTERS.length");
    expect(decor).not.toMatch(/gltf\.scene\.clone/);
    // Lotus clusters and every altar mesh skip casting into the shadow map.
    expect(decor.match(/castShadow=\{false\}/g)).toHaveLength(3);
    expect(decor).not.toMatch(/castShadow\s*$/m);
  });
});
