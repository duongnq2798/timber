#!/usr/bin/env node
/**
 * Pre-bake every texture the scene loads into public/textures/*.webp.
 *
 * Two kinds of output:
 *   1. Original procedural maps (terracotta tile, brick, glazed screen,
 *      lacquer, gold leaf, painted red, water ripple, moss mask), generated
 *      here so the browser never runs 512 px fbm noise on the main thread.
 *   2. CC0 source maps (Poly Haven rough_wood + worn_mossy_plasterwall,
 *      ambientCG Rock032) converted from the downloaded 1K JPGs to WebP and
 *      resized per material-spec.json. Roughness maps are remapped into the
 *      spec's roughness range so material.roughness stays 1.0.
 *
 * Usage:
 *   node scripts/bake-textures.mjs [--sources <dir>] [--skip-cc0]
 *
 * `--sources` points at a directory holding the downloaded CC0 JPGs (looked up
 * by basename, recursively). Only image magic bytes are accepted; nothing from
 * the source directory is executed. Without `--sources` the CC0 outputs are
 * skipped and only the procedural maps are regenerated.
 */
import { readFile, readdir, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "public", "textures");

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  return index === -1 ? null : (process.argv[index + 1] ?? null);
}

const sourceDir = argValue("--sources");
const skipCc0 = process.argv.includes("--skip-cc0") || sourceDir === null;

// ---------------------------------------------------------------------------
// Deterministic noise (same family as the old runtime generators)
// ---------------------------------------------------------------------------

function hash2(ix, iy, seed) {
  let h = seed | 0;
  h = Math.imul(h ^ ix, 0x27d4eb2d);
  h = Math.imul(h ^ iy, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967295;
}

const smoothstep = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const byte = (v) => Math.max(0, Math.min(255, Math.round(v)));

function valueNoise(size, cells, seed) {
  const out = new Float32Array(size * size);
  const step = size / cells;
  for (let y = 0; y < size; y += 1) {
    const fy = y / step;
    const y0 = Math.floor(fy) % cells;
    const y1 = (y0 + 1) % cells;
    const ty = smoothstep(fy - Math.floor(fy));
    for (let x = 0; x < size; x += 1) {
      const fx = x / step;
      const x0 = Math.floor(fx) % cells;
      const x1 = (x0 + 1) % cells;
      const tx = smoothstep(fx - Math.floor(fx));
      const top = mix(hash2(x0, y0, seed), hash2(x1, y0, seed), tx);
      const bottom = mix(hash2(x0, y1, seed), hash2(x1, y1, seed), tx);
      out[y * size + x] = mix(top, bottom, ty);
    }
  }
  return out;
}

function fbm(size, seed) {
  const octaves = [
    { cells: 4, weight: 0.5, seed },
    { cells: 8, weight: 0.26, seed: seed + 1 },
    { cells: 16, weight: 0.15, seed: seed + 2 },
    { cells: 32, weight: 0.09, seed: seed + 3 },
  ];
  const out = new Float32Array(size * size);
  for (const octave of octaves) {
    const layer = valueNoise(size, octave.cells, octave.seed);
    for (let i = 0; i < out.length; i += 1) {
      out[i] += layer[i] * octave.weight;
    }
  }
  return out;
}

/** Convert a scalar height field to an OpenGL tangent-space normal map. */
function heightToNormalRgba(height, width, heightPx, strength) {
  const data = new Uint8Array(width * heightPx * 4);
  const at = (x, y) =>
    height[((y + heightPx) % heightPx) * width + ((x + width) % width)];
  for (let y = 0; y < heightPx; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const length = Math.hypot(dx, dy, 1);
      const offset = (y * width + x) * 4;
      data[offset] = byte(((-dx / length) * 0.5 + 0.5) * 255);
      data[offset + 1] = byte(((-dy / length) * 0.5 + 0.5) * 255);
      data[offset + 2] = byte(((1 / length) * 0.5 + 0.5) * 255);
      data[offset + 3] = 255;
    }
  }
  return data;
}

function grayRgba(size, fn) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const value = fn(x, y, y * size + x);
      const offset = (y * size + x) * 4;
      data[offset] = byte(value);
      data[offset + 1] = byte(value);
      data[offset + 2] = byte(value);
      data[offset + 3] = 255;
    }
  }
  return data;
}

