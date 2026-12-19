/**
 * Minimal zero-dependency GLB triangle loader and software silhouette
 * rasterizer for the Stage 3.5 gate.
 *
 * Loads binary glTF 2.0 (`glb`) triangle meshes with their node transforms
 * baked into world-space vertices (float and quantized/normalized accessors
 * supported), then orthographically rasterizes the union of triangles into a
 * binary silhouette mask for one pose. No Playwright, no GPU: a pose costs
 * roughly 60–120 ms at 256 px for these monument part counts.
 */
import type { BinaryMask } from "./edt.js";
import { makeMask } from "./edt.js";

/** World-space geometry of one loaded GLB. */
export interface LoadedGlb {
  /** Flat `xyz` vertex triples, node transforms applied. */
  positions: Float32Array;
  /** Triangle vertex indices into `positions` (three per triangle). */
  triangles: Uint32Array;
  vertexCount: number;
  triangleCount: number;
}

/** Orthographic poses the gate rasterizes. */
export const POSE_NAMES = ["front", "side"] as const;

export type PoseName = (typeof POSE_NAMES)[number];

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const HEADER_BYTES = 12;
const CHUNK_HEADER_BYTES = 8;

interface GltfJson {
  scenes?: { nodes?: number[] }[];
  nodes?: GltfNode[];
  meshes?: { primitives?: GltfPrimitive[] }[];
  accessors?: GltfAccessor[];
  bufferViews?: GltfBufferView[];
}

interface GltfNode {
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}

interface GltfPrimitive {
  attributes?: { POSITION?: number };
  indices?: number;
  mode?: number;
}

interface GltfAccessor {
  componentType?: number;
  count?: number;
  type?: string;
  normalized?: boolean;
  bufferView?: number;
  byteOffset?: number;
}

interface GltfBufferView {
  buffer?: number;
  byteOffset?: number;
  byteLength?: number;
  byteStride?: number;
}

/** 4×4 matrix helpers (column-major, glTF layout). */
const mat4 = {
  identity(): Float64Array {
    return new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  },
  multiply(a: Float64Array, b: Float64Array): Float64Array {
    const out = new Float64Array(16);
    for (let col = 0; col < 4; col += 1) {
      for (let row = 0; row < 4; row += 1) {
        let sum = 0;
        for (let k = 0; k < 4; k += 1) {
          sum += a[k * 4 + row] * b[col * 4 + k];
        }
        out[col * 4 + row] = sum;
      }
    }
    return out;
  },
  fromTrs(node: GltfNode): Float64Array {
    const t = node.translation ?? [0, 0, 0];
    const s = node.scale ?? [1, 1, 1];
    const q = node.rotation ?? [0, 0, 0, 1];
    const [x, y, z, w] = [q[0], q[1], q[2], q[3]];
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, yy = y * y2, zz = z * z2;
    const xy = x * y2, xz = x * z2, yz = y * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    const r = new Float64Array([
      1 - (yy + zz), xy - wz, xz + wy, 0,
      xy + wz, 1 - (xx + zz), yz - wx, 0,
      xz - wy, yz + wx, 1 - (xx + yy), 0,
    ]);
    const out = new Float64Array(16);
    for (let col = 0; col < 3; col += 1) {
      for (let row = 0; row < 3; row += 1) {
        // `r` stores rows of 4 (last column zero-padded); `out` is column-major.
        out[col * 4 + row] = r[row * 4 + col] * s[col];
      }
    }
    out[12] = t[0];
    out[13] = t[1];
    out[14] = t[2];
    out[15] = 1;
    return out;
  },
  fromNode(node: GltfNode): Float64Array {
    return node.matrix !== undefined ? new Float64Array(node.matrix) : mat4.fromTrs(node);
  },
  transformPoint(m: Float64Array, p: readonly number[]): [number, number, number] {
    const x = p[0], y = p[1], z = p[2];
    return [
      m[0] * x + m[4] * y + m[8] * z + m[12],
      m[1] * x + m[5] * y + m[9] * z + m[13],
      m[2] * x + m[6] * y + m[10] * z + m[14],
    ];
  },
};

