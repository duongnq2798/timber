import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCULTA_PART_IDS, scultaModelUrl } from "@/geometry/scultaAssets";

const root = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const modelsDir = path.join(root, "public", "models", "chua-mot-cot");
const builderOut = path.join(root, "model-builder", "out", "chua-mot-cot");

type GlbJson = {
  nodes?: unknown[];
  materials?: unknown[];
  meshes?: {
    primitives: {
      attributes: Record<string, number>;
      material?: number;
    }[];
  }[];
  accessors?: { min?: number[]; max?: number[]; type?: string }[];
};

function parseGlb(file: string): { json: GlbJson; bounds: { min: number[]; max: number[] } } {
  const buffer = readFileSync(file);
  expect(buffer.readUInt32LE(0), file).toBe(0x46546c67);
  expect(buffer.readUInt32LE(4), file).toBe(2);
  const jsonLength = buffer.readUInt32LE(12);
  const json = JSON.parse(
    buffer.subarray(20, 20 + jsonLength).toString("utf8"),
  ) as GlbJson;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const mesh of json.meshes ?? []) {
    for (const primitive of mesh.primitives) {
      const accessor = json.accessors?.[primitive.attributes.POSITION];
      for (let axis = 0; axis < 3; axis += 1) {
        min[axis] = Math.min(min[axis], accessor?.min?.[axis] ?? Infinity);
        max[axis] = Math.max(max[axis], accessor?.max?.[axis] ?? -Infinity);
      }
    }
  }
  return { json, bounds: { min, max } };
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
      const names = (json.materials ?? []).map((material) => (material as { name?: string }).name);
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
