import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Document, NodeIO, type Accessor, type vec3 } from "@gltf-transform/core";
import { KHRONOS_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, getBounds, prune, quantize, simplify } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import {
  isMainModule,
  parseMonumentArg,
  PROJECT_ROOT,
  rawSculptDir,
  sculptReportPath,
  sculptsOutDir,
} from "./paths";

export type SculptName = "ridgeOrnament" | "dauDao";
export type Vec3 = [number, number, number];
export type SculptBounds = { min: Vec3; max: Vec3 };

/** Both heritage sculpts, in the order they are normalized and reported. */
export const SCULPT_NAMES: readonly SculptName[] = ["ridgeOrnament", "dauDao"];
/** Single semantic material slot assigned to every normalized sculpt. */
export const SCULPT_MATERIAL_NAME = "lime_plaster";
/** Hard cap on every normalized GLB (500 KB). */
export const MAX_OUTPUT_BYTES = 500 * 1024;
/** Quantized files above this size trigger meshoptimizer simplification. */
export const SIMPLIFY_TRIGGER_BYTES = 450 * 1024;

/** Target X length of the ridge ornament, matching the CAD part (2.50 m). */
export const RIDGE_LENGTH_M = 2.5;
/** Ridge base Y, embedded 1.5 cm below the 7.90 m CAD ridge base. */
export const RIDGE_MIN_Y_M = 7.885;
/** Ridge triangle target when simplification is needed (18k–22k band). */
export const RIDGE_TARGET_TRIS = 18000;

/** Target height of one corner finial, matching the 0.72 m CAD finial. */
export const DAODAO_HEIGHT_M = 0.76;
/** Corner centre distance on both X and Z: roofEaveHalf 2.1 - cap inset 0.04. */
export const DAODAO_CORNER_CENTRE_M = 2.06;
/** Finial base Y, embedded 1.5 cm below the 6.94 m CAD roof corner cap. */
export const DAODAO_BASE_Y_M = 6.925;
/** The four roof corners as (signX, signZ) pairs. */
export const DAODAO_CORNERS: readonly { sx: number; sz: number }[] = [
  { sx: 1, sz: 1 },
  { sx: 1, sz: -1 },
  { sx: -1, sz: 1 },
  { sx: -1, sz: -1 },
];

const KEPT_ATTRIBUTES = new Set(["POSITION", "NORMAL", "TEXCOORD_0"]);
/** Prune options that keep UVs even though lime_plaster has no texture maps. */
const PRUNE_OPTIONS = { keepAttributes: true, keepIndices: true } as const;
const BASE_SLICE_FRACTION = 0.02;
const SIMPLIFY_ERROR = 0.002;
const PLASTER_BASE_COLOR: [number, number, number, number] = [0.86, 0.83, 0.76, 1];

export type SculptReportEntry = {
  name: SculptName;
  sourceFile: string;
  outputFile: string;
  bytes: number;
  tris: number;
  verts: number;
  sourceTris: number;
  sourceVerts: number;
  bounds: SculptBounds;
  material: string;
  hasUV: boolean;
  nodes: number;
  simplificationRatio: number | null;
};

export type SculptReport = {
  monument: string;
  maxOutputBytes: number;
  sculpts: SculptReportEntry[];
};

export type NormalizeSculptOptions = {
  /** Path recorded in the report (relative to texture-pipeline/). */
  sourceFile: string;
  /** Path recorded in the report (relative to texture-pipeline/). */
  outputFile: string;
};

export type NormalizeResult = {
  bytes: Uint8Array;
  report: SculptReportEntry;
};

export type SculptStats = {
  tris: number;
  verts: number;
  bounds: SculptBounds;
  material: string;
  hasUV: boolean;
  nodes: number;
};

function createIO(): NodeIO {
  return new NodeIO().registerExtensions(KHRONOS_EXTENSIONS);
}

/** Parse GLB bytes into an in-memory glTF-Transform Document. */
export async function readSculptGlb(bytes: Uint8Array): Promise<Document> {
  return createIO().readBinary(bytes);
}