const COMPONENT_BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const COMPONENT_MAX: Record<number, number> = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const COMPONENT_SIGNED: Record<number, boolean> = { 5120: true, 5121: false, 5122: true, 5123: false, 5125: false, 5126: false };

/** Read one accessor's scalar components as unnormalized numbers. */
function readAccessorRaw(
  accessor: GltfAccessor,
  bufferViews: GltfBufferView[],
  binary: Uint8Array,
  componentCount: number,
): Float64Array {
  const componentType = accessor.componentType ?? 5126;
  const count = accessor.count ?? 0;
  const bytesPerComponent = COMPONENT_BYTES[componentType] ?? 4;
  const byteStride =
    accessor.bufferView === undefined
      ? componentCount * bytesPerComponent
      : (bufferViews[accessor.bufferView]?.byteStride ?? componentCount * bytesPerComponent);
  const accessorView =
    accessor.bufferView === undefined ? undefined : bufferViews[accessor.bufferView];
  const base = (accessorView?.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const out = new Float64Array(count * componentCount);
  const dataView = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);
  for (let i = 0; i < out.length; i += 1) {
    const offset =
      base + Math.floor(i / componentCount) * byteStride + (i % componentCount) * bytesPerComponent;
    out[i] = readComponent(dataView, componentType, offset, accessor.normalized === true);
  }
  return out;
}

function readComponent(
  view: DataView,
  componentType: number,
  offset: number,
  normalized: boolean,
): number {
  if (componentType === 5126) return view.getFloat32(offset, true);
  if (componentType === 5125) return view.getUint32(offset, true);
  const raw = COMPONENT_SIGNED[componentType]
    ? componentType === 5120
      ? view.getInt8(offset)
      : view.getInt16(offset, true)
    : componentType === 5121
      ? view.getUint8(offset)
      : view.getUint16(offset, true);
  return normalized ? raw / (COMPONENT_MAX[componentType] ?? 1) : raw;
}

/** Accumulator that merges primitive geometry in world space. */
class MeshAccumulator {
  private positions: number[] = [];
  private triangles: number[] = [];

  get vertexCount(): number {
    return this.positions.length / 3;
  }

  get triangleCount(): number {
    return this.triangles.length / 3;
  }

  addPrimitive(
    localPositions: Float64Array,
    world: Float64Array,
    indices: Uint32Array | undefined,
    indexCount: number,
  ): void {
    const baseVertex = this.vertexCount;
    for (let i = 0; i < localPositions.length; i += 3) {
      const [x, y, z] = mat4.transformPoint(world, [localPositions[i], localPositions[i + 1], localPositions[i + 2]]);
      this.positions.push(x, y, z);
    }
    if (indices !== undefined) {
      for (let i = 0; i < indexCount; i += 1) this.triangles.push(baseVertex + indices[i]);
    } else {
      for (let i = 0; i < localPositions.length / 3; i += 1) this.triangles.push(baseVertex + i);
    }
  }

  toGlb(): LoadedGlb {
    return {
      positions: new Float32Array(this.positions),
      triangles: new Uint32Array(this.triangles),
      vertexCount: this.positions.length / 3,
      triangleCount: this.triangles.length / 3,
    };
  }
}

function collectSceneNodes(gltf: GltfJson): number[] {
  const sceneNodes = gltf.scenes?.[0]?.nodes;
  if (sceneNodes !== undefined && sceneNodes.length > 0) return sceneNodes;
  return (gltf.nodes ?? []).map((_, index) => index);
}

