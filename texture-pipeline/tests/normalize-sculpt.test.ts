import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Document, type Node } from "@gltf-transform/core";
import { describe, expect, it } from "vitest";
import {
  assertOutputSize,
  cornerYaw,
  createDauDaoCorners,
  DAODAO_BASE_Y_M,
  DAODAO_CORNER_CENTRE_M,
  DAODAO_CORNERS,
  MAX_OUTPUT_BYTES,
  measureSculpt,
  normalizeDauDao,
  normalizeDauDaoGeometry,
  normalizeRidgeGeometry,
  normalizeRidgeOrnament,
  normalizeSculptEntry,
  readSculptGlb,
  resolveSculptInput,
  SCULPT_MATERIAL_NAME,
  stripTexturesAndAssignMaterial,
  type SculptName,
  type Vec3,
} from "../src/normalize-sculpt";

type MeshSpec = {
  positions: number[];
  indices: number[];
  withUV?: boolean;
  withTexture?: boolean;
};

const REPORT_OPTIONS = {
  sourceFile: "SOURCES/test/raw-sculpts/synthetic.glb",
  outputFile: "out/test/sculpts/synthetic.glb",
};

function createSyntheticDoc(spec: MeshSpec): Document {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const vertexCount = spec.positions.length / 3;
  const prim = doc.createPrimitive();
  prim.setAttribute(
    "POSITION",
    doc.createAccessor("pos").setType("VEC3")
      .setArray(new Float32Array(spec.positions)).setBuffer(buffer),
  );
  const normals = new Float32Array(vertexCount * 3);
  for (let index = 0; index < vertexCount; index += 1) normals[index * 3 + 2] = 1;
  prim.setAttribute(
    "NORMAL",
    doc.createAccessor("nrm").setType("VEC3").setArray(normals).setBuffer(buffer),
  );
  if (spec.withUV !== false) {
    const uvs = new Float32Array(vertexCount * 2);
    for (let index = 0; index < vertexCount; index += 1) {
      uvs[index * 2] = index % 2;
      uvs[index * 2 + 1] = (index >> 1) % 2;
    }
    prim.setAttribute(
      "TEXCOORD_0",
      doc.createAccessor("uv").setType("VEC2").setArray(uvs).setBuffer(buffer),
    );
  }
  prim.setIndices(
    doc.createAccessor("idx").setType("SCALAR")
      .setArray(new Uint32Array(spec.indices)).setBuffer(buffer),
  );
  const material = doc.createMaterial("meshy_preview");
  if (spec.withTexture !== false) {
    const texture = doc.createTexture("preview")
      .setImage(new Uint8Array([137, 80, 78, 71])).setMimeType("image/png");
    material.setBaseColorTexture(texture);
    const tangents = new Float32Array(vertexCount * 4);
    for (let index = 0; index < vertexCount; index += 1) tangents[index * 4] = 1;
    prim.setAttribute(
      "TANGENT",
      doc.createAccessor("tan").setType("VEC4").setArray(tangents).setBuffer(buffer),
    );
  }
  prim.setMaterial(material);
  const mesh = doc.createMesh("sculpt").addPrimitive(prim);
  const node = doc.createNode("sculpt").setMesh(mesh);
  doc.getRoot().setDefaultScene(doc.createScene("Scene").addChild(node));
  return doc;
}

function boxSpec(min: Vec3, max: Vec3, extra: Partial<MeshSpec> = {}): MeshSpec {
  const positions: number[] = [];
  for (const x of [min[0], max[0]]) {
    for (const y of [min[1], max[1]]) {
      for (const z of [min[2], max[2]]) positions.push(x, y, z);
    }
  }
  const indices = [
    0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1,
    2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3,
  ];
  return { positions, indices, ...extra };
}

function ridgeSpec(): MeshSpec {
  return boxSpec([-0.951, -0.277, -0.096], [0.952, 0.283, 0.097]);
}

function finialSpec(): MeshSpec {
  const x0 = -0.8125;
  const xBase = 0.315;
  const xTop = 0.8189;
  const zMin = -0.5242;
  const zMax = 0.5242;
  const yMin = -0.9518;
  const yMax = 0.9515;
  const positions = [
    x0, yMin, zMin, xBase, yMin, zMin, xBase, yMin, zMax, x0, yMin, zMax,
    x0, yMax, zMin, xTop, yMax, zMin, xTop, yMax, zMax, x0, yMax, zMax,
  ];
  const indices = [
    0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1,
    1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0,
  ];
  return { positions, indices };
}

