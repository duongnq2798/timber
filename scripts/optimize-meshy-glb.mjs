#!/usr/bin/env node
/**
 * Shrink a Meshy-exported GLB by re-encoding its embedded PBR textures.
 *
 * Reads a binary glTF 2.0 file, resizes every embedded image buffer to a square
 * size with sharp (from texture-pipeline's installed dependency, so no new
 * package is needed), re-encodes it as JPEG, and rewrites the GLB JSON chunk
 * and binary buffer with 4-byte aligned buffer views. Geometry, accessors,
 * materials and texture bindings are preserved untouched.
 *
 * Usage:
 *   node scripts/optimize-meshy-glb.mjs <input.glb> <output.glb>
 *     [--size 512] [--quality 82] [--max-bytes 450000]
 */
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharpPath = fileURLToPath(
  new URL("../texture-pipeline/node_modules/sharp", import.meta.url),
);
const sharp = require(sharpPath);

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

function parseArgs(argv) {
  const positional = [];
  const options = { size: 512, quality: 82, maxBytes: 450_000 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--size") options.size = Number(argv[++i]);
    else if (arg === "--quality") options.quality = Number(argv[++i]);
    else if (arg === "--max-bytes") options.maxBytes = Number(argv[++i]);
    else if (arg.startsWith("--")) throw new Error(`Unknown option ${arg}`);
    else positional.push(arg);
  }
  if (positional.length !== 2) {
    throw new Error(
      "Usage: node scripts/optimize-meshy-glb.mjs <input.glb> <output.glb> " +
        "[--size 512] [--quality 82] [--max-bytes 450000]",
    );
  }
  return { input: positional[0], output: positional[1], ...options };
}

function parseGlb(buffer, label) {
  if (buffer.byteLength < 12 || buffer.readUInt32LE(0) !== GLB_MAGIC) {
    throw new Error(`${label}: not a binary glTF file`);
  }
  if (buffer.readUInt32LE(4) !== 2) {
    throw new Error(`${label}: expected glTF version 2`);
  }
  let offset = 12;
  let json = null;
  let binary = null;
  while (offset + 8 <= buffer.byteLength) {
    const length = buffer.readUInt32LE(offset);
    const type = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + length;
    if (end > buffer.byteLength) throw new Error(`${label}: truncated chunk`);
    if (type === CHUNK_JSON) {
      json = JSON.parse(buffer.subarray(start, end).toString("utf8"));
    } else if (type === CHUNK_BIN) {
      binary = buffer.subarray(start, end);
    }
    offset = end;
  }
  if (json === null) throw new Error(`${label}: missing JSON chunk`);
  return { json, binary: binary ?? Buffer.alloc(0) };
}

function encodeGlb(json, binary) {
  const jsonBytes = Buffer.from(JSON.stringify(json), "utf8");
  const jsonPad = (4 - (jsonBytes.byteLength % 4)) % 4;
  const jsonLength = jsonBytes.byteLength + jsonPad;
  const binPad = (4 - (binary.byteLength % 4)) % 4;
  const binLength = binary.byteLength + binPad;
  const total = 12 + 8 + jsonLength + 8 + binLength;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(GLB_MAGIC, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonLength, 12);
  out.writeUInt32LE(CHUNK_JSON, 16);
  jsonBytes.copy(out, 20);
  out.fill(0x20, 20 + jsonBytes.byteLength, 20 + jsonLength);
  const binHeader = 20 + jsonLength;
  out.writeUInt32LE(binLength, binHeader);
  out.writeUInt32LE(CHUNK_BIN, binHeader + 4);
  binary.copy(out, binHeader + 8);
  return out;
}

/** Map image index -> PBR role so the normal map keeps full chroma. */
function imageRoles(json) {
  const roles = new Map();
  const textureSource = (textureIndex) =>
    json.textures?.[textureIndex]?.source;
  for (const material of json.materials ?? []) {
    const pbr = material.pbrMetallicRoughness ?? {};
    const bindings = [
      ["baseColor", pbr.baseColorTexture?.index],
      ["normal", material.normalTexture?.index],
      ["metallicRoughness", pbr.metallicRoughnessTexture?.index],
    ];
    for (const [role, textureIndex] of bindings) {
      if (textureIndex === undefined) continue;
      const source = textureSource(textureIndex);
      if (source !== undefined) roles.set(source, role);
    }
  }
  return roles;
}

function viewBytes(json, binary, viewIndex, label) {
  const view = json.bufferViews?.[viewIndex];
  if (view === undefined) throw new Error(`${label}: missing bufferView ${viewIndex}`);
  const start = view.byteOffset ?? 0;
  const end = start + view.byteLength;
  if (end > binary.byteLength) throw new Error(`${label}: bufferView ${viewIndex} out of range`);
  return binary.subarray(start, end);
}

async function reencodeImages(json, binary, options) {
  const roles = imageRoles(json);
  const replaced = new Map();
  for (const [index, image] of (json.images ?? []).entries()) {
    if (image.bufferView === undefined) {
      throw new Error(`image ${index}: only embedded bufferView images are supported`);
    }
    const original = viewBytes(json, binary, image.bufferView, `image ${index}`);
    const role = roles.get(index) ?? "other";
    const pipeline = sharp(original)
      .resize(options.size, options.size, { fit: "fill" })
      .removeAlpha()
      .jpeg({
        quality: options.quality,
        chromaSubsampling: role === "normal" ? "4:4:4" : "4:2:0",
      });
    const encoded = await pipeline.toBuffer();
    const meta = await sharp(encoded).metadata();
    if (meta.width !== options.size || meta.height !== options.size) {
      throw new Error(`image ${index}: resize produced ${meta.width}x${meta.height}`);
    }
    replaced.set(image.bufferView, encoded);
    image.mimeType = "image/jpeg";
    console.log(
      `  image ${index} (${role}): ${original.byteLength} B -> ${encoded.byteLength} B ` +
        `(${meta.width}x${meta.height} jpeg)`,
    );
  }
  return replaced;
}