function addNode(
  gltf: GltfJson,
  nodeIndex: number,
  parent: Float64Array,
  binary: Uint8Array,
  accumulator: MeshAccumulator,
): void {
  const node = gltf.nodes?.[nodeIndex];
  if (node === undefined) return;
  const world = mat4.multiply(parent, mat4.fromNode(node));
  if (node.mesh !== undefined) {
    const primitives = gltf.meshes?.[node.mesh]?.primitives ?? [];
    for (const primitive of primitives) {
      if (primitive.mode !== undefined && primitive.mode !== 4) continue;
      const positionIndex = primitive.attributes?.POSITION;
      if (positionIndex === undefined) continue;
      const accessor = gltf.accessors?.[positionIndex];
      if (accessor === undefined) continue;
      const localPositions = readAccessorRaw(accessor, gltf.bufferViews ?? [], binary, 3);
      let indices: Uint32Array | undefined;
      let indexCount = 0;
      if (primitive.indices !== undefined) {
        const indexAccessor = gltf.accessors?.[primitive.indices];
        if (indexAccessor !== undefined) {
          const rawIndices = readAccessorRaw(indexAccessor, gltf.bufferViews ?? [], binary, 1);
          indices = new Uint32Array(rawIndices);
          indexCount = rawIndices.length;
        }
      }
      accumulator.addPrimitive(localPositions, world, indices, indexCount);
    }
  }
  for (const child of node.children ?? []) {
    addNode(gltf, child, world, binary, accumulator);
  }
}

/**
 * Load a binary glTF 2.0 buffer into world-space triangles.
 *
 * @param bytes - Raw `.glb` file bytes.
 * @returns Merged vertices and triangles of the whole scene.
 * @throws When the buffer is not a GLB or carries no triangles.
 */
export function loadGlbTriangles(bytes: Uint8Array): LoadedGlb {
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < HEADER_BYTES || header.getUint32(0, true) !== GLB_MAGIC) {
    throw new Error("Not a binary glTF 2.0 (.glb) file");
  }
  let offset = HEADER_BYTES;
  let json: GltfJson | undefined;
  let binary: Uint8Array | undefined;
  while (offset + CHUNK_HEADER_BYTES <= bytes.byteLength) {
    const chunkLength = header.getUint32(offset, true);
    const chunkType = header.getUint32(offset + 4, true);
    const start = offset + CHUNK_HEADER_BYTES;
    const end = start + chunkLength;
    if (end > bytes.byteLength) throw new Error("Truncated GLB chunk");
    if (chunkType === CHUNK_JSON) {
      json = JSON.parse(new TextDecoder().decode(bytes.subarray(start, end))) as GltfJson;
    } else if (chunkType === CHUNK_BIN) {
      binary = bytes.subarray(start, end);
    }
    offset = end;
  }
  if (json === undefined) throw new Error("GLB has no JSON chunk");
  const accumulator = new MeshAccumulator();
  const bin = binary ?? new Uint8Array(0);
  for (const nodeIndex of collectSceneNodes(json)) {
    addNode(json, nodeIndex, mat4.identity(), bin, accumulator);
  }
  if (accumulator.triangleCount === 0) {
    throw new Error("GLB contains no triangle primitives");
  }
  return accumulator.toGlb();
}

/**
 * Merge several loaded GLBs into one (index offsets rebased), so a whole
 * monument rasterizes under shared bounds and keeps relative part scale.
 *
 * @param glbs - Loaded geometries.
 * @returns One merged geometry (empty when nothing is supplied).
 */
export function mergeGlbs(glbs: readonly LoadedGlb[]): LoadedGlb {
  const positions: number[] = [];
  const triangles: number[] = [];
  for (const glb of glbs) {
    const base = positions.length / 3;
    for (let i = 0; i < glb.positions.length; i += 1) positions.push(glb.positions[i]);
    for (let i = 0; i < glb.triangles.length; i += 1) triangles.push(glb.triangles[i] + base);
  }
  return {
    positions: new Float32Array(positions),
    triangles: new Uint32Array(triangles),
    vertexCount: positions.length / 3,
    triangleCount: triangles.length / 3,
  };
}

