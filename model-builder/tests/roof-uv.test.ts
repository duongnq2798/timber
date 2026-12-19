import { beforeAll, describe, expect, it } from "vitest";
import { loadSculta, type ScultaEngine } from "sculta-3d";
import { loadGlbTriangles } from "../../orchestrator/src/silhouette/project";
import { loadThapRuaData, thapRuaDimensions } from "../src/thap-rua/data";
import { roofFinialsHeritageScript } from "../src/thap-rua/heritage";
import { thapRuaModel } from "../src/thap-rua/model";
import { tier1ArcadePart, tier2ArcadePart } from "../src/thap-rua/parts/arcade";
import { tier3ChamberPart } from "../src/thap-rua/parts/chamber";
import { curvedRoofPart, roofFinialsPart } from "../src/thap-rua/parts/roof";
import {
  applyThapRuaRoofUv,
  compactGlbWithUv,
  MAX_ROOF_GLB_BYTES,
  obliqueProjectionMetres,
  obliqueUv,
  ROOF_PROJECTION_AXES,
  stripUnwrapOps,
  usesGeneratedRoofUv,
} from "../src/thap-rua/roof-uv";
import { semanticPartScript } from "../src/thap-rua/script";

const SIZE_LIMIT_BYTES = 500 * 1024;

interface Accessor {
  bufferView?: number;
  byteOffset?: number;
  componentType?: number;
  normalized?: boolean;
  count?: number;
  type?: string;
}

interface GltfJson {
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  materials?: { name: string }[];
  nodes?: { translation?: number[]; rotation?: number[]; scale?: number[]; matrix?: number[] }[];
  meshes?: { primitives: { attributes: Record<string, number>; indices?: number }[] }[];
  accessors?: Accessor[];
  bufferViews?: { byteOffset?: number; byteLength?: number; byteStride?: number }[];
}

function parseGlb(bytes: Uint8Array): { json: GltfJson; binary: DataView } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(
    new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)),
  ) as GltfJson;
  const binStart = 20 + jsonLength + 8;
  return {
    json,
    binary: new DataView(bytes.buffer, bytes.byteOffset + binStart, bytes.byteLength - binStart),
  };
}

function readVec3(json: GltfJson, binary: DataView, accessorIndex: number): number[] {
  const accessor = json.accessors?.[accessorIndex];
  const view = json.bufferViews?.[accessor?.bufferView ?? -1];
  const base = (view?.byteOffset ?? 0) + (accessor?.byteOffset ?? 0);
  const stride = view?.byteStride ?? 12;
  const out: number[] = [];
  for (let i = 0; i < (accessor?.count ?? 0); i += 1) {
    for (let axis = 0; axis < 3; axis += 1) {
      out.push(binary.getFloat32(base + i * stride + axis * 4, true));
    }
  }
  return out;
}

function readNormals(json: GltfJson, binary: DataView, accessorIndex: number): number[][] {
  const accessor = json.accessors?.[accessorIndex]!;
  const view = json.bufferViews?.[accessor.bufferView ?? -1]!;
  const base = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const stride = view.byteStride ?? (accessor.componentType === 5126 ? 12 : 4);
  const out: number[][] = [];
  for (let i = 0; i < (accessor.count ?? 0); i += 1) {
    out.push(
      [0, 1, 2].map((axis) =>
        accessor.componentType === 5126
          ? binary.getFloat32(base + i * stride + axis * 4, true)
          : binary.getInt8(base + i * stride + axis) / 127,
      ),
    );
  }
  return out;
}

function readTangents(json: GltfJson, binary: DataView, accessorIndex: number): number[][] {
  const accessor = json.accessors?.[accessorIndex]!;
  const view = json.bufferViews?.[accessor.bufferView ?? -1]!;
  const base = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const stride = view.byteStride ?? 4;
  const out: number[][] = [];
  for (let i = 0; i < (accessor.count ?? 0); i += 1) {
    out.push(
      [0, 1, 2, 3].map((axis) => binary.getInt8(base + i * stride + axis) / 127),
    );
  }
  return out;
}

