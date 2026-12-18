import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import {
  HERITAGE_SCULPT_MODEL_BASE,
  HERITAGE_SCULPT_PART_IDS,
  SCULTA_PART_IDS,
  heritageModelUrl,
  scultaGeometryUrl,
  scultaModelUrl,
} from "@/geometry/scultaAssets";

const root = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const modelsDir = path.join(root, "public", "models", "chua-mot-cot");
const heritageDir = path.join(modelsDir, "heritage");
const builderOut = path.join(root, "model-builder", "out", "chua-mot-cot");

type GlbNode = {
  mesh?: number;
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  matrix?: number[];
  children?: number[];
};

type GlbJson = {
  nodes?: GlbNode[];
  materials?: { name?: string }[];
  meshes?: {
    primitives: {
      attributes: Record<string, number>;
      material?: number;
    }[];
  }[];
  accessors?: {
    min?: number[];
    max?: number[];
    type?: string;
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
  switch (accessor.componentType) {
    case 5120:
      return 127;
    case 5121:
      return 255;
    case 5122:
      return 32767;
    case 5123:
      return 65535;
    default:
      return 1;
  }
}

function positionBounds(
  json: GlbJson,
  accessorIndex: number | undefined,
): { lo: number[]; hi: number[] } | null {
  const accessor = accessorIndex === undefined ? undefined : json.accessors?.[accessorIndex];
  const min = accessor?.min;
  const max = accessor?.max;
  if (accessor === undefined || min === undefined || max === undefined) {
    return null;
  }
  const divisor = normalizedDivisor(accessor);
  return {
    lo: min.map((value) => value / divisor),
    hi: max.map((value) => value / divisor),
  };
}

function parseGlb(file: string): { json: GlbJson; bounds: { min: number[]; max: number[] } } {
  const buffer = readFileSync(file);
  expect(buffer.readUInt32LE(0), file).toBe(0x46546c67);
  expect(buffer.readUInt32LE(4), file).toBe(2);
  expect(buffer.readUInt32LE(8), file).toBe(buffer.length);
  expect(buffer.readUInt32LE(16), file).toBe(0x4e4f534a);
  const jsonLength = buffer.readUInt32LE(12);
  const json = JSON.parse(
    buffer.subarray(20, 20 + jsonLength).toString("utf8"),
  ) as GlbJson;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const mesh of json.meshes ?? []) {
    for (const primitive of mesh.primitives) {
      const bounds = positionBounds(json, primitive.attributes.POSITION);
      for (let axis = 0; axis < 3; axis += 1) {
        min[axis] = Math.min(min[axis], bounds?.lo[axis] ?? Infinity);
        max[axis] = Math.max(max[axis], bounds?.hi[axis] ?? -Infinity);
      }
    }
  }
  return { json, bounds: { min, max } };
}

function nodeLocalMatrix(node: GlbNode): THREE.Matrix4 {
  if (node.matrix !== undefined) {
    return new THREE.Matrix4().fromArray(node.matrix);
  }
  const position = new THREE.Vector3().fromArray(node.translation ?? [0, 0, 0]);
  const rotation = new THREE.Quaternion().fromArray(node.rotation ?? [0, 0, 0, 1]);
  const scale = new THREE.Vector3().fromArray(node.scale ?? [1, 1, 1]);
  return new THREE.Matrix4().compose(position, rotation, scale);
}

