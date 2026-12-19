/**
 * Compact UV writer for the Tháp Rùa roof parts (`curvedRoof`, `roofFinials`),
 * whose dense curved shells make Sculta's `unwrap()` hang.
 *
 * Takes a plain Sculta GLB export (no UVs) and returns a GLB with:
 * - original Float32 POSITION and NORMAL data untouched, no node transforms;
 * - Uint16 indices (Uint32 only if a mesh has >= 65536 vertices);
 * - normalized Uint16 `TEXCOORD_0` from a deterministic planar oblique
 *   projection of the vertex position in metres, packed into [0,1]^2 over the
 *   part's projected metre extents;
 * - original material slots, mesh/node names and extras preserved.
 *
 * `TEXCOORD_0` as normalized Uint16 is permitted by `KHR_mesh_quantization`,
 * which Three's GLTFLoader and `orchestrator/src/silhouette/project.ts` decode.
 */

/** Tháp Rùa parts that receive generated UVs instead of `unwrap()`. */
export const GENERATED_ROOF_UV_PARTS: ReadonlySet<string> = new Set([
  "tier1Arcade",
  "tier2Arcade",
  "tier3Chamber",
  "curvedRoof",
  "roofFinials",
]);

export function usesGeneratedRoofUv(partName: string): boolean {
  return GENERATED_ROOF_UV_PARTS.has(partName);
}

/** Remove `| unwrap()` ops from a Sculta-Pipe script. */
export function stripUnwrapOps(source: string): string {
  return source
    .replace(/^[ \t]*\|[ \t]*unwrap\(\)[ \t]*(?:\r?\n|$)/gm, "")
    .replace(/[ \t]*\|[ \t]*unwrap\(\)/g, "");
}

type Vec3 = [number, number, number];