/** Serialize an in-memory Document to GLB bytes (KHRONOS extensions registered). */
export async function writeSculptGlb(doc: Document): Promise<Uint8Array> {
  return createIO().writeBinary(doc);
}

/** Throw when a normalized GLB exceeds the 500 KB hard cap. */
export function assertOutputSize(bytes: Uint8Array, label: string): void {
  if (bytes.length > MAX_OUTPUT_BYTES) {
    throw new Error(
      `${label}: normalized GLB is ${bytes.length} bytes, over the ${MAX_OUTPUT_BYTES}-byte ` +
        `(500 KB) budget; lower the simplify target or simplify the source mesh`,
    );
  }
}

/**
 * Remove every embedded image/texture/sampler, drop non-essential vertex
 * attributes (keeping POSITION, NORMAL and TEXCOORD_0) and assign the single
 * shared `lime_plaster` material to every primitive.
 *
 * @throws Error when a primitive has no POSITION or no TEXCOORD_0 UVs.
 */
export function stripTexturesAndAssignMaterial(doc: Document, label: string): void {
  const root = doc.getRoot();
  const material = doc
    .createMaterial(SCULPT_MATERIAL_NAME)
    .setBaseColorFactor(PLASTER_BASE_COLOR)
    .setMetallicFactor(0)
    .setRoughnessFactor(0.92);
  const meshes = root.listMeshes();
  if (meshes.length === 0) throw new Error(`${label}: GLB contains no meshes`);
  for (const mesh of meshes) {
    const meshName = mesh.getName() || "(unnamed)";
    for (const prim of mesh.listPrimitives()) {
      if (!prim.getAttribute("POSITION")) {
        throw new Error(`${label}: mesh "${meshName}" has no POSITION attribute`);
      }
      if (!prim.getAttribute("TEXCOORD_0")) {
        throw new Error(
          `${label}: mesh "${meshName}" has no TEXCOORD_0 UVs; ` +
            `re-export the sculpt from Meshy with UVs enabled`,
        );
      }
      for (const semantic of prim.listSemantics()) {
        if (!KEPT_ATTRIBUTES.has(semantic)) prim.setAttribute(semantic, null);
      }
      prim.setMaterial(material);
    }
  }
  for (const old of root.listMaterials()) {
    if (old !== material) old.dispose();
  }
  for (const texture of root.listTextures()) texture.dispose();
  for (const animation of root.listAnimations()) animation.dispose();
}

function uniquePositionAccessors(doc: Document): Accessor[] {
  const seen = new Set<Accessor>();
  const result: Accessor[] = [];
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const position = prim.getAttribute("POSITION");
      if (position && !seen.has(position)) {
        seen.add(position);
        result.push(position);
      }
    }
  }
  return result;
}

function transformPositions(doc: Document, fn: (point: Vec3) => Vec3): void {
  const point: Vec3 = [0, 0, 0];
  for (const accessor of uniquePositionAccessors(doc)) {
    const array = accessor.getArray();
    if (!array) continue;
    for (let index = 0; index < accessor.getCount(); index += 1) {
      accessor.getElement(index, point);
      accessor.setElement(index, fn([point[0], point[1], point[2]]));
    }
    accessor.setArray(array);
  }
}

/** Local-space bounds over every POSITION accessor in the document. */
export function positionBounds(doc: Document): SculptBounds {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  const point: Vec3 = [0, 0, 0];
  const accessors = uniquePositionAccessors(doc);
  if (accessors.length === 0) throw new Error("sculpt has no POSITION data");
  for (const accessor of accessors) {
    for (let index = 0; index < accessor.getCount(); index += 1) {
      accessor.getElement(index, point);
      for (let axis = 0; axis < 3; axis += 1) {
        min[axis] = Math.min(min[axis] ?? 0, point[axis] ?? 0);
        max[axis] = Math.max(max[axis] ?? 0, point[axis] ?? 0);
      }
    }
  }
  return { min, max };
}