/** Rasterization margin in pixels around the projected bounds. */
const RASTER_MARGIN_PX = 2;

/** World-space projection bounds for one orthographic pose (u = x or z, v = y). */
export interface PoseBounds {
  minU: number;
  maxU: number;
  minV: number;
  maxV: number;
}

/**
 * Projected bounds of a geometry for one pose. Passing the reference model's
 * bounds to {@link rasterizeSilhouette} keeps the candidate in the same
 * world-to-pixel frame, so size and proportion changes show up in the IoU.
 */
export function projectBounds(glb: LoadedGlb, pose: PoseName): PoseBounds {
  const { positions } = glb;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const u = pose === "front" ? positions[i] : positions[i + 2];
    const v = positions[i + 1];
    if (u === undefined || v === undefined) continue;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  if (minU === Infinity) return { minU: 0, maxU: 1, minV: 0, maxV: 1 };
  return { minU, maxU, minV, maxV };
}

/**
 * Rasterize the union silhouette of a GLB's triangles for one orthographic pose.
 *
 * @param glb - Loaded world-space geometry.
 * @param pose - `front` projects (+x, y); `side` projects (+z, y).
 * @param resolution - Output mask width in pixels (default 256).
 * @param bounds - Shared projection bounds; defaults to the geometry's own.
 * @returns Binary silhouette mask of the pose.
 */
export function rasterizeSilhouette(
  glb: LoadedGlb,
  pose: PoseName,
  resolution: number = 256,
  bounds?: PoseBounds,
): BinaryMask {
  const { positions, triangles } = glb;
  if (glb.vertexCount === 0) return makeMask(resolution, resolution);
  const { minU, maxU, minV, maxV } = bounds ?? projectBounds(glb, pose);
  const width = resolution;
  const spanU = Math.max(maxU - minU, 1e-9);
  const spanV = Math.max(maxV - minV, 1e-9);
  const height = Math.max(1, Math.round((resolution * spanV) / spanU));
  const scaleX = (width - 2 * RASTER_MARGIN_PX) / spanU;
  const scaleY = (height - 2 * RASTER_MARGIN_PX) / spanV;
  const project = (vertexIndex: number): [number, number] => {
    const i = vertexIndex * 3;
    const u = (pose === "front" ? positions[i] : positions[i + 2]) - minU;
    const v = positions[i + 1] - minV;
    return [RASTER_MARGIN_PX + u * scaleX, height - RASTER_MARGIN_PX - v * scaleY];
  };
  const mask = makeMask(width, height);
  for (let t = 0; t < triangles.length; t += 3) {
    rasterizeTriangle(
      mask,
      project(triangles[t] ?? 0),
      project(triangles[t + 1] ?? 0),
      project(triangles[t + 2] ?? 0),
    );
  }
  return mask;
}

/** Fill one triangle into the mask with edge functions over its bbox. */
function rasterizeTriangle(
  mask: BinaryMask,
  a: [number, number],
  b: [number, number],
  c: [number, number],
): void {
  const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
  const maxX = Math.min(mask.width - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
  const maxY = Math.min(mask.height - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  if (Math.abs(area) < 1e-12) return;
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = (b[0] - a[0]) * (py - a[1]) - (px - a[0]) * (b[1] - a[1]);
      const w1 = (c[0] - b[0]) * (py - b[1]) - (px - b[0]) * (c[1] - b[1]);
      const w2 = (a[0] - c[0]) * (py - c[1]) - (px - c[0]) * (a[1] - c[1]);
      const inside =
        area > 0 ? w0 >= 0 && w1 >= 0 && w2 >= 0 : w0 <= 0 && w1 <= 0 && w2 <= 0;
      if (inside) mask.data[y * mask.width + x] = 1;
    }
  }
}