/** World-space bounds of every mesh node, with node transforms applied. */
function worldBounds(json: GlbJson): { min: THREE.Vector3; max: THREE.Vector3 } {
  const nodes = json.nodes ?? [];
  const parent = new Map<number, number>();
  nodes.forEach((node, index) => {
    for (const child of node.children ?? []) {
      parent.set(child, index);
    }
  });
  const worlds = new Map<number, THREE.Matrix4>();
  const worldFor = (index: number): THREE.Matrix4 => {
    const cached = worlds.get(index);
    if (cached !== undefined) {
      return cached;
    }
    const local = nodeLocalMatrix(nodes[index]);
    const parentIndex = parent.get(index);
    const world =
      parentIndex === undefined
        ? local
        : new THREE.Matrix4().multiplyMatrices(worldFor(parentIndex), local);
    worlds.set(index, world);
    return world;
  };
  const boundsForNode = (index: number): THREE.Box3 => {
    const node = nodes[index];
    const box = new THREE.Box3();
    if (node?.mesh === undefined) {
      return box;
    }
    const world = worldFor(index);
    for (const primitive of json.meshes?.[node.mesh]?.primitives ?? []) {
      const bounds = positionBounds(json, primitive.attributes.POSITION);
      if (bounds === null) {
        continue;
      }
      for (let corner = 0; corner < 8; corner += 1) {
        const point = new THREE.Vector3(
          corner & 1 ? bounds.hi[0] : bounds.lo[0],
          corner & 2 ? bounds.hi[1] : bounds.lo[1],
          corner & 4 ? bounds.hi[2] : bounds.lo[2],
        ).applyMatrix4(world);
        box.expandByPoint(point);
      }
    }
    return box;
  };
  const min = new THREE.Vector3(Infinity, Infinity, Infinity);
  const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  nodes.forEach((_, index) => {
    const box = boundsForNode(index);
    if (!box.isEmpty()) {
      min.min(box.min);
      max.max(box.max);
    }
  });
  return { min, max };
}

/** World-space bounds of a single mesh node (transform applied). */
function nodeWorldBounds(json: GlbJson, index: number): THREE.Box3 {
  const node = json.nodes?.[index];
  const box = new THREE.Box3();
  if (node?.mesh === undefined) {
    return box;
  }
  const world = nodeLocalMatrix(node);
  for (const primitive of json.meshes?.[node.mesh]?.primitives ?? []) {
    const bounds = positionBounds(json, primitive.attributes.POSITION);
    if (bounds === null) {
      continue;
    }
    for (let corner = 0; corner < 8; corner += 1) {
      const point = new THREE.Vector3(
        corner & 1 ? bounds.hi[0] : bounds.lo[0],
        corner & 2 ? bounds.hi[1] : bounds.lo[1],
        corner & 4 ? bounds.hi[2] : bounds.lo[2],
      ).applyMatrix4(world);
      box.expandByPoint(point);
    }
  }
  return box;
}