/**
 * Centre the ridge on X=0/Z=0, scale uniformly so X spans 2.50 m, then lift so
 * its base sits at Y = 7.885 m (1.5 cm embedded into the 7.90 m ridge base).
 */
export function normalizeRidgeGeometry(doc: Document): void {
  const bounds = positionBounds(doc);
  const lengthX = bounds.max[0] - bounds.min[0];
  const heightY = bounds.max[1] - bounds.min[1];
  if (lengthX <= 0 || heightY <= 0) {
    throw new Error(`ridgeOrnament: degenerate bounds ${JSON.stringify(bounds)}`);
  }
  const scale = RIDGE_LENGTH_M / lengthX;
  const centreX = (bounds.min[0] + bounds.max[0]) / 2;
  const centreZ = (bounds.min[2] + bounds.max[2]) / 2;
  transformPositions(doc, ([x, y, z]) => [
    (x - centreX) * scale,
    (y - bounds.min[1]) * scale + RIDGE_MIN_Y_M,
    (z - centreZ) * scale,
  ]);
}

function baseSliceCentre(doc: Document, sliceTop: number): { x: number; z: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const point: Vec3 = [0, 0, 0];
  for (const accessor of uniquePositionAccessors(doc)) {
    for (let index = 0; index < accessor.getCount(); index += 1) {
      accessor.getElement(index, point);
      if (point[1] > sliceTop) continue;
      minX = Math.min(minX, point[0]);
      maxX = Math.max(maxX, point[0]);
      minZ = Math.min(minZ, point[2]);
      maxZ = Math.max(maxZ, point[2]);
    }
  }
  if (!Number.isFinite(minX)) {
    throw new Error("dauDao: no vertices found in the lowest 2% Y slice for the base centre");
  }
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
}

/**
 * Centre the finial on its square base (lowest 2% Y slice), put the base at
 * Y=0 and scale uniformly so the mesh is 0.76 m tall. The mesh keeps +X as the
 * outward curl direction; corner placement happens in createDauDaoCorners.
 */
export function normalizeDauDaoGeometry(doc: Document): void {
  const bounds = positionBounds(doc);
  const heightY = bounds.max[1] - bounds.min[1];
  if (heightY <= 0) throw new Error(`dauDao: degenerate bounds ${JSON.stringify(bounds)}`);
  const base = baseSliceCentre(doc, bounds.min[1] + heightY * BASE_SLICE_FRACTION);
  const scale = DAODAO_HEIGHT_M / heightY;
  transformPositions(doc, ([x, y, z]) => [
    (x - base.x) * scale,
    (y - bounds.min[1]) * scale,
    (z - base.z) * scale,
  ]);
}

/**
 * Yaw around glTF +Y (radians) that turns the mesh's +X curl direction onto
 * the outward diagonal (sx, sz) / sqrt(2) of one roof corner.
 *
 * Rotating +X by theta around +Y gives (cos theta, 0, -sin theta), so
 * theta = atan2(-sz, sx).
 */
export function cornerYaw(sx: number, sz: number): number {
  return Math.atan2(-sz, sx);
}

/** Replace the scene contents with four corner nodes sharing the one mesh. */
export function createDauDaoCorners(doc: Document): void {
  const root = doc.getRoot();
  const meshes = root.listMeshes();
  if (meshes.length !== 1) {
    throw new Error(
      `dauDao: expected exactly 1 mesh before corner placement, found ${meshes.length}`,
    );
  }
  const mesh = meshes[0];
  if (!mesh) throw new Error("dauDao: mesh missing");
  const scene = root.getDefaultScene() ?? root.listScenes()[0] ?? doc.createScene("Scene");
  for (const node of [...root.listNodes()]) {
    node.setMesh(null);
    node.dispose();
  }
  for (const { sx, sz } of DAODAO_CORNERS) {
    const theta = cornerYaw(sx, sz);
    const label = `${sx > 0 ? "pos" : "neg"}X_${sz > 0 ? "pos" : "neg"}Z`;
    const node = doc
      .createNode(`dauDao_${label}`)
      .setMesh(mesh)
      .setTranslation([sx * DAODAO_CORNER_CENTRE_M, DAODAO_BASE_Y_M, sz * DAODAO_CORNER_CENTRE_M])
      .setRotation([0, Math.sin(theta / 2), 0, Math.cos(theta / 2)]);
    scene.addChild(node);
  }
}