function normalize([x, y, z]: Vec3): Vec3 {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

// Fixed orthonormal oblique projection basis in world metres (Z-up Sculta).
const PROJECTION_NORMAL = normalize([0.36, 0.82, 0.44]);
const PROJECTION_U = normalize(cross([0, 0, 1], PROJECTION_NORMAL));
const PROJECTION_V = normalize(cross(PROJECTION_NORMAL, PROJECTION_U));

/** Orthonormal oblique projection axes in world metres (for tangent checks). */
export const ROOF_PROJECTION_AXES: { u: Vec3; v: Vec3 } = {
  u: PROJECTION_U,
  v: PROJECTION_V,
};

/** Project a position in metres onto the oblique UV plane (metres). */
export function obliqueProjectionMetres([x, y, z]: Vec3): [number, number] {
  return [x * PROJECTION_U[0] + y * PROJECTION_U[1] + z * PROJECTION_U[2], x * PROJECTION_V[0] + y * PROJECTION_V[1] + z * PROJECTION_V[2]];
}

/** Deterministic oblique UV packed into [0,1] over projected metre bounds. */
export function obliqueUv(
  position: Vec3,
  bounds: { minU: number; maxU: number; minV: number; maxV: number },
): [number, number] {
  const [u, v] = obliqueProjectionMetres(position);
  const spanU = bounds.maxU - bounds.minU;
  const spanV = bounds.maxV - bounds.minV;
  const clamp = (value: number): number => (value < 0 ? 0 : value > 1 ? 1 : value);
  return [
    clamp(spanU > 1e-12 ? (u - bounds.minU) / spanU : 0),
    clamp(spanV > 1e-12 ? (v - bounds.minV) / spanV : 0),
  ];
}

interface Accessor {
  bufferView?: number;
  byteOffset?: number;
  componentType?: number;
  normalized?: boolean;
  count?: number;
  type?: string;
  min?: number[];
  max?: number[];
  [key: string]: unknown;
}

interface BufferView {
  buffer?: number;
  byteOffset?: number;
  byteLength?: number;
  byteStride?: number;
  target?: number;
  [key: string]: unknown;
}

interface Primitive {
  attributes?: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
  [key: string]: unknown;
}

interface Mesh {
  name?: string;
  primitives?: Primitive[];
  [key: string]: unknown;
}

interface Gltf {
  asset?: Record<string, unknown>;
  nodes?: unknown[];
  meshes?: Mesh[];
  materials?: unknown[];
  accessors?: Accessor[];
  bufferViews?: BufferView[];
  buffers?: { byteLength: number; [key: string]: unknown }[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  [key: string]: unknown;
}

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

function parseGlb(source: Uint8Array): { json: Gltf; binary: Uint8Array } {
  const view = new DataView(source.buffer, source.byteOffset, source.byteLength);
  if (source.byteLength < 12 || view.getUint32(0, true) !== GLB_MAGIC) {
    throw new Error("roof-uv: not a GLB file");
  }
  let offset = 12;
  let json: Gltf | undefined;
  let binary: Uint8Array | undefined;
  while (offset + 8 <= source.byteLength) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const start = offset + 8;
    const end = start + length;
    if (end > source.byteLength) throw new Error("roof-uv: truncated GLB chunk");
    if (type === CHUNK_JSON) {
      json = JSON.parse(new TextDecoder().decode(source.subarray(start, end))) as Gltf;
    } else if (type === CHUNK_BIN) {
      binary = source.subarray(start, end);
    }
    offset = end;
  }
  if (json === undefined) throw new Error("roof-uv: GLB has no JSON chunk");
  return { json, binary: binary ?? new Uint8Array(0) };
}

function readVec3Floats(json: Gltf, binary: Uint8Array, accessorIndex: number): Float32Array {
  const accessor = json.accessors?.[accessorIndex];
  if (accessor === undefined) throw new Error(`roof-uv: missing accessor ${accessorIndex}`);
  if (accessor.componentType !== 5126 || accessor.type !== "VEC3") {
    throw new Error("roof-uv: expected a Float32 VEC3 accessor");
  }
  const count = accessor.count ?? 0;
  const out = new Float32Array(count * 3);
  if (accessor.bufferView === undefined) return out;
  const bufferView = json.bufferViews?.[accessor.bufferView];
  if (bufferView === undefined) throw new Error("roof-uv: missing bufferView");
  const stride = bufferView.byteStride ?? 12;
  const base = (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const view = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);
  for (let vertex = 0; vertex < count; vertex += 1) {
    for (let axis = 0; axis < 3; axis += 1) {
      out[vertex * 3 + axis] = view.getFloat32(base + vertex * stride + axis * 4, true);
    }
  }
  return out;
}

function readIndices(
  json: Gltf,
  binary: Uint8Array,
  accessorIndex: number,
  vertexCount: number,
): Uint32Array {
  const accessor = json.accessors?.[accessorIndex];
  if (accessor === undefined) throw new Error(`roof-uv: missing index accessor ${accessorIndex}`);
  const componentType = accessor.componentType;
  const bytes = componentType === 5121 ? 1 : componentType === 5123 ? 2 : componentType === 5125 ? 4 : 0;
  if (bytes === 0 || accessor.type !== "SCALAR") {
    throw new Error("roof-uv: expected unsigned SCALAR indices");
  }
  const count = accessor.count ?? 0;
  const out = new Uint32Array(count);
  if (accessor.bufferView === undefined) return out;
  const bufferView = json.bufferViews?.[accessor.bufferView];
  if (bufferView === undefined) throw new Error("roof-uv: missing bufferView");
  const stride = bufferView.byteStride ?? bytes;
  const base = (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const view = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);
  for (let index = 0; index < count; index += 1) {
    const offset = base + index * stride;
    const value =
      bytes === 1 ? view.getUint8(offset) : bytes === 2 ? view.getUint16(offset, true) : view.getUint32(offset, true);
    if (value >= vertexCount) throw new Error("roof-uv: index out of range");
    out[index] = value;
  }
  return out;
}

class BinaryWriter {
  private readonly chunks: Uint8Array[] = [];
  private length = 0;

  get byteLength(): number {
    return this.length;
  }

  addView(bytes: Uint8Array, target: number, byteStride?: number): BufferView {
    const pad = (4 - (this.length % 4)) % 4;
    if (pad > 0) {
      this.chunks.push(new Uint8Array(pad));
      this.length += pad;
    }
    const byteOffset = this.length;
    this.chunks.push(bytes);
    this.length += bytes.byteLength;
    return {
      buffer: 0,
      byteOffset,
      byteLength: bytes.byteLength,
      target,
      ...(byteStride !== undefined ? { byteStride } : {}),
    };
  }

  toBytes(): Uint8Array {
    const out = new Uint8Array(this.length);
    let offset = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  }
}

function floatBytes(values: Float32Array): Uint8Array {
  return new Uint8Array(values.buffer, values.byteOffset, values.byteLength);
}

/** Maximum output size for generated-UV roof GLBs (500 KiB). */
export const MAX_ROOF_GLB_BYTES = 500 * 1024;

/** Options for {@link compactGlbWithUv}. */
export interface CompactGlbOptions {
  /** Emit normalized Int8 VEC4 TANGENT aligned with the oblique UV projection. */
  tangents?: boolean;
}

/**
 * Pack the tangent of the oblique UV projection for each vertex as a
 * normalized Int8 VEC4: xyz = normalized projection of the U axis onto the
 * plane perpendicular to the vertex normal, w = handedness sign so that
 * `cross(normal, tangent) * w` points along the projected V axis.
 */
function packTangents(normals: Float32Array): Int8Array {
  const vertexCount = normals.length / 3;
  const out = new Int8Array(vertexCount * 4);
  const clampByte = (value: number): number => Math.max(-127, Math.min(127, Math.round(value)));
  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    const nx = normals[vertex * 3]!;
    const ny = normals[vertex * 3 + 1]!;
    const nz = normals[vertex * 3 + 2]!;
    const normalLength = Math.hypot(nx, ny, nz);
    const n: Vec3 =
      normalLength > 0
        ? [nx / normalLength, ny / normalLength, nz / normalLength]
        : [0, 0, 1];
    const project = (axis: Vec3): Vec3 => {
      const d = dot(axis, n);
      return [axis[0] - n[0] * d, axis[1] - n[1] * d, axis[2] - n[2] * d];
    };
    let tangent = project(PROJECTION_U);
    let bitangent = project(PROJECTION_V);
    if (Math.hypot(...tangent) < 1e-6) {
      tangent = bitangent;
      bitangent = project(PROJECTION_U);
    }
    const tangentLength = Math.hypot(...tangent);
    const t: Vec3 =
      tangentLength > 1e-6
        ? [tangent[0] / tangentLength, tangent[1] / tangentLength, tangent[2] / tangentLength]
        : [1, 0, 0];
    const handedness = dot(cross(n, t), bitangent) < 0 ? -127 : 127;
    const base = vertex * 4;
    out[base] = clampByte(t[0] * 127);
    out[base + 1] = clampByte(t[1] * 127);
    out[base + 2] = clampByte(t[2] * 127);
    out[base + 3] = handedness;
  }
  return out;
}