function rebuildBinary(json, binary, replaced) {
  const views = json.bufferViews ?? [];
  const chunks = [];
  let offset = 0;
  for (const [index, view] of views.entries()) {
    const pad = (4 - (offset % 4)) % 4;
    if (pad > 0) {
      chunks.push(Buffer.alloc(pad));
      offset += pad;
    }
    const bytes = replaced.get(index) ?? viewBytes(json, binary, index, `bufferView ${index}`);
    view.byteOffset = offset;
    view.byteLength = bytes.byteLength;
    chunks.push(bytes);
    offset += bytes.byteLength;
  }
  const tailPad = (4 - (offset % 4)) % 4;
  if (tailPad > 0) chunks.push(Buffer.alloc(tailPad));
  const out = Buffer.concat(chunks);
  json.buffers = [{ ...(json.buffers?.[0] ?? {}), byteLength: out.byteLength }];
  return out;
}

function readPositionBounds(json, binary) {
  const primitive = json.meshes?.[0]?.primitives?.[0];
  const accessor = json.accessors?.[primitive?.attributes?.POSITION];
  if (accessor === undefined) throw new Error("mesh has no POSITION accessor");
  const view = json.bufferViews?.[accessor.bufferView];
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const stride = view.byteStride ?? 12;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const meanYByX = [0, 0];
  const countByX = [0, 0];
  const maxYByX = [-Infinity, -Infinity];
  const midX = ((accessor.min?.[0] ?? -1) + (accessor.max?.[0] ?? 1)) / 2;
  for (let i = 0; i < accessor.count; i += 1) {
    const base = start + i * stride;
    for (let axis = 0; axis < 3; axis += 1) {
      const value = binary.readFloatLE(base + axis * 4);
      if (value < min[axis]) min[axis] = value;
      if (value > max[axis]) max[axis] = value;
    }
    const x = binary.readFloatLE(base);
    const y = binary.readFloatLE(base + 4);
    const side = x < midX ? 0 : 1;
    meanYByX[side] += y;
    countByX[side] += 1;
    if (y > maxYByX[side]) maxYByX[side] = y;
  }
  return { min, max, meanYByX, countByX, maxYByX, vertexCount: accessor.count };
}

async function verifyGlb(file, options) {
  const buffer = readFileSync(file);
  const { json, binary } = parseGlb(buffer, "output");
  if (buffer.readUInt32LE(8) !== buffer.byteLength) {
    throw new Error("output: header length does not match file size");
  }
  const primitive = json.meshes?.[0]?.primitives?.[0];
  if (primitive === undefined) throw new Error("output: missing mesh primitive");
  const indexAccessor = json.accessors?.[primitive.indices];
  const triangles = (indexAccessor?.count ?? 0) / 3;
  const bounds = readPositionBounds(json, binary);
  const material = json.materials?.[0] ?? {};
  const pbr = material.pbrMetallicRoughness ?? {};
  const textureNames = {
    baseColorTexture: pbr.baseColorTexture?.index,
    normalTexture: material.normalTexture?.index,
    metallicRoughnessTexture: pbr.metallicRoughnessTexture?.index,
  };
  for (const [name, textureIndex] of Object.entries(textureNames)) {
    if (textureIndex === undefined) throw new Error(`output: missing ${name}`);
    const source = json.textures?.[textureIndex]?.source;
    const image = json.images?.[source];
    if (image === undefined) throw new Error(`output: ${name} has no image`);
    const bytes = viewBytes(json, binary, image.bufferView, `image ${name}`);
    const meta = await sharp(bytes).metadata();
    if (meta.width !== options.size || meta.height !== options.size) {
      throw new Error(`output: ${name} is ${meta.width}x${meta.height}`);
    }
  }
  if (buffer.byteLength > options.maxBytes) {
    throw new Error(
      `output: ${buffer.byteLength} B exceeds --max-bytes ${options.maxBytes}`,
    );
  }
  console.log(`verified ${file}`);
  console.log(`  size: ${buffer.byteLength} B (limit ${options.maxBytes} B)`);
  console.log(`  vertices: ${bounds.vertexCount}, triangles: ${triangles}`);
  console.log(
    `  bounds min [${bounds.min.map((v) => v.toFixed(3)).join(", ")}] ` +
      `max [${bounds.max.map((v) => v.toFixed(3)).join(", ")}]`,
  );
  console.log(
    `  head-end check: -X meanY ${(bounds.meanYByX[0] / bounds.countByX[0]).toFixed(3)} ` +
      `maxY ${bounds.maxYByX[0].toFixed(3)}; +X meanY ` +
      `${(bounds.meanYByX[1] / bounds.countByX[1]).toFixed(3)} maxY ` +
      `${bounds.maxYByX[1].toFixed(3)}`,
  );
  return { bytes: buffer.byteLength, triangles, bounds };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const source = readFileSync(options.input);
  const { json, binary } = parseGlb(source, "input");
  console.log(
    `input ${options.input}: ${source.byteLength} B, ${json.images?.length ?? 0} images`,
  );
  const replaced = await reencodeImages(json, binary, options);
  const outBinary = rebuildBinary(json, binary, replaced);
  const out = encodeGlb(json, outBinary);
  mkdirSync(path.dirname(path.resolve(options.output)), { recursive: true });
  writeFileSync(options.output, out);
  await verifyGlb(options.output, options);
  console.log(`wrote ${options.output} (${statSync(options.output).size} B)`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