async function writeRawWebp(file, data, width, height) {
  await sharp(Buffer.from(data), {
    raw: { width, height, channels: 4 },
  })
    .webp({ quality: 82, effort: 6 })
    .toFile(path.join(outDir, file));
}

// ---------------------------------------------------------------------------
// Procedural maps
// ---------------------------------------------------------------------------

async function bakeProcedural() {
  const S = 512;

  // terracotta — brightness-only fired-clay field, mottling + edge darkening.
  {
    const mottle = fbm(S, 401);
    const grain = valueNoise(S, 48, 407);
    const data = grayRgba(S, (x, y, i) => {
      const u = x / S;
      const v = y / S;
      const edge = Math.min(Math.min(u, 1 - u), Math.min(v, 1 - v)) * 2;
      const edgeDarken = Math.pow(Math.max(0, 1 - edge / 0.18), 2);
      return (
        228 + (mottle[i] - 0.5) * 30 + (grain[i] - 0.5) * 12 - edgeDarken * 56
      );
    });
    await writeRawWebp("tile_albedo.webp", data, S, S);
  }

  // terracotta — single-tile clay relief (pores, kiln warp, chipped edges).
  {
    const warp = fbm(S, 419);
    const pores = valueNoise(S, 96, 421);
    const height = new Float32Array(S * S);
    for (let y = 0; y < S; y += 1) {
      for (let x = 0; x < S; x += 1) {
        const i = y * S + x;
        const u = x / S;
        const v = y / S;
        const edge = Math.min(Math.min(u, 1 - u), Math.min(v, 1 - v)) * 2;
        const chip = edge < 0.06 ? 0.16 * hash2(Math.floor(x / 6), Math.floor(y / 6), 431) : 0;
        const dome = Math.sin(Math.PI * clamp01(u)) * Math.sin(Math.PI * clamp01(v)) * 0.1;
        height[i] =
          0.5 + dome + (warp[i] - 0.5) * 0.3 + (pores[i] - 0.5) * 0.22 - chip;
      }
    }
    await writeRawWebp(
      "tile_normal.webp",
      heightToNormalRgba(height, S, S, 4),
      S,
      S,
    );
  }

  // terracotta — roughness 0.80 in weathered patches to 0.94 on clean clay.
  {
    const patch = fbm(S, 433);
    const data = grayRgba(S, (x, y, i) => {
      const weathered = smoothstep(clamp01((patch[i] - 0.42) / 0.3));
      const rough = 0.94 - weathered * 0.14;
      return rough * 255;
    });
    await writeRawWebp("tile_rough.webp", data, S, S);
  }

  // brick — brightness-only stretcher-bond field, worn edges, pale mortar.
  const brickHeight = new Float32Array(S * S);
  {
    const brickH = S / 8;
    const brickW = S / 4;
    const mortar = 3;
    const grain = valueNoise(S, 64, 307);
    const data = grayRgba(S, (x, y, i) => {
      const row = Math.floor(y / brickH);
      const rowOffset = (row % 2) * (brickW / 2);
      const shifted = (x + rowOffset) % S;
      const column = Math.floor(shifted / brickW);
      const yWithin = y % brickH;
      const xWithin = shifted % brickW;
      const isMortar = yWithin < mortar || xWithin < mortar;
      const edge = Math.min(yWithin, brickH - yWithin, xWithin, brickW - xWithin);
      const worn = edge < 6 ? 0.92 : 1;
      const shade =
        196 + hash2(column, row, 307) * 26 + (grain[i] - 0.5) * 12;
      const value = isMortar ? 238 + (grain[i] - 0.5) * 8 : shade * worn;
      brickHeight[i] = isMortar ? 0.28 : 0.72 * worn;
      return value;
    });
    await writeRawWebp("brick_albedo.webp", data, S, S);
    await writeRawWebp(
      "brick_normal.webp",
      heightToNormalRgba(brickHeight, S, S, 4),
      S,
      S,
    );
    const roughData = grayRgba(S, (x, y, i) => {
      const yWithin = y % (S / 8);
      const rowOffset = (Math.floor(y / (S / 8)) % 2) * (S / 8);
      const shifted = (x + rowOffset) % S;
      const xWithin = shifted % (S / 4);
      const isMortar = yWithin < 3 || xWithin < 3;
      const rough = isMortar ? 0.94 : 0.84 + (brickHeight[i] - 0.72) * 0.4;
      return Math.max(0.84, Math.min(0.94, rough)) * 255;
    });
    await writeRawWebp("brick_rough.webp", roughData, S, S);
  }

  // glazed green screen — near-white brightness map (baseColor is the albedo),
  // darker pooled edges and sparse yellow-ochre flecks.
  {
    const mottle = fbm(S, 503);
    const grain = valueNoise(S, 64, 509);
    const fleck = valueNoise(S, 24, 521);
    const data = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y += 1) {
      for (let x = 0; x < S; x += 1) {
        const i = y * S + x;
        const u = x / S;
        const v = y / S;
        const edge = Math.min(Math.min(u, 1 - u), Math.min(v, 1 - v)) * 2;
        const pool = Math.pow(Math.max(0, 1 - edge / 0.14), 2);
        let value = 242 + (mottle[i] - 0.5) * 18 + (grain[i] - 0.5) * 10;
        value -= pool * 52;
        const offset = i * 4;
        const ochre = fleck[i] > 0.8 ? (fleck[i] - 0.8) / 0.2 : 0;
        data[offset] = byte(value);
        data[offset + 1] = byte(value * (1 - ochre * 0.1));
        data[offset + 2] = byte(value * (1 - ochre * 0.34));
        data[offset + 3] = 255;
      }
    }
    await writeRawWebp("glazed_albedo.webp", data, S, S);
  }

  // glazed green screen — quatrefoil/floral grille relief.
  {
    const cells = 4;
    const height = new Float32Array(S * S);
    for (let y = 0; y < S; y += 1) {
      for (let x = 0; x < S; x += 1) {
        const u = (x / S) * cells;
        const v = (y / S) * cells;
        const cu = u - Math.floor(u) - 0.5;
        const cv = v - Math.floor(v) - 0.5;
        // Four lobes around the cell centre form a quatrefoil ridge.
        let ridge = 0;
        for (const [ox, oy] of [
          [0.22, 0],
          [-0.22, 0],
          [0, 0.22],
          [0, -0.22],
        ]) {
          const d = Math.hypot(cu - ox, cv - oy);
          ridge = Math.max(ridge, Math.max(0, 1 - Math.abs(d - 0.2) / 0.07));
        }
        const centre = Math.max(0, 1 - Math.hypot(cu, cv) / 0.09);
        height[y * S + x] = 0.35 + ridge * 0.5 + centre * 0.15;
      }
    }
    await writeRawWebp(
      "glazed_normal.webp",
      heightToNormalRgba(height, S, S, 5),
      S,
      S,
    );
    const patch = fbm(S, 541);
    const worn = grayRgba(S, (x, y, i) => {
      const t = smoothstep(clamp01((patch[i] - 0.45) / 0.3));
      return (0.42 + t * 0.13) * 255;
    });
    await writeRawWebp("glazed_rough.webp", worn, S, S);
  }

  // red lacquer — subtle fine grain, near-uniform (baseColor is the albedo).
  {
    const grain = valueNoise(S, 128, 601);
    const fine = valueNoise(S, 256, 607);
    const data = grayRgba(S, (x, y, i) => 238 + (grain[i] - 0.5) * 10 + (fine[i] - 0.5) * 6);
    await writeRawWebp("lacquer_albedo.webp", data, S, S);
    const height = new Float32Array(S * S);
    for (let i = 0; i < height.length; i += 1) {
      height[i] = 0.5 + (grain[i] - 0.5) * 0.5 + (fine[i] - 0.5) * 0.2;
    }
    await writeRawWebp(
      "lacquer_normal.webp",
      heightToNormalRgba(height, S, S, 2),
      S,
      S,
    );
    const patch = fbm(S, 613);
    const rough = grayRgba(S, (x, y, i) => {
      const value = 0.42 + (patch[i] - 0.5) * 0.16 + (grain[i] - 0.5) * 0.04;
      return clamp01((value - 0.38) / 0.14) * 0.14 * 255 + 0.38 * 255;
    });
    await writeRawWebp("lacquer_rough.webp", rough, S, S);
  }

  // gold leaf — faint lap texture and burnished-to-worn roughness 0.30–0.42.
  {
    const lap = valueNoise(S, 32, 701);
    const grain = valueNoise(S, 128, 709);
    const height = new Float32Array(S * S);
    for (let y = 0; y < S; y += 1) {
      for (let x = 0; x < S; x += 1) {
        const i = y * S + x;
        const bands = Math.sin((y / S) * Math.PI * 24) * 0.06;
        height[i] = 0.5 + bands + (lap[i] - 0.5) * 0.18 + (grain[i] - 0.5) * 0.06;
      }
    }
    await writeRawWebp(
      "gold_normal.webp",
      heightToNormalRgba(height, S, S, 1.5),
      S,
      S,
    );
    const patch = fbm(S, 719);
    const rough = grayRgba(S, (x, y, i) => {
      const worn = smoothstep(clamp01((patch[i] - 0.42) / 0.3));
      return (0.3 + worn * 0.12) * 255;
    });
    await writeRawWebp("gold_rough.webp", rough, S, S);
  }

  // painted red — brightness/desaturation variation only; baseColor is albedo.
  {
    const mottle = fbm(S, 733);
    const run = valueNoise(S, 16, 739);
    const data = grayRgba(S, (x, y, i) => {
      const streak = Math.max(0, run[i] - 0.62) / 0.38;
      return 240 + (mottle[i] - 0.5) * 18 - streak * 26;
    });
    await writeRawWebp("paintedred_albedo.webp", data, S, S);
    const patch = fbm(S, 743);
    const rough = grayRgba(S, (x, y, i) => {
      const chalky = smoothstep(clamp01((patch[i] - 0.45) / 0.3));
      return (0.72 + chalky * 0.14) * 255;
    });
    await writeRawWebp("paintedred_rough.webp", rough, S, S);
  }

  // water — gentle tileable ripple normals.
  {
    const ripple = fbm(S, 809);
    const detail = valueNoise(S, 24, 811);
    const height = new Float32Array(S * S);
    for (let y = 0; y < S; y += 1) {
      for (let x = 0; x < S; x += 1) {
        const i = y * S + x;
        const u = (x / S) * Math.PI * 2;
        const v = (y / S) * Math.PI * 2;
        height[i] =
          0.5 +
          Math.sin(u * 3 + Math.sin(v * 2) * 0.8) * 0.06 +
          Math.sin(v * 4 + Math.sin(u * 3) * 0.6) * 0.05 +
          (ripple[i] - 0.5) * 0.2 +
          (detail[i] - 0.5) * 0.06;
      }
    }
    await writeRawWebp(
      "water_normal.webp",
      heightToNormalRgba(height, S, S, 2),
      S,
      S,
    );
  }

  // moss mask — 256 px tileable mask for the pillar shader.
  {
    const M = 256;
    const blobs = fbm(M, 509);
    const detail = valueNoise(M, 32, 514);
    const data = grayRgba(M, (x, y, i) => {
      const base = clamp01((blobs[i] - 0.26) / 0.5);
      const value = Math.min(1, base * 0.88 + detail[i] * 0.12);
      return value * 255;
    });
    await writeRawWebp("moss_mask.webp", data, M, M);
  }
}