/**
 * Add deterministic `TEXCOORD_0` and re-pack a plain Sculta GLB.
 * Float32 POSITION values and material slots are preserved exactly; NORMAL is
 * kept Float32 unless the result would exceed 500 KiB, in which case normals
 * are quantized to signed normalized bytes (4-byte stride).
 */
export function compactGlbWithUv(
  source: Uint8Array,
  options: CompactGlbOptions = {},
): Uint8Array {
  const includeTangents = options.tangents ?? true;
  const { json: parsed, binary } = parseGlb(source);
  const json = structuredClone(parsed);
  const meshes = json.meshes ?? [];

  const decoded = meshes.map((mesh) => {
    const primitives = (mesh.primitives ?? []).map((primitive) => {
      const attributes = primitive.attributes ?? {};
      const positionIndex = attributes.POSITION;
      if (positionIndex === undefined) throw new Error("roof-uv: primitive has no POSITION");
      const positions = readVec3Floats(json, binary, positionIndex);
      const normalIndex = attributes.NORMAL;
      const normals =
        normalIndex !== undefined
          ? readVec3Floats(json, binary, normalIndex)
          : new Float32Array(positions.length);
      if (normals.length !== positions.length) {
        throw new Error("roof-uv: NORMAL count differs from POSITION");
      }
      const vertexCount = positions.length / 3;
      const indices =
        primitive.indices !== undefined
          ? readIndices(json, binary, primitive.indices, vertexCount)
          : Uint32Array.from({ length: vertexCount }, (_, index) => index);
      return { positions, normals, indices, primitive };
    });
    if (primitives.length === 0) throw new Error("roof-uv: mesh has no primitives");
    return { mesh, primitives };
  });

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const { primitives } of decoded) {
    for (const { positions } of primitives) {
      for (let i = 0; i < positions.length; i += 3) {
        const [u, v] = obliqueProjectionMetres([positions[i]!, positions[i + 1]!, positions[i + 2]!]);
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    }
  }
  const bounds = { minU, maxU, minV, maxV };

  const build = (quantizeNormals: boolean): Uint8Array => {
    const writer = new BinaryWriter();
    const accessors: Accessor[] = [];
    const bufferViews: BufferView[] = [];
    const addAccessor = (
      accessor: Accessor,
      bytes: Uint8Array,
      target: number,
      byteStride?: number,
    ): number => {
      bufferViews.push(writer.addView(bytes, target, byteStride));
      accessors.push({ bufferView: bufferViews.length - 1, ...accessor });
      return accessors.length - 1;
    };

    const outputMeshes: Mesh[] = decoded.map(({ mesh, primitives }) => ({
      ...(mesh.name !== undefined ? { name: mesh.name } : {}),
      ...(mesh.extras !== undefined ? { extras: mesh.extras } : {}),
      primitives: primitives.map(({ positions, normals, indices, primitive }) => {
        const vertexCount = positions.length / 3;
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        for (let vertex = 0; vertex < vertexCount; vertex += 1) {
          for (let axis = 0; axis < 3; axis += 1) {
            const value = positions[vertex * 3 + axis]!;
            if (value < min[axis]!) min[axis] = value;
            if (value > max[axis]!) max[axis] = value;
          }
        }
        const positionAccessor = addAccessor(
          { componentType: 5126, count: vertexCount, type: "VEC3", min, max },
          floatBytes(positions),
          34962,
        );
        let normalAccessor: number;
        if (quantizeNormals) {
          // Signed normalized bytes, padded to a 4-byte stride.
          const packed = new Int8Array(vertexCount * 4);
          for (let vertex = 0; vertex < vertexCount; vertex += 1) {
            const nx = normals[vertex * 3]!;
            const ny = normals[vertex * 3 + 1]!;
            const nz = normals[vertex * 3 + 2]!;
            const length = Math.hypot(nx, ny, nz);
            const base = vertex * 4;
            if (length > 0) {
              const scale = 127 / length;
              packed[base] = Math.max(-127, Math.min(127, Math.round(nx * scale)));
              packed[base + 1] = Math.max(-127, Math.min(127, Math.round(ny * scale)));
              packed[base + 2] = Math.max(-127, Math.min(127, Math.round(nz * scale)));
            } else {
              packed[base + 2] = 127;
            }
          }
          normalAccessor = addAccessor(
            { componentType: 5120, normalized: true, count: vertexCount, type: "VEC3" },
            new Uint8Array(packed.buffer, packed.byteOffset, packed.byteLength),
            34962,
            4,
          );
        } else {
          normalAccessor = addAccessor(
            { componentType: 5126, count: vertexCount, type: "VEC3" },
            floatBytes(normals),
            34962,
          );
        }
        const uvs = new Uint16Array(vertexCount * 2);
        for (let vertex = 0; vertex < vertexCount; vertex += 1) {
          const [u, v] = obliqueUv(
            [positions[vertex * 3]!, positions[vertex * 3 + 1]!, positions[vertex * 3 + 2]!],
            bounds,
          );
          uvs[vertex * 2] = Math.round(u * 65535);
          uvs[vertex * 2 + 1] = Math.round(v * 65535);
        }
        const uvAccessor = addAccessor(
          { componentType: 5123, normalized: true, count: vertexCount, type: "VEC2" },
          new Uint8Array(uvs.buffer, uvs.byteOffset, uvs.byteLength),
          34962,
        );
        let tangentAccessor: number | undefined;
        if (includeTangents) {
          const tangents = packTangents(normals);
          tangentAccessor = addAccessor(
            { componentType: 5120, normalized: true, count: vertexCount, type: "VEC4" },
            new Uint8Array(tangents.buffer, tangents.byteOffset, tangents.byteLength),
            34962,
            4,
          );
        }
        const useUint16 = vertexCount < 65536;
        const indexData = useUint16 ? new Uint16Array(indices) : new Uint32Array(indices);
        const indexAccessor = addAccessor(
          { componentType: useUint16 ? 5123 : 5125, count: indices.length, type: "SCALAR" },
          new Uint8Array(indexData.buffer, indexData.byteOffset, indexData.byteLength),
          34963,
        );
        return {
          attributes: {
            POSITION: positionAccessor,
            NORMAL: normalAccessor,
            TEXCOORD_0: uvAccessor,
            ...(tangentAccessor !== undefined ? { TANGENT: tangentAccessor } : {}),
          },
          indices: indexAccessor,
          ...(primitive.material !== undefined ? { material: primitive.material } : {}),
          ...(primitive.mode !== undefined ? { mode: primitive.mode } : {}),
        };
      }),
    }));

    const binaryBytes = writer.toBytes();
    const output: Gltf = {
      ...json,
      meshes: outputMeshes,
      accessors,
      bufferViews,
      buffers: [{ byteLength: binaryBytes.byteLength }],
      extensionsUsed: [...new Set([...(json.extensionsUsed ?? []), "KHR_mesh_quantization"])],
      extensionsRequired: [...new Set([...(json.extensionsRequired ?? []), "KHR_mesh_quantization"])],
    };
    delete output.images;
    delete output.textures;
    delete output.samplers;
    return encodeGlb(output, binaryBytes);
  };

  const floatOutput = build(false);
  return floatOutput.byteLength <= MAX_ROOF_GLB_BYTES ? floatOutput : build(true);
}

function encodeGlb(json: Gltf, binary: Uint8Array): Uint8Array {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
  const jsonLength = jsonBytes.byteLength + jsonPad;
  const binPad = (4 - (binary.byteLength % 4)) % 4;
  const binLength = binary.byteLength + binPad;
  const hasBin = binary.byteLength > 0;
  const total = 12 + 8 + jsonLength + (hasBin ? 8 + binLength : 0);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, GLB_MAGIC, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonLength, true);
  view.setUint32(16, CHUNK_JSON, true);
  out.set(jsonBytes, 20);
  out.fill(0x20, 20 + jsonBytes.byteLength, 20 + jsonLength);
  if (hasBin) {
    const header = 20 + jsonLength;
    view.setUint32(header, binLength, true);
    view.setUint32(header + 4, CHUNK_BIN, true);
    out.set(binary, header + 8);
  }
  return out;
}

/** Build hook: post-process only the Tháp Rùa roof part GLBs. */
export function applyThapRuaRoofUv(
  monument: string,
  partName: string,
  glb: Uint8Array,
): Uint8Array {
  if (monument !== "thap-rua" || !usesGeneratedRoofUv(partName)) return glb;
  return compactGlbWithUv(glb);
}