function countTriangles(doc: Document): number {
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const indices = prim.getIndices();
      const position = prim.getAttribute("POSITION");
      if (indices) tris += indices.getCount() / 3;
      else if (position) tris += position.getCount() / 3;
    }
  }
  return Math.round(tris);
}

function countVertices(doc: Document): number {
  let verts = 0;
  for (const accessor of uniquePositionAccessors(doc)) verts += accessor.getCount();
  return verts;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function roundVec(vector: readonly number[]): Vec3 {
  return [round3(vector[0] ?? 0), round3(vector[1] ?? 0), round3(vector[2] ?? 0)];
}

/** Topology, world bounds and material summary of a normalized Document. */
export function measureSculpt(doc: Document): SculptStats {
  const root = doc.getRoot();
  let hasUV = true;
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (!prim.getAttribute("TEXCOORD_0")) hasUV = false;
    }
  }
  const scene = root.getDefaultScene() ?? root.listScenes()[0] ?? null;
  const bounds = scene ? getBounds(scene) : null;
  const materialNames = root.listMaterials().map((material) => material.getName());
  return {
    tris: countTriangles(doc),
    verts: countVertices(doc),
    bounds: {
      min: roundVec(bounds ? bounds.min : [0, 0, 0]),
      max: roundVec(bounds ? bounds.max : [0, 0, 0]),
    },
    material: materialNames.join(",") || "(none)",
    hasUV,
    nodes: root.listNodes().length,
  };
}

async function simplifyDocument(doc: Document, targetTris: number): Promise<number | null> {
  const before = countTriangles(doc);
  if (before <= targetTris) return null;
  await MeshoptSimplifier.ready;
  const ratio = targetTris / before;
  await doc.transform(
    simplify({ simplifier: MeshoptSimplifier, ratio, error: SIMPLIFY_ERROR }),
  );
  return ratio;
}

export type OptimizeOptions = {
  label: string;
  /** When set and the quantized GLB exceeds 450 KB, simplify to this triangle count. */
  simplifyTargetTris?: number;
};

export type OptimizedSculpt = {
  bytes: Uint8Array;
  simplificationRatio: number | null;
};

/**
 * Run prune/dedup/quantize, simplify with meshoptimizer only when the
 * quantized GLB is still over 450 KB, and enforce the 500 KB hard cap.
 */
export async function optimizeSculpt(
  doc: Document,
  options: OptimizeOptions,
): Promise<OptimizedSculpt> {
  await doc.transform(prune(PRUNE_OPTIONS), dedup(), quantize());
  let bytes = await writeSculptGlb(doc);
  let simplificationRatio: number | null = null;
  if (
    options.simplifyTargetTris !== undefined &&
    bytes.length > SIMPLIFY_TRIGGER_BYTES
  ) {
    simplificationRatio = await simplifyDocument(doc, options.simplifyTargetTris);
    if (simplificationRatio !== null) {
      await doc.transform(prune(PRUNE_OPTIONS), dedup());
      bytes = await writeSculptGlb(doc);
    }
  }
  assertOutputSize(bytes, options.label);
  return { bytes, simplificationRatio };
}

function buildReportEntry(
  doc: Document,
  name: SculptName,
  options: NormalizeSculptOptions,
  source: { tris: number; verts: number },
  optimized: OptimizedSculpt,
): SculptReportEntry {
  const stats = measureSculpt(doc);
  return {
    name,
    sourceFile: options.sourceFile,
    outputFile: options.outputFile,
    bytes: optimized.bytes.length,
    tris: stats.tris,
    verts: stats.verts,
    sourceTris: source.tris,
    sourceVerts: source.verts,
    bounds: stats.bounds,
    material: stats.material,
    hasUV: stats.hasUV,
    nodes: stats.nodes,
    simplificationRatio: optimized.simplificationRatio,
  };
}