describe("synced Sculta assets in public/models/chua-mot-cot", () => {
  it("ships all thirteen GLBs and the CAD blueprint", () => {
    expect(SCULTA_PART_IDS).toHaveLength(13);
    for (const id of SCULTA_PART_IDS) {
      expect(scultaModelUrl(id)).toBe(`/models/chua-mot-cot/${id}.glb`);
      const file = path.join(modelsDir, `${id}.glb`);
      expect(existsSync(file), id).toBe(true);
      expect(statSync(file).size).toBe(
        statSync(path.join(builderOut, "parts", `${id}.glb`)).size,
      );
    }
    const blueprint = path.join(modelsDir, "blueprint.svg");
    expect(existsSync(blueprint)).toBe(true);
    expect(readFileSync(blueprint, "utf8")).toContain("<svg");
  });

  it("carries the semantic material slots with normals and UVs, Y-up", () => {
    const expected: Record<string, string[]> = {
      pond: ["glazed_green", "lime_plaster", "pond_water"],
      pillar: ["limestone"],
      steps: ["brick_tread", "lime_plaster"],
      gate: ["lim_wood"],
      struts: ["lim_wood"],
      floorFrame: ["lim_wood"],
      columns: ["lim_wood"],
      beams: ["lim_wood"],
      walls: ["lim_wood"],
      roofFrame: ["lim_wood", "lime_plaster"],
      roofTiles: ["lime_plaster", "terracotta_tile"],
      dauDao: ["lime_plaster"],
      ridgeOrnament: ["lime_plaster"],
    };
    let total = 0;
    for (const id of SCULTA_PART_IDS) {
      const file = path.join(modelsDir, `${id}.glb`);
      total += statSync(file).size;
      const { json } = parseGlb(file);
      const names = (json.materials ?? []).map((material) => material.name);
      expect([...names].sort(), id).toEqual([...(expected[id] ?? [])].sort());
      expect(json.nodes, id).toHaveLength(expected[id]?.length ?? 0);
      expect(json.meshes, id).toHaveLength(expected[id]?.length ?? 0);
      for (const mesh of json.meshes ?? []) {
        const primitive = mesh.primitives[0];
        expect(primitive?.attributes.POSITION, id).toBeTypeOf("number");
        expect(primitive?.attributes.NORMAL, id).toBeTypeOf("number");
        expect(primitive?.attributes.TEXCOORD_0, id).toBeTypeOf("number");
        expect(primitive?.attributes.TANGENT, id).toBeTypeOf("number");
        expect(primitive?.material, id).toBeTypeOf("number");
      }
    }
    expect(total).toBeLessThanOrEqual(2.5 * 1024 * 1024);
  });

  it("stands Y-up with the pond underside at -0.24 and the stair on glTF +Z", () => {
    const pond = parseGlb(path.join(modelsDir, "pond.glb")).bounds;
    expect(pond.min[1]).toBeCloseTo(-0.24, 3);
    expect(pond.max[1]).toBeCloseTo(1.68, 2);
    const pillar = parseGlb(path.join(modelsDir, "pillar.glb")).bounds;
    expect(pillar.min[1]).toBeCloseTo(0, 3);
    expect(pillar.max[1]).toBeCloseTo(4, 3);
    const steps = parseGlb(path.join(modelsDir, "steps.glb")).bounds;
    expect(steps.min[2]).toBeGreaterThan(0);
    expect(steps.max[2]).toBeCloseTo(7.51, 2);
    const ridge = parseGlb(path.join(modelsDir, "ridgeOrnament.glb")).bounds;
    expect(ridge.max[1]).toBeCloseTo(8.492, 2);
  });
});

describe("heritage sculpt asset selection (v1.6)", () => {
  it("maps only ridgeOrnament and dauDao to heritage GLB URLs", () => {
    expect(HERITAGE_SCULPT_PART_IDS).toEqual(["ridgeOrnament", "dauDao"]);
    expect(HERITAGE_SCULPT_MODEL_BASE).toBe("/models/chua-mot-cot/heritage");
    expect(
      SCULTA_PART_IDS.filter((id) => heritageModelUrl(id) !== null).sort(),
    ).toEqual([...HERITAGE_SCULPT_PART_IDS].sort());
    for (const id of SCULTA_PART_IDS) {
      const url = heritageModelUrl(id);
      if (id === "ridgeOrnament" || id === "dauDao") {
        expect(url, id).toBe(`/models/chua-mot-cot/heritage/${id}.glb`);
      } else {
        expect(url, id).toBeNull();
      }
    }
  });

  it("picks the heritage GLB only in heritage finish and the CAD GLB otherwise", () => {
    for (const id of SCULTA_PART_IDS) {
      const heritage = heritageModelUrl(id);
      expect(scultaGeometryUrl(id, "wooden"), id).toBe(scultaModelUrl(id));
      expect(scultaGeometryUrl(id, "materials"), id).toBe(scultaModelUrl(id));
      expect(scultaGeometryUrl(id, "heritage"), id).toBe(
        heritage ?? scultaModelUrl(id),
      );
    }
  });
});