function gridSpec(side: number): MeshSpec {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row < side; row += 1) {
    for (let column = 0; column < side; column += 1) {
      positions.push(column / side, row / side, 0);
    }
  }
  for (let row = 0; row < side - 1; row += 1) {
    for (let column = 0; column < side - 1; column += 1) {
      const a = row * side + column;
      const b = a + 1;
      const c = a + side;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  return { positions, indices, withTexture: false };
}

function transformPoint(node: Node, point: Vec3): Vec3 {
  const m = node.getWorldMatrix();
  return [
    m[0] * point[0] + m[4] * point[1] + m[8] * point[2] + m[12],
    m[1] * point[0] + m[5] * point[1] + m[9] * point[2] + m[13],
    m[2] * point[0] + m[6] * point[1] + m[10] * point[2] + m[14],
  ];
}

function worldVertices(node: Node): Vec3[] {
  const points: Vec3[] = [];
  for (const prim of node.getMesh()?.listPrimitives() ?? []) {
    const position = prim.getAttribute("POSITION");
    if (!position) continue;
    const element: Vec3 = [0, 0, 0];
    for (let index = 0; index < position.getCount(); index += 1) {
      position.getElement(index, element);
      points.push(transformPoint(node, [element[0], element[1], element[2]]));
    }
  }
  return points;
}

function baseSquareCentre(points: Vec3[]): Vec3 {
  const minY = Math.min(...points.map((point) => point[1]));
  const maxY = Math.max(...points.map((point) => point[1]));
  const slice = points.filter((point) => point[1] <= minY + (maxY - minY) * 0.02);
  const xs = slice.map((point) => point[0]);
  const zs = slice.map((point) => point[2]);
  return [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    minY,
    (Math.min(...zs) + Math.max(...zs)) / 2,
  ];
}

function worldPlusX(node: Node): Vec3 {
  const m = node.getWorldMatrix();
  const length = Math.hypot(m[0], m[1], m[2]);
  return [m[0] / length, m[1] / length, m[2] / length];
}

describe("stripTexturesAndAssignMaterial", () => {
  it("removes embedded images/textures and assigns one lime_plaster material", () => {
    const doc = createSyntheticDoc(ridgeSpec());
    expect(doc.getRoot().listTextures()).toHaveLength(1);
    stripTexturesAndAssignMaterial(doc, "synthetic");
    const root = doc.getRoot();
    expect(root.listTextures()).toHaveLength(0);
    expect(root.listMaterials().map((material) => material.getName())).toEqual([
      SCULPT_MATERIAL_NAME,
    ]);
    const prim = root.listMeshes()[0]!.listPrimitives()[0]!;
    expect(prim.getMaterial()?.getName()).toBe(SCULPT_MATERIAL_NAME);
    expect(prim.getAttribute("TEXCOORD_0")).not.toBeNull();
    expect(prim.getAttribute("POSITION")).not.toBeNull();
    expect(prim.getAttribute("NORMAL")).not.toBeNull();
    expect(prim.listSemantics().sort()).toEqual(["NORMAL", "POSITION", "TEXCOORD_0"]);
  });

  it("fails fast when TEXCOORD_0 is missing", () => {
    const doc = createSyntheticDoc({ ...ridgeSpec(), withUV: false });
    expect(() => stripTexturesAndAssignMaterial(doc, "ridgeOrnament")).toThrow(
      /TEXCOORD_0/,
    );
  });
});

describe("normalizeRidgeOrnament", () => {
  it("centres X/Z, spans 2.50 m on X and lifts min.y to 7.885", async () => {
    const doc = createSyntheticDoc(ridgeSpec());
    const result = await normalizeRidgeOrnament(doc, REPORT_OPTIONS);
    const stats = measureSculpt(doc);
    expect(stats.bounds.min[0]).toBeCloseTo(-1.25, 2);
    expect(stats.bounds.max[0]).toBeCloseTo(1.25, 2);
    expect(stats.bounds.min[1]).toBeCloseTo(7.885, 2);
    expect(stats.bounds.min[2] + stats.bounds.max[2]).toBeCloseTo(0, 2);
    const expectedHeight = (0.283 + 0.277) * (2.5 / 1.903);
    expect(stats.bounds.max[1] - stats.bounds.min[1]).toBeCloseTo(expectedHeight, 2);
    expect(stats.material).toBe(SCULPT_MATERIAL_NAME);
    expect(stats.hasUV).toBe(true);
    expect(stats.nodes).toBe(1);
    expect(result.report.bytes).toBeLessThanOrEqual(MAX_OUTPUT_BYTES);
    expect(result.report.hasUV).toBe(true);
    const roundTrip = await readSculptGlb(result.bytes);
    expect(roundTrip.getRoot().listTextures()).toHaveLength(0);
    expect(measureSculpt(roundTrip).hasUV).toBe(true);
  });

  it("keeps the Z centre at 0 for an off-centre source mesh", () => {
    const doc = createSyntheticDoc(boxSpec([-0.951, -0.277, 0.2], [0.952, 0.283, 0.5]));
    stripTexturesAndAssignMaterial(doc, "ridgeOrnament");
    normalizeRidgeGeometry(doc);
    const bounds = measureSculpt(doc).bounds;
    expect(bounds.min[2] + bounds.max[2]).toBeCloseTo(0, 3);
  });
});

describe("normalizeDauDao", () => {
  it("creates 4 nodes sharing one mesh at the four roof corners", async () => {
    const doc = createSyntheticDoc(finialSpec());
    const result = await normalizeDauDao(doc, REPORT_OPTIONS);
    const root = doc.getRoot();
    const nodes = root.listNodes();
    expect(nodes).toHaveLength(4);
    expect(root.listMeshes()).toHaveLength(1);
    const mesh = root.listMeshes()[0]!;
    for (const node of nodes) expect(node.getMesh()).toBe(mesh);
    expect(result.report.nodes).toBe(4);
    expect(result.report.material).toBe(SCULPT_MATERIAL_NAME);
    expect(result.report.hasUV).toBe(true);
    expect(result.report.bytes).toBeLessThanOrEqual(MAX_OUTPUT_BYTES);
    const stats = measureSculpt(doc);
    expect(stats.bounds.min[1]).toBeCloseTo(DAODAO_BASE_Y_M, 2);
    expect(stats.bounds.max[1] - stats.bounds.min[1]).toBeCloseTo(0.76, 2);
  });

  it("puts every base square centre at (±2.06, 6.925, ±2.06)", async () => {
    const doc = createSyntheticDoc(finialSpec());
    await normalizeDauDao(doc, REPORT_OPTIONS);
    const centres = doc.getRoot().listNodes().map((node) =>
      baseSquareCentre(worldVertices(node)),
    );
    for (const { sx, sz } of DAODAO_CORNERS) {
      const found = centres.some(
        (point) =>
          Math.abs(point[0] - sx * DAODAO_CORNER_CENTRE_M) < 0.005 &&
          Math.abs(point[1] - DAODAO_BASE_Y_M) < 0.005 &&
          Math.abs(point[2] - sz * DAODAO_CORNER_CENTRE_M) < 0.005,
      );
      expect(found).toBe(true);
    }
  });

  it("turns every node's local +X outward along its corner diagonal", async () => {
    const doc = createSyntheticDoc(finialSpec());
    await normalizeDauDao(doc, REPORT_OPTIONS);
    for (const node of doc.getRoot().listNodes()) {
      const direction = worldPlusX(node);
      const base = transformPoint(node, [0, 0, 0]);
      const sx = Math.sign(base[0]);
      const sz = Math.sign(base[2]);
      const diagonal: Vec3 = [sx / Math.SQRT2, 0, sz / Math.SQRT2];
      const dot = direction[0] * diagonal[0] + direction[2] * diagonal[2];
      expect(dot).toBeGreaterThan(0.999);
    }
  });

  it("gives the four corners four distinct yaw rotations", () => {
    const doc = createSyntheticDoc(finialSpec());
    stripTexturesAndAssignMaterial(doc, "dauDao");
    normalizeDauDaoGeometry(doc);
    createDauDaoCorners(doc);
    const rotations = doc.getRoot().listNodes().map((node) => node.getRotation());
    const keys = new Set(rotations.map((r) => r.map((v) => v.toFixed(4)).join(",")));
    expect(keys.size).toBe(4);
    for (const node of doc.getRoot().listNodes()) {
      const translation = node.getTranslation();
      expect(Math.abs(translation[0])).toBeCloseTo(DAODAO_CORNER_CENTRE_M, 5);
      expect(translation[1]).toBeCloseTo(DAODAO_BASE_Y_M, 5);
      expect(Math.abs(translation[2])).toBeCloseTo(DAODAO_CORNER_CENTRE_M, 5);
    }
    expect(cornerYaw(1, 1)).toBeCloseTo(-Math.PI / 4, 6);
    expect(cornerYaw(1, -1)).toBeCloseTo(Math.PI / 4, 6);
    expect(cornerYaw(-1, -1)).toBeCloseTo((3 * Math.PI) / 4, 6);
    expect(cornerYaw(-1, 1)).toBeCloseTo((-3 * Math.PI) / 4, 6);
  });
});

describe("size guard", () => {
  it("accepts a payload at the 500 KB limit and rejects one byte more", () => {
    expect(() => assertOutputSize(new Uint8Array(MAX_OUTPUT_BYTES), "ok")).not.toThrow();
    expect(() => assertOutputSize(new Uint8Array(MAX_OUTPUT_BYTES + 1), "big"))
      .toThrow(/500 KB/);
  });

  it("refuses to emit a dauDao GLB above 500 KB", async () => {
    const doc = createSyntheticDoc(gridSpec(160));
    await expect(normalizeDauDao(doc, REPORT_OPTIONS)).rejects.toThrow(/500 KB/);
  });
});

describe("resolveSculptInput", () => {
  it("prefers the low-poly download and falls back to the full sculpt", () => {
    const directory = mkdtempSync(path.join(tmpdir(), "sculpt-input-"));
    const name: SculptName = "ridgeOrnament";
    const full = path.join(directory, `${name}.glb`);
    const lowPoly = path.join(directory, `${name}_low_poly.glb`);
    writeFileSync(full, "full");
    expect(resolveSculptInput("m", name, directory)).toBe(full);
    writeFileSync(lowPoly, "low");
    expect(resolveSculptInput("m", name, directory)).toBe(lowPoly);
  });

  it("throws an actionable error when neither file exists", () => {
    const directory = mkdtempSync(path.join(tmpdir(), "sculpt-input-"));
    expect(() => resolveSculptInput("m", "dauDao", directory)).toThrow(/Missing raw sculpt/);
  });
});

describe("anchor placement (sculpts.yaml kind: anchor)", () => {
  const ANCHOR_OPTIONS = {
    sourceFile: "SOURCES/test/raw-sculpts/anchor.glb",
    outputFile: "out/test/sculpts/anchor.glb",
  };

  function anchorEntry(overrides: Record<string, unknown> = {}) {
    return {
      id: "anchorFinial",
      sourceFile: "anchor.glb",
      material: "limestone" as const,
      simplifyTargetTris: null,
      meshy: {
        mode: "text-to-3d" as const,
        prompt: "stone lotus bud",
        aiModel: "latest",
        shouldRemesh: true,
        shouldTexture: false,
        targetPolycount: 30000,
        topology: "triangle" as const,
      },
      placement: {
        kind: "anchor" as const,
        targetHeightM: 1.2,
        position: [3, 2, -4] as [number, number, number],
        rotationYDeg: 90,
        ...overrides,
      },
    };
  }

  it("puts one node at the anchor position with base at y=0 and target height", async () => {
    const doc = createSyntheticDoc(finialSpec());
    const result = await normalizeSculptEntry(doc, anchorEntry(), ANCHOR_OPTIONS);
    const root = doc.getRoot();
    const nodes = root.listNodes();
    expect(nodes).toHaveLength(1);
    expect(nodes[0]!.getName()).toBe("anchorFinial");
    expect(result.report.name).toBe("anchorFinial");
    expect(result.report.material).toBe("limestone");
    expect(result.report.nodes).toBe(1);
    const stats = measureSculpt(doc);
    expect(stats.bounds.min[1]).toBeCloseTo(2, 2);
    expect(stats.bounds.max[1] - stats.bounds.min[1]).toBeCloseTo(1.2, 2);
    const centre = baseSquareCentre(worldVertices(nodes[0]!));
    expect(centre[0]).toBeCloseTo(3, 1);
    expect(centre[1]).toBeCloseTo(2, 2);
    expect(centre[2]).toBeCloseTo(-4, 1);
    expect(result.report.bytes).toBeLessThanOrEqual(MAX_OUTPUT_BYTES);
  });

  it("rotates the mesh around Y by rotationYDeg", async () => {
    const doc = createSyntheticDoc(finialSpec());
    await normalizeSculptEntry(doc, anchorEntry(), ANCHOR_OPTIONS);
    const node = doc.getRoot().listNodes()[0]!;
    const direction = worldPlusX(node);
    expect(direction[0]).toBeCloseTo(0, 5);
    expect(direction[1]).toBeCloseTo(0, 5);
    expect(direction[2]).toBeCloseTo(-1, 5);
  });

  it("keeps the base square centre at the anchor x/z without rotation", async () => {
    const doc = createSyntheticDoc(finialSpec());
    const entry = anchorEntry({
      targetHeightM: 0.8,
      position: [1.5, 4.25, -2.5],
      rotationYDeg: undefined,
    });
    await normalizeSculptEntry(doc, entry, ANCHOR_OPTIONS);
    const node = doc.getRoot().listNodes()[0]!;
    const centre = baseSquareCentre(worldVertices(node));
    expect(centre[0]).toBeCloseTo(1.5, 2);
    expect(centre[1]).toBeCloseTo(4.25, 3);
    expect(centre[2]).toBeCloseTo(-2.5, 2);
  });
});