const data = loadThapRuaData();
const d = thapRuaDimensions(data);
let engine: ScultaEngine;

beforeAll(async () => {
  engine = await loadSculta();
});

describe("Tháp Rùa roof UV generation", () => {
  it("strips only unwrap ops and targets only the generated-UV parts", () => {
    for (const name of ["tier1Arcade", "tier2Arcade", "tier3Chamber", "curvedRoof", "roofFinials"]) {
      expect(usesGeneratedRoofUv(name), name).toBe(true);
    }
    expect(usesGeneratedRoofUv("tier1Balustrade")).toBe(false);
    expect(usesGeneratedRoofUv("basePlinth")).toBe(false);
    expect(stripUnwrapOps('a = box(1, 1, 1)\n  | unwrap()\n  | mat("x")\n')).toBe(
      'a = box(1, 1, 1)\n  | mat("x")\n',
    );
  });

  it("omits unwrap from generated-UV semantic scripts only", () => {
    const semantic = thapRuaModel(data).semanticScripts();
    for (const name of ["tier1Arcade", "tier2Arcade", "tier3Chamber", "curvedRoof", "roofFinials"]) {
      expect(semantic[name], name).not.toContain("unwrap()");
    }
    expect(semantic.tier1Balustrade).toContain("unwrap()");
    expect(semantic.tier1Arcade).toContain('mat("lime_plaster"');
    expect(semantic.tier2Arcade).toContain('mat("lime_plaster"');
    expect(semantic.tier3Chamber).toContain('mat("lime_plaster"');
    expect(semantic.tier3Chamber).toContain('mat("terracotta_tile"');
    expect(semantic.curvedRoof).toContain('mat("terracotta_tile"');
    expect(semantic.curvedRoof).toContain('mat("lime_plaster"');
    expect(semantic.roofFinials).toContain('mat("limestone"');
    const fallback = semanticPartScript({
      name: "tier1Balustrade",
      tone: { material: "lime_plaster", color: [0.8, 0.78, 0.72], roughness: 0.9 },
      pieces: [{ material: "lime_plaster", comment: "wall", members: ["box(1, 1, 1)"] }],
    });
    expect(fallback).toContain("unwrap()");
  });

  it("projects UVs deterministically from positions in metres", () => {
    const origin: [number, number, number] = [0, 0, 0];
    const bounds = { minU: -1, maxU: 1, minV: -1, maxV: 1 };
    expect(obliqueProjectionMetres(origin)).toEqual([0, 0]);
    expect(obliqueUv(origin, bounds)).toEqual([0.5, 0.5]);
    expect(obliqueUv(origin, bounds)).toEqual(obliqueUv(origin, bounds));
    const [u, v] = obliqueProjectionMetres([0.7, 8.1, -0.4]);
    expect(Math.hypot(u, v)).toBeLessThanOrEqual(Math.hypot(0.7, 8.1, -0.4) + 1e-9);
    expect(obliqueUv([0.7, 8.1, -0.4], { minU: u, maxU: u + 1, minV: v, maxV: v + 1 })).toEqual([
      0,
      0,
    ]);
  });

  it("writes UVs while preserving Float32 geometry, material slots and the size budget", () => {
    const cases: {
      name: string;
      script: string;
      materials: string[];
      tangents: boolean;
      limit?: number;
    }[] = [
      {
        name: "tier1Arcade",
        script: semanticPartScript(tier1ArcadePart(d)),
        materials: ["lime_plaster"],
        tangents: true,
      },
      {
        name: "tier2Arcade",
        script: semanticPartScript(tier2ArcadePart(d)),
        materials: ["lime_plaster"],
        tangents: true,
      },
      {
        name: "tier3Chamber",
        script: semanticPartScript(tier3ChamberPart(d)),
        materials: ["lime_plaster", "terracotta_tile"],
        tangents: true,
      },
      {
        name: "curvedRoof",
        script: semanticPartScript(curvedRoofPart(d)),
        materials: ["lime_plaster", "terracotta_tile"],
        tangents: true,
      },
      {
        name: "roofFinials",
        script: semanticPartScript(roofFinialsPart(d)),
        materials: ["limestone"],
        tangents: true,
      },
      {
        name: "heritage",
        script: stripUnwrapOps(roofFinialsHeritageScript(data)),
        materials: ["limestone"],
        tangents: false,
        limit: SIZE_LIMIT_BYTES,
      },
    ];
    for (const entry of cases) {
      expect(entry.script, entry.name).not.toContain("unwrap");
      const session = engine.createSession();
      const observation = session.eval(entry.script, { strict: true });
      expect(observation.ok, entry.name).toBe(true);
      const raw = Buffer.from(session.exportSceneBytes("glb"));
      session.free();

      const compact = compactGlbWithUv(raw, { tangents: entry.tangents });
      if (entry.limit !== undefined) {
        expect(compact.byteLength, entry.name).toBeLessThanOrEqual(entry.limit);
      }
      expect(
        Buffer.from(compactGlbWithUv(raw, { tangents: entry.tangents })).equals(
          Buffer.from(compact),
        ),
        entry.name,
      ).toBe(true);

      const { json, binary } = parseGlb(compact);
      const source = parseGlb(raw);
      expect(json.materials?.map((material) => material.name), entry.name).toEqual(entry.materials);
      expect(json.extensionsUsed, entry.name).toContain("KHR_mesh_quantization");
      for (const node of json.nodes ?? []) {
        expect(node.translation, entry.name).toBeUndefined();
        expect(node.rotation, entry.name).toBeUndefined();
        expect(node.scale, entry.name).toBeUndefined();
        expect(node.matrix, entry.name).toBeUndefined();
      }
      for (const [meshIndex, mesh] of (json.meshes ?? []).entries()) {
        const primitive = mesh.primitives[0]!;
        const sourcePrimitive = source.json.meshes?.[meshIndex]?.primitives[0]!;
        for (const [attribute, index] of Object.entries(primitive.attributes)) {
          const accessor = json.accessors?.[index];
          if (attribute === "POSITION") {
            expect(accessor).toMatchObject({ componentType: 5126, type: "VEC3" });
            expect(accessor?.normalized).toBeUndefined();
          } else if (attribute === "NORMAL") {
            if (accessor?.componentType === 5120) {
              expect(accessor).toMatchObject({ normalized: true, type: "VEC3" });
              const view = json.bufferViews?.[accessor.bufferView ?? -1];
              expect(view?.byteStride).toBe(4);
            } else {
              expect(accessor).toMatchObject({ componentType: 5126, type: "VEC3" });
              expect(accessor?.normalized).toBeUndefined();
            }
          } else if (attribute === "TEXCOORD_0") {
            expect(accessor).toMatchObject({
              componentType: 5123,
              normalized: true,
              type: "VEC2",
            });
          } else if (attribute === "TANGENT") {
            expect(accessor).toMatchObject({
              componentType: 5120,
              normalized: true,
              type: "VEC4",
            });
          }
        }
        // Float32 POSITION is always bit-for-bit the Sculta export.
        expect(
          readVec3(json, binary, primitive.attributes.POSITION!),
          entry.name,
        ).toEqual(readVec3(source.json, source.binary, sourcePrimitive.attributes.POSITION!));
        const normalAccessor = json.accessors?.[primitive.attributes.NORMAL!];
        if (normalAccessor?.componentType === 5126) {
          expect(
            readVec3(json, binary, primitive.attributes.NORMAL!),
            entry.name,
          ).toEqual(readVec3(source.json, source.binary, sourcePrimitive.attributes.NORMAL!));
        }

        const uvIndex = primitive.attributes.TEXCOORD_0!;
        const uvAccessor = json.accessors?.[uvIndex]!;
        const uvView = json.bufferViews?.[uvAccessor.bufferView ?? -1];
        const uvBase = (uvView?.byteOffset ?? 0) + (uvAccessor.byteOffset ?? 0);
        const stride = uvView?.byteStride ?? 4;
        let min = 65535;
        let max = 0;
        for (let i = 0; i < (uvAccessor.count ?? 0); i += 1) {
          for (let component = 0; component < 2; component += 1) {
            const value = binary.getUint16(uvBase + i * stride + component * 2, true);
            if (value < min) min = value;
            if (value > max) max = value;
          }
        }
        expect(min).toBeGreaterThanOrEqual(0);
        expect(max).toBeLessThanOrEqual(65535);
        expect(max).toBeGreaterThan(min);
        expect(json.accessors?.[primitive.indices ?? -1]?.componentType).toBe(5123);

        const tangentIndex = primitive.attributes.TANGENT;
        if (entry.tangents) {
          expect(tangentIndex, entry.name).toBeTypeOf("number");
          const normals = readNormals(json, binary, primitive.attributes.NORMAL!);
          const tangents = readTangents(json, binary, tangentIndex!);
          expect(tangents.length).toBe(normals.length);
          for (let vertex = 0; vertex < tangents.length; vertex += 1) {
            const n = normals[vertex]!;
            const [tx, ty, tz, w] = tangents[vertex]!;
            const nLength = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
            const unitN = [n[0]! / nLength, n[1]! / nLength, n[2]! / nLength];
            const t = [tx!, ty!, tz!];
            expect(Math.abs(Math.hypot(...t) - 1), entry.name).toBeLessThan(0.02);
            expect(
              Math.abs(t[0]! * unitN[0]! + t[1]! * unitN[1]! + t[2]! * unitN[2]!),
              entry.name,
            ).toBeLessThan(0.02);
            expect(Math.abs(w!), entry.name).toBe(1);
            // Handedness: cross(normal, tangent) * w follows the projected V axis.
            const crossNT = [
              unitN[1]! * t[2]! - unitN[2]! * t[1]!,
              unitN[2]! * t[0]! - unitN[0]! * t[2]!,
              unitN[0]! * t[1]! - unitN[1]! * t[0]!,
            ];
            const vDotN =
              ROOF_PROJECTION_AXES.v[0] * unitN[0]! +
              ROOF_PROJECTION_AXES.v[1] * unitN[1]! +
              ROOF_PROJECTION_AXES.v[2] * unitN[2]!;
            const projectedV = ROOF_PROJECTION_AXES.v.map(
              (value, axis) => value - unitN[axis]! * vDotN,
            );
            const alignment =
              crossNT[0]! * projectedV[0]! +
              crossNT[1]! * projectedV[1]! +
              crossNT[2]! * projectedV[2]!;
            if (Math.abs(alignment) > 0.05) {
              expect(Math.sign(alignment) * w!, entry.name).toBe(1);
            }
          }
        } else {
          expect(tangentIndex, entry.name).toBeUndefined();
        }
      }

      const before = loadGlbTriangles(raw);
      const after = loadGlbTriangles(compact);
      expect(after.vertexCount).toBe(before.vertexCount);
      expect(after.triangleCount).toBe(before.triangleCount);
      expect(Array.from(after.triangles)).toEqual(Array.from(before.triangles));
      expect(Array.from(after.positions)).toEqual(Array.from(before.positions));
    }
  });

  it("quantizes NORMAL only when the Float32 output would exceed 500 KiB", () => {
    const vertexCount = 19000;
    const positions = new Float32Array(vertexCount * 3);
    const normals = new Float32Array(vertexCount * 3);
    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      positions[vertex * 3] = (vertex % 100) * 0.01;
      positions[vertex * 3 + 1] = 8 + (vertex % 7) * 0.1;
      positions[vertex * 3 + 2] = Math.floor(vertex / 100) * 0.01;
      normals[vertex * 3] = 0;
      normals[vertex * 3 + 1] = 0.6;
      normals[vertex * 3 + 2] = 0.8;
    }
    const indices = new Uint16Array([0, 1, 2, 3, 4, 5]);
    const bin = new Uint8Array(vertexCount * 24 + indices.byteLength);
    bin.set(new Uint8Array(positions.buffer), 0);
    bin.set(new Uint8Array(normals.buffer), vertexCount * 12);
    bin.set(new Uint8Array(indices.buffer), vertexCount * 24);
    const json = {
      asset: { version: "2.0" },
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0, name: "synthetic" }],
      meshes: [
        {
          name: "synthetic",
          primitives: [
            {
              attributes: { POSITION: 0, NORMAL: 1 },
              indices: 2,
              material: 0,
            },
          ],
        },
      ],
      materials: [{ name: "limestone" }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: vertexCount, type: "VEC3" },
        { bufferView: 1, componentType: 5126, count: vertexCount, type: "VEC3" },
        { bufferView: 2, componentType: 5123, count: indices.length, type: "SCALAR" },
      ],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: vertexCount * 12, target: 34962 },
        { buffer: 0, byteOffset: vertexCount * 12, byteLength: vertexCount * 12, target: 34962 },
        { buffer: 0, byteOffset: vertexCount * 24, byteLength: indices.byteLength, target: 34963 },
      ],
      buffers: [{ byteLength: bin.byteLength }],
    };
    const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
    const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
    const jsonLength = jsonBytes.byteLength + jsonPad;
    const binPad = (4 - (bin.byteLength % 4)) % 4;
    const binLength = bin.byteLength + binPad;
    const raw = new Uint8Array(12 + 8 + jsonLength + 8 + binLength);
    const view = new DataView(raw.buffer);
    view.setUint32(0, 0x46546c67, true);
    view.setUint32(4, 2, true);
    view.setUint32(8, raw.byteLength, true);
    view.setUint32(12, jsonLength, true);
    view.setUint32(16, 0x4e4f534a, true);
    raw.set(jsonBytes, 20);
    raw.fill(0x20, 20 + jsonBytes.byteLength, 20 + jsonLength);
    view.setUint32(20 + jsonLength, binLength, true);
    view.setUint32(24 + jsonLength, 0x004e4942, true);
    raw.set(bin, 28 + jsonLength);

    const compact = compactGlbWithUv(raw);
    expect(compact.byteLength).toBeLessThanOrEqual(MAX_ROOF_GLB_BYTES);
    const { json: outJson, binary } = parseGlb(compact);
    expect(outJson.materials?.map((material) => material.name)).toEqual(["limestone"]);
    const primitive = outJson.meshes?.[0]?.primitives[0]!;
    const positionAccessor = outJson.accessors?.[primitive.attributes.POSITION!];
    expect(positionAccessor).toMatchObject({ componentType: 5126, type: "VEC3" });
    expect(readVec3(outJson, binary, primitive.attributes.POSITION!)).toEqual(Array.from(positions));
    const normalAccessor = outJson.accessors?.[primitive.attributes.NORMAL!]!;
    expect(normalAccessor).toMatchObject({
      componentType: 5120,
      normalized: true,
      type: "VEC3",
    });
    const normalView = outJson.bufferViews?.[normalAccessor.bufferView ?? -1]!;
    expect(normalView.byteStride).toBe(4);
    expect(normalView.byteLength).toBe(vertexCount * 4);
    const normalBase = normalView.byteOffset ?? 0;
    for (let vertex = 0; vertex < vertexCount; vertex += 1) {
      const decoded = [0, 1, 2].map(
        (axis) => binary.getInt8(normalBase + vertex * 4 + axis) / 127,
      );
      expect(Math.abs(decoded[0]! - 0)).toBeLessThan(0.01);
      expect(Math.abs(decoded[1]! - 0.6)).toBeLessThan(0.01);
      expect(Math.abs(decoded[2]! - 0.8)).toBeLessThan(0.01);
    }
    for (const node of outJson.nodes ?? []) {
      expect(node.translation).toBeUndefined();
      expect(node.scale).toBeUndefined();
      expect(node.rotation).toBeUndefined();
      expect(node.matrix).toBeUndefined();
    }
  });

  it("leaves every other monument and part untouched", () => {
    const sample = new Uint8Array([1, 2, 3]);
    expect(applyThapRuaRoofUv("chua-mot-cot", "curvedRoof", sample)).toBe(sample);
    expect(applyThapRuaRoofUv("thap-rua", "tier1Balustrade", sample)).toBe(sample);
  });
});