describe("normalized heritage sculpts in public/models/chua-mot-cot/heritage", () => {
  const maxBytes = 500 * 1024;
  const files: Record<string, string> = {
    ridgeOrnament: path.join(heritageDir, "ridgeOrnament.glb"),
    dauDao: path.join(heritageDir, "dauDao.glb"),
  };

  it("ships both GLBs at <= 500 KB with lime_plaster UV primitives", () => {
    for (const id of HERITAGE_SCULPT_PART_IDS) {
      const file = files[id];
      expect(existsSync(file), id).toBe(true);
      expect(statSync(file).size, id).toBeLessThanOrEqual(maxBytes);
      const { json } = parseGlb(file);
      expect(
        (json.materials ?? []).map((material) => material.name),
        id,
      ).toEqual(["lime_plaster"]);
      expect(json.meshes?.length, id).toBeGreaterThanOrEqual(1);
      for (const mesh of json.meshes ?? []) {
        expect(mesh.primitives.length, id).toBeGreaterThanOrEqual(1);
        for (const primitive of mesh.primitives) {
          expect(primitive.attributes.POSITION, id).toBeTypeOf("number");
          expect(primitive.attributes.NORMAL, id).toBeTypeOf("number");
          expect(primitive.attributes.TEXCOORD_0, id).toBeTypeOf("number");
          expect(primitive.material, id).toBeTypeOf("number");
        }
      }
    }
  });

  it("seats ridgeOrnament across X = +/-1.25 with its base at Y = 7.885", () => {
    const { json } = parseGlb(files.ridgeOrnament);
    const { min, max } = worldBounds(json);
    expect(min.x).toBeCloseTo(-1.25, 2);
    expect(max.x).toBeCloseTo(1.25, 2);
    expect(min.y).toBeCloseTo(7.885, 2);
    expect(max.y).toBeGreaterThan(min.y + 0.4);
    expect((min.z + max.z) / 2).toBeCloseTo(0, 2);
  });

  it("places four dauDao nodes on the roof corners sharing one mesh, each curl pointing outward", () => {
    const { json } = parseGlb(files.dauDao);
    const nodes = json.nodes ?? [];
    const meshNodes = nodes
      .map((node, index) => ({ node, index }))
      .filter(({ node }) => node.mesh !== undefined);
    expect(meshNodes).toHaveLength(4);
    expect(json.meshes).toHaveLength(1);
    const meshIndex = meshNodes[0].node.mesh;
    expect(meshNodes.every(({ node }) => node.mesh === meshIndex)).toBe(true);

    const corners = new Set<string>();
    const rotations = new Set<string>();
    for (const { node, index } of meshNodes) {
      const [x, y, z] = node.translation ?? [];
      // All four nodes sit on the same square corner ring: |x| == |z| = centre.
      expect(Math.abs(x)).toBeGreaterThan(2.0);
      expect(Math.abs(x)).toBeLessThan(2.2);
      expect(Math.abs(Math.abs(x) - Math.abs(z))).toBeLessThan(0.01);
      expect(y).toBeGreaterThan(6.925);
      const sx = Math.sign(x);
      const sz = Math.sign(z);
      corners.add(`${sx},${sz}`);

      // The sculpted base meets the roof corner cap at Y = 6.925.
      const bounds = nodeWorldBounds(json, index);
      expect(bounds.min.y).toBeCloseTo(6.925, 2);
      expect(bounds.max.y).toBeGreaterThan(bounds.min.y + 0.3);

      const matrix = nodeLocalMatrix(node);
      const rotation = new THREE.Quaternion();
      matrix.decompose(new THREE.Vector3(), rotation, new THREE.Vector3());
      const round = (value: number) => {
        const rounded = Math.round(value * 1e4) / 1e4;
        return rounded === 0 ? 0 : rounded;
      };
      const canonical = [rotation.x, rotation.y, rotation.z, rotation.w]
        .map(round)
        .join(",");
      const flipped = [rotation.x, rotation.y, rotation.z, rotation.w]
        .map((value) => round(-value))
        .join(",");
      rotations.add([canonical, flipped].sort()[0]);

      const outward = new THREE.Vector3(1, 0, 0).applyQuaternion(rotation);
      expect(outward.x).toBeCloseTo(sx / Math.SQRT2, 2);
      expect(outward.z).toBeCloseTo(sz / Math.SQRT2, 2);
      expect(outward.y).toBeCloseTo(0, 2);
    }
    expect(corners.size).toBe(4);
    expect(rotations.size).toBe(4);
  });
});