// ---------------------------------------------------------------------------
// CC0 source conversion
// ---------------------------------------------------------------------------

async function collectSources(dir) {
  const found = new Map();
  async function walk(current) {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        found.set(entry.name.toLowerCase(), full);
      }
    }
  }
  await walk(dir);
  return found;
}

function magicOk(buffer) {
  // JPEG (FF D8 FF) or PNG (89 50 4E 47 0D 0A 1A 0A)
  const jpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const png =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  return jpeg || png;
}

async function convertMap(sources, sourceName, outFile, size) {
  const file = sources.get(sourceName.toLowerCase());
  if (file === undefined) {
    throw new Error(`Missing CC0 source: ${sourceName}`);
  }
  const buffer = await readFile(file);
  if (!magicOk(buffer)) {
    throw new Error(`Refusing non-image source: ${sourceName}`);
  }
  await sharp(buffer)
    .resize(size, size, { fit: "fill" })
    .removeAlpha()
    .webp({ quality: 80, effort: 6 })
    .toFile(path.join(outDir, outFile));
}

async function convertRoughness(sources, sourceName, outFile, size, range) {
  const file = sources.get(sourceName.toLowerCase());
  if (file === undefined) {
    throw new Error(`Missing CC0 source: ${sourceName}`);
  }
  const buffer = await readFile(file);
  if (!magicOk(buffer)) {
    throw new Error(`Refusing non-image source: ${sourceName}`);
  }
  const { data, info } = await sharp(buffer)
    .resize(size, size, { fit: "fill" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let min = 255;
  let max = 0;
  for (const value of data) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  const span = Math.max(1, max - min);
  const [lo, hi] = range;
  const rgb = Buffer.alloc(info.width * info.height * 3);
  for (let i = 0; i < data.length; i += 1) {
    const t = (data[i] - min) / span;
    const value = Math.round((lo + t * (hi - lo)) * 255);
    rgb[i * 3] = value;
    rgb[i * 3 + 1] = value;
    rgb[i * 3 + 2] = value;
  }
  await sharp(rgb, {
    raw: { width: info.width, height: info.height, channels: 3 },
  })
    .webp({ quality: 82, effort: 6 })
    .toFile(path.join(outDir, outFile));
}

async function bakeCc0() {
  const sources = await collectSources(sourceDir);

  // Poly Haven rough_wood — limWood + soffit.
  await convertMap(sources, "rough_wood_diff_1k.jpg", "limwood_albedo.webp", 1024);
  await convertMap(sources, "rough_wood_nor_gl_1k.jpg", "limwood_normal.webp", 1024);
  await convertRoughness(
    sources,
    "rough_wood_rough_1k.jpg",
    "limwood_rough.webp",
    512,
    [0.68, 0.88],
  );
  await convertMap(sources, "rough_wood_arm_1k.jpg", "limwood_arm.webp", 512);

  // ambientCG Rock032 — stone.
  await convertMap(sources, "Rock032_1K-JPG_Color.jpg", "stone_albedo.webp", 512);
  await convertMap(sources, "Rock032_1K-JPG_NormalGL.jpg", "stone_normal.webp", 512);
  await convertRoughness(
    sources,
    "Rock032_1K-JPG_Roughness.jpg",
    "stone_rough.webp",
    512,
    [0.82, 0.94],
  );
  await convertMap(
    sources,
    "Rock032_1K-JPG_AmbientOcclusion.jpg",
    "stone_ao.webp",
    512,
  );

  // Poly Haven worn_mossy_plasterwall — plasteredBrick.
  await convertMap(
    sources,
    "worn_mossy_plasterwall_diff_1k.jpg",
    "plaster_albedo.webp",
    512,
  );
  await convertMap(
    sources,
    "worn_mossy_plasterwall_nor_gl_1k.jpg",
    "plaster_normal.webp",
    512,
  );
  await convertRoughness(
    sources,
    "worn_mossy_plasterwall_rough_1k.jpg",
    "plaster_rough.webp",
    512,
    [0.88, 0.96],
  );
  await convertMap(
    sources,
    "worn_mossy_plasterwall_arm_1k.jpg",
    "plaster_arm.webp",
    512,
  );
}

// ---------------------------------------------------------------------------

async function main() {
  await mkdir(outDir, { recursive: true });
  await bakeProcedural();
  if (!skipCc0) {
    await bakeCc0();
  } else {
    console.log("Skipping CC0 maps (pass --sources <dir> to regenerate them).");
  }
  const files = (await readdir(outDir)).filter((name) => name.endsWith(".webp")).sort();
  let total = 0;
  for (const name of files) {
    const info = await stat(path.join(outDir, name));
    total += info.size;
    console.log(`${name}: ${(info.size / 1024).toFixed(1)} KB`);
  }
  console.log(`total: ${(total / 1024).toFixed(1)} KB`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