/** Strip, normalize to the CAD ridge envelope and optimize a ridge ornament. */
export async function normalizeRidgeOrnament(
  doc: Document,
  options: NormalizeSculptOptions,
): Promise<NormalizeResult> {
  const source = { tris: countTriangles(doc), verts: countVertices(doc) };
  stripTexturesAndAssignMaterial(doc, "ridgeOrnament");
  normalizeRidgeGeometry(doc);
  const optimized = await optimizeSculpt(doc, {
    label: "ridgeOrnament",
    simplifyTargetTris: RIDGE_TARGET_TRIS,
  });
  return {
    bytes: optimized.bytes,
    report: buildReportEntry(doc, "ridgeOrnament", options, source, optimized),
  };
}

/** Strip, normalize the finial base and replicate it on the four roof corners. */
export async function normalizeDauDao(
  doc: Document,
  options: NormalizeSculptOptions,
): Promise<NormalizeResult> {
  const source = { tris: countTriangles(doc), verts: countVertices(doc) };
  stripTexturesAndAssignMaterial(doc, "dauDao");
  normalizeDauDaoGeometry(doc);
  createDauDaoCorners(doc);
  const optimized = await optimizeSculpt(doc, { label: "dauDao" });
  return {
    bytes: optimized.bytes,
    report: buildReportEntry(doc, "dauDao", options, source, optimized),
  };
}

/** Resolve the raw sculpt GLB, preferring the Meshy `_low_poly` download. */
export function resolveSculptInput(
  monument: string,
  name: SculptName,
  directory: string = rawSculptDir(monument),
): string {
  const candidates = [
    path.join(directory, `${name}_low_poly.glb`),
    path.join(directory, `${name}.glb`),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    `Missing raw sculpt for ${name}: expected ${candidates.join(" or ")}. ` +
      `Download the Meshy GLB into ${directory} (see raw-sculpts/README.md), then rerun ` +
      `"make sculpts"`,
  );
}

/** Normalize both sculpts of a monument, write the GLBs and sculpt-report.json. */
export async function normalizeMonumentSculpts(monument: string): Promise<SculptReport> {
  const outputDir = sculptsOutDir(monument);
  mkdirSync(outputDir, { recursive: true });
  const sculpts: SculptReportEntry[] = [];
  for (const name of SCULPT_NAMES) {
    const inputFile = resolveSculptInput(monument, name);
    const doc = await readSculptGlb(new Uint8Array(readFileSync(inputFile)));
    const outputFile = path.join(outputDir, `${name}.glb`);
    const options: NormalizeSculptOptions = {
      sourceFile: path.relative(PROJECT_ROOT, inputFile),
      outputFile: path.relative(PROJECT_ROOT, outputFile),
    };
    const result =
      name === "ridgeOrnament"
        ? await normalizeRidgeOrnament(doc, options)
        : await normalizeDauDao(doc, options);
    writeFileSync(outputFile, result.bytes);
    sculpts.push(result.report);
    const entry = result.report;
    console.log(
      `${name}: ${entry.bytes} bytes, ${entry.tris} tris, ${entry.verts} verts, ` +
        `${entry.nodes} nodes`,
    );
  }
  const report: SculptReport = { monument, maxOutputBytes: MAX_OUTPUT_BYTES, sculpts };
  const reportFile = sculptReportPath(monument);
  mkdirSync(path.dirname(reportFile), { recursive: true });
  writeFileSync(reportFile, `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

async function main(): Promise<void> {
  const monument = parseMonumentArg();
  const report = await normalizeMonumentSculpts(monument);
  console.log(
    `normalized ${report.sculpts.length} sculpts for ${monument}; ` +
      `report at ${path.relative(PROJECT_ROOT, sculptReportPath(monument))}`,
  );
}

if (isMainModule(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
