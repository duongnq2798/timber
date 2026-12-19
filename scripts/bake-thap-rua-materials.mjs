#!/usr/bin/env node
/**
 * Deterministic procedural PBR generator for Tháp Rùa (v6.1 weathering pass).
 *
 * Replaces the v6.0 flat tan stucco / checkerboard roof / orange brick / muddy
 * lawn with tileable fractal maps calibrated to the tr-front, tr-side, tr-crown
 * and tr-angle reference photographs:
 *
 *   lime_plaster     cool grey off-white weathered lime plaster with pale
 *                    patches, soft fine broken-plaster grain, sparse seam moss
 *   terracotta_tile  dark weathered charcoal-grey mossy tubular roof tiles
 *                    (ngói ống xám rêu mốc đậm; real ribs come from geometry)
 *   limestone        pale weathered grey plinth stone (~40% lighter) with
 *                    lichen and soft damp
 *   glazed_green     natural mottled Hanoi park turf: varied olive-green
 *                    blades with damp soil and moss patches near the edges
 *   brick_tread      faded dusty panels, desaturated ~50% toward grey-rose
 *                    with lime bloom (kept for other monuments' plinths)
 *   pond_water       deep emerald-jade Hoàn Kiếm water with low-frequency
 *                    ripple normals and soft reflective roughness
 *
 * Each slot writes three tileable WebP maps:
 *   <id>_albedo.webp  sRGB colour
 *   <id>_normal.webp  tangent-space normal (+Y OpenGL)
 *   <id>_orm.webp     linear R = AO, G = roughness, B = metalness (0)
 *
 * Usage:
 *   node scripts/bake-thap-rua-materials.mjs [--out <dir>] [--seed-offset <n>]
 *
 * The same script also refreshes manifest.json beside the maps.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  return index === -1 ? null : (process.argv[index + 1] ?? null);
}

const outDir = argValue("--out")
  ? path.resolve(argValue("--out"))
  : path.join(root, "public", "textures", "heritage", "thap-rua");
const SEED_OFFSET = Number(argValue("--seed-offset") ?? 0) | 0;
const SIZE = 512;

// ---------------------------------------------------------------------------
// Deterministic, tileable noise primitives
// ---------------------------------------------------------------------------

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a, b, t) => a + (b - a) * t;
const smoothstep = (edge0, edge1, x) => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};
const byte = (v) => Math.max(0, Math.min(255, Math.round(v)));

function hash2(ix, iy, seed) {
  let h = (seed + SEED_OFFSET) | 0;
  h = Math.imul(h ^ ix, 0x27d4eb2d);
  h = Math.imul(h ^ iy, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967295;
}

/** Periodic value noise: wraps on [0, size) so every map tiles seamlessly. */
function valueNoise(size, cellsX, cellsY, seed) {
  const out = new Float32Array(size * size);
  const stepX = size / cellsX;
  const stepY = size / cellsY;
  for (let y = 0; y < size; y += 1) {
    const fy = y / stepY;
    const y0 = ((Math.floor(fy) % cellsY) + cellsY) % cellsY;
    const y1 = (y0 + 1) % cellsY;
    const ty = fy - Math.floor(fy);
    const sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < size; x += 1) {
      const fx = x / stepX;
      const x0 = ((Math.floor(fx) % cellsX) + cellsX) % cellsX;
      const x1 = (x0 + 1) % cellsX;
      const tx = fx - Math.floor(fx);
      const sx = tx * tx * (3 - 2 * tx);
      const top = mix(hash2(x0, y0, seed), hash2(x1, y0, seed), sx);
      const bottom = mix(hash2(x0, y1, seed), hash2(x1, y1, seed), sx);
      out[y * size + x] = mix(top, bottom, sy);
    }
  }
  return out;
}

/** Tileable fractal Brownian motion over `size` with anisotropic base cells. */
function fbm(size, cellsX, cellsY, octaves, seed, gain = 0.5) {
  const out = new Float32Array(size * size);
  let amplitude = 1;
  let total = 0;
  let cx = cellsX;
  let cy = cellsY;
  for (let octave = 0; octave < octaves; octave += 1) {
    const layer = valueNoise(size, Math.max(1, Math.round(cx)), Math.max(1, Math.round(cy)), seed + octave * 131);
    for (let i = 0; i < out.length; i += 1) {
      out[i] += layer[i] * amplitude;
    }
    total += amplitude;
    amplitude *= gain;
    cx *= 2;
    cy *= 2;
  }
  for (let i = 0; i < out.length; i += 1) {
    out[i] /= total;
  }
  return out;
}

/** Vertical (v-stretched) streak field: high horizontal, low vertical cells. */
function streaks(size, cellsX, cellsY, octaves, seed) {
  return fbm(size, cellsX, cellsY, octaves, seed, 0.55);
}

function palette(t, stops) {
  const v = clamp01(t);
  for (let i = 0; i < stops.length - 1; i += 1) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (v <= t1) {
      const f = clamp01((v - t0) / (t1 - t0 || 1));
      return [mix(c0[0], c1[0], f), mix(c0[1], c1[1], f), mix(c0[2], c1[2], f)];
    }
  }
  return stops[stops.length - 1][1];
}

// ---------------------------------------------------------------------------
// Map encoders
// ---------------------------------------------------------------------------

function albedoBuffer(rgb) {
  const out = Buffer.alloc(SIZE * SIZE * 3);
  for (let i = 0; i < SIZE * SIZE; i += 1) {
    out[i * 3] = byte(rgb[i * 3]);
    out[i * 3 + 1] = byte(rgb[i * 3 + 1]);
    out[i * 3 + 2] = byte(rgb[i * 3 + 2]);
  }
  return out;
}

function normalBuffer(height, strength) {
  const out = Buffer.alloc(SIZE * SIZE * 3);
  const at = (x, y) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const i = (y * SIZE + x) * 3;
      out[i] = byte((dx * inv * 0.5 + 0.5) * 255);
      out[i + 1] = byte((dy * inv * 0.5 + 0.5) * 255);
      out[i + 2] = byte((inv * 0.5 + 0.5) * 255);
    }
  }
  return out;
}

function ormBuffer(ao, roughness) {
  const out = Buffer.alloc(SIZE * SIZE * 3);
  for (let i = 0; i < SIZE * SIZE; i += 1) {
    out[i * 3] = byte(clamp01(ao[i]) * 255);
    out[i * 3 + 1] = byte(clamp01(roughness[i]) * 255);
    out[i * 3 + 2] = 0;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Material recipes
// ---------------------------------------------------------------------------

/** Mottled near-white cool grey lime plaster with flaking charcoal damp patches. */
function limePlaster() {
  const macro = fbm(SIZE, 4, 4, 4, 101);
  const mottle = fbm(SIZE, 12, 12, 4, 211);
  const fine = fbm(SIZE, 52, 52, 3, 307);
  const grain = valueNoise(SIZE, 128, 128, 401);
  // Finer, vertically stretched damp streaks (3-5x the old macro blobs).
  const damp = streaks(SIZE, 40, 7, 4, 503);
  const patchField = fbm(SIZE, 15, 13, 4, 601);
  const poreField = fbm(SIZE, 72, 72, 2, 701);
  const mossField = fbm(SIZE, 22, 22, 3, 809);
  const mossMacro = fbm(SIZE, 6, 6, 2, 907);
  // Fine-scale broken plaster: fractured grain + warp that keeps every patch
  // edge soft and irregular (no crisp repeated black blocks).
  const broken = fbm(SIZE, 46, 40, 4, 617);
  const brokenWarp = fbm(SIZE, 88, 76, 3, 631);
  const stainTex = fbm(SIZE, 9, 9, 4, 641);

  const rgb = new Float32Array(SIZE * SIZE * 3);
  const height = new Float32Array(SIZE * SIZE);
  const ao = new Float32Array(SIZE * SIZE);
  const rough = new Float32Array(SIZE * SIZE);

  for (let i = 0; i < SIZE * SIZE; i += 1) {
    const m = mottle[i] * 0.62 + macro[i] * 0.38;
    // Cool grey off-white weathered lime plaster (tr-front / tr-side patina).
    const base = palette(m, [
      [0.0, [170, 175, 176]],
      [0.35, [196, 201, 201]],
      [0.62, [216, 221, 220]],
      [0.82, [231, 235, 233]],
      [1.0, [245, 247, 243]],
    ]);
    const g = (grain[i] - 0.5) * 12 + (fine[i] - 0.5) * 22;
    let r = base[0] + g;
    let gr = base[1] + g;
    let b = base[2] + g;

    // Localised soft flaking damp clusters: warped, low-contrast cool grey
    // (never near-black), concentrated in vertical runoff pockets.
    const field = patchField[i] * 0.56 + damp[i] * 0.44 + (brokenWarp[i] - 0.5) * 0.18;
    const flake = smoothstep(0.56, 0.8, field) * (0.45 + 0.55 * broken[i]);
    const flakeRim = smoothstep(0.49, 0.59, field) * (1 - smoothstep(0.59, 0.72, field));
    const dark = 1 - flake * 0.2 - flakeRim * 0.05;
    r *= dark;
    gr *= dark;
    b *= dark;
    // Slight cool damp cast inside the flaking clusters.
    gr += flake * 2;
    b += flake * 3;

    // Medium-scale grey damp staining (soft, fractal-edged) layered under the
    // shader's object-space staining, plus fine broken plaster grain.
    const stainAmt = smoothstep(0.52, 0.78, stainTex[i] * 0.65 + broken[i] * 0.35) * 0.24;
    const breakFine = smoothstep(0.55, 0.82, broken[i] + (brokenWarp[i] - 0.5) * 0.22);
    const crack = smoothstep(0.84, 0.95, poreField[i]) * 0.1;
    const pit = smoothstep(0.76, 0.86, fine[i]) * 0.09;
    const shade = 1 - crack - pit - breakFine * 0.15 - stainAmt;
    r *= shade;
    gr *= shade;
    b *= shade;

    // Sparse moss in seams/crevices.
    const moss = smoothstep(0.7, 0.8, mossField[i]) * smoothstep(0.46, 0.66, mossMacro[i]) * 0.5;
    r = mix(r, 104, moss * 0.34);
    gr = mix(gr, 122, moss * 0.34);
    b = mix(b, 80, moss * 0.34);

    const k = i * 3;
    rgb[k] = r;
    rgb[k + 1] = gr;
    rgb[k + 2] = b;

    height[i] = 0.4 * mottle[i] + 0.26 * fine[i] + 0.1 * grain[i] + 0.12 * broken[i] - 0.16 * flake - 0.14 * breakFine - 0.14 * crack - 0.12 * pit;
    ao[i] = clamp01(1 - 0.14 * flake - 0.12 * breakFine - 0.14 * crack - 0.14 * pit - 0.05 * (1 - fine[i]));
    rough[i] = clamp01(0.89 + 0.05 * fine[i] + 0.03 * flake + 0.02 * breakFine - 0.02 * macro[i]);
  }
  return { rgb, height, ao, rough, normalStrength: 4.0 };
}

/**
 * Dark weathered charcoal-grey mossy tubular roof tiles (ngói ống xám rêu mốc
 * đậm). The curved roof geometry carries the real tile ribs, so this map has
 * no baked ribs or checker pattern — only charcoal grey mottling, dark damp
 * runoff and moss patches matching tr-crown / tr-front.
 */
function terracottaTile() {
  const macro = fbm(SIZE, 4, 4, 4, 1111);
  const mottle = fbm(SIZE, 14, 14, 4, 1213);
  const fine = fbm(SIZE, 56, 56, 3, 1307);
  const speck = valueNoise(SIZE, 160, 160, 1409);
  const speckCoarse = valueNoise(SIZE, 64, 64, 1411);
  const dampStreak = streaks(SIZE, 22, 5, 3, 1511);
  const mossField = fbm(SIZE, 11, 11, 4, 1613);
  const mossMacro = fbm(SIZE, 5, 5, 2, 1651);
  const warm = fbm(SIZE, 7, 7, 3, 1717);

  const rgb = new Float32Array(SIZE * SIZE * 3);
  const height = new Float32Array(SIZE * SIZE);
  const ao = new Float32Array(SIZE * SIZE);
  const rough = new Float32Array(SIZE * SIZE);

  for (let i = 0; i < SIZE * SIZE; i += 1) {
    const t = clamp01(0.42 * macro[i] + 0.36 * mottle[i] + 0.22 * fine[i]);
    const base = palette(t, [
      [0.0, [34, 37, 36]],
      [0.3, [50, 54, 52]],
      [0.55, [66, 70, 66]],
      [0.78, [84, 87, 80]],
      [1.0, [104, 106, 97]],
    ]);
    // Speckled charcoal-grey grain (dark and pale flecks).
    const g = (fine[i] - 0.5) * 18 + (speck[i] - 0.5) * 28 + (speckCoarse[i] - 0.5) * 16;
    let r = base[0] + g;
    let gr = base[1] + g;
    let b = base[2] + g;

    // Sparse weathered clay undertone on worn spots.
    const warmAmt = smoothstep(0.62, 0.8, warm[i]) * 0.12;
    r = mix(r, 88, warmAmt);
    gr = mix(gr, 80, warmAmt);
    b = mix(b, 70, warmAmt);

    // Soft damp runoff streaks, no periodic pattern.
    const streak = smoothstep(0.54, 0.74, dampStreak[i]) * 0.28;
    const dark = 1 - streak;
    r *= dark;
    gr *= dark;
    b *= dark;

    // Mossy patches tucked into the tile troughs.
    const moss = smoothstep(0.56, 0.76, mossField[i] * 0.7 + mossMacro[i] * 0.3) * 0.5;
    r = mix(r, 66, moss * 0.55);
    gr = mix(gr, 84, moss * 0.55);
    b = mix(b, 54, moss * 0.55);

    const k = i * 3;
    rgb[k] = r;
    rgb[k + 1] = gr;
    rgb[k + 2] = b;

    height[i] = 0.42 * mottle[i] + 0.3 * fine[i] + 0.2 * speckCoarse[i] + 0.08 * speck[i] - 0.14 * moss;
    ao[i] = clamp01(1 - 0.14 * streak - 0.12 * moss - 0.08 * (1 - fine[i]));
    rough[i] = clamp01(0.86 + 0.06 * (fine[i] - 0.5) + 0.05 * moss + 0.02 * streak);
  }
  return { rgb, height, ao, rough, normalStrength: 3.4 };
}

/** Weathered dark grey-brown footing stone with lichen, damp and moss. */
function limestone() {
  const macro = fbm(SIZE, 4, 4, 4, 2011);
  const mottle = fbm(SIZE, 13, 13, 4, 2113);
  const fine = fbm(SIZE, 40, 40, 3, 2207);
  const grain = valueNoise(SIZE, 110, 110, 2309);
  const damp = streaks(SIZE, 22, 6, 4, 2411);
  const lichen = fbm(SIZE, 9, 9, 3, 2513);
  const mossField = fbm(SIZE, 18, 18, 3, 2617);

  const rgb = new Float32Array(SIZE * SIZE * 3);
  const height = new Float32Array(SIZE * SIZE);
  const ao = new Float32Array(SIZE * SIZE);
  const rough = new Float32Array(SIZE * SIZE);

  for (let i = 0; i < SIZE * SIZE; i += 1) {
    const m = mottle[i] * 0.62 + macro[i] * 0.38;
    // Pale weathered plinth stone, lightened ~40% from the old dark footing
    // to match the light grey base in tr-front / tr-side.
    const base = palette(m, [
      [0.0, [70, 72, 68]],
      [0.32, [114, 114, 106]],
      [0.58, [158, 155, 145]],
      [0.8, [204, 200, 186]],
      [1.0, [246, 242, 226]],
    ]);
    const g = (grain[i] - 0.5) * 30 + (fine[i] - 0.5) * 52;
    let r = base[0] + g;
    let gr = base[1] + g;
    let b = base[2] + g;

    // Pale crusty lichen patches.
    const lichenAmt = smoothstep(0.6, 0.74, lichen[i]) * 0.4;
    r = mix(r, 214, lichenAmt);
    gr = mix(gr, 212, lichenAmt);
    b = mix(b, 198, lichenAmt);

    // Damp grey runoff and damp pockets (soft, never near-black).
    const dampAmt = smoothstep(0.55, 0.7, damp[i]) * 0.4 + smoothstep(0.63, 0.72, mottle[i]) * 0.22;
    const dark = 1 - clamp01(dampAmt) * 0.42;
    r *= dark;
    gr *= dark;
    b *= dark;

    // Moss specks.
    const moss = smoothstep(0.64, 0.76, mossField[i]) * 0.55;
    r = mix(r, 76, moss * 0.5);
    gr = mix(gr, 92, moss * 0.5);
    b = mix(b, 56, moss * 0.5);

    const k = i * 3;
    rgb[k] = r;
    rgb[k + 1] = gr;
    rgb[k + 2] = b;

    const pit = smoothstep(0.74, 0.84, fine[i]);
    height[i] = 0.5 * mottle[i] + 0.3 * fine[i] + 0.15 * grain[i] - 0.35 * pit - 0.25 * lichenAmt;
    ao[i] = clamp01(1 - 0.3 * pit - 0.2 * dampAmt - 0.1 * (1 - mottle[i]));
    rough[i] = clamp01(0.84 + 0.06 * fine[i] + 0.04 * dampAmt - 0.03 * lichenAmt);
  }
  return { rgb, height, ao, rough, normalStrength: 6.0 };
}

/** Natural mottled Hanoi park turf (slot id `glazed_green` is reused as
 *  grass): varied olive-green blades with patches of darker damp soil and moss
 *  near the edges, no neon flat green. */
function grassTurf() {
  const macro = fbm(SIZE, 3, 3, 3, 3011);
  const patch = fbm(SIZE, 5, 5, 4, 3023);
  const clump = fbm(SIZE, 24, 24, 3, 3113);
  const clumpFine = fbm(SIZE, 52, 52, 3, 3151);
  const bladesA = valueNoise(SIZE, 224, 32, 3209);
  const bladesB = valueNoise(SIZE, 128, 48, 3301);
  const bladesC = valueNoise(SIZE, 256, 80, 3407);
  const dry = fbm(SIZE, 20, 20, 3, 3511);
  const mossField = fbm(SIZE, 16, 16, 3, 3533);
  const soilField = fbm(SIZE, 36, 36, 3, 3613);
  const fleckField = valueNoise(SIZE, 64, 64, 3701);

  const rgb = new Float32Array(SIZE * SIZE * 3);
  const height = new Float32Array(SIZE * SIZE);
  const ao = new Float32Array(SIZE * SIZE);
  const rough = new Float32Array(SIZE * SIZE);

  for (let i = 0; i < SIZE * SIZE; i += 1) {
    const blade = bladesA[i] * 0.4 + bladesB[i] * 0.35 + bladesC[i] * 0.25;
    const t = clamp01(0.3 * blade + 0.2 * clump[i] + 0.18 * clumpFine[i] + 0.2 * macro[i] + 0.12 * dry[i]);
    // Varied olive-green palette (muted, never neon).
    const base = palette(t, [
      [0.0, [46, 70, 34]],
      [0.3, [62, 88, 42]],
      [0.55, [78, 104, 50]],
      [0.78, [96, 118, 60]],
      [1.0, [122, 134, 78]],
    ]);
    const bladeGain = 0.86 + 0.26 * blade;
    let r = base[0] * bladeGain;
    let gr = base[1] * bladeGain;
    let b = base[2] * bladeGain;

    const clumpShade = 0.88 + 0.22 * clumpFine[i];
    r *= clumpShade;
    gr *= clumpShade;
    b *= clumpShade;

    // Darker damp soil/moss patches (large-scale mottling near the edges).
    const damp = smoothstep(0.52, 0.74, patch[i] * 0.7 + macro[i] * 0.3);
    r = mix(r, 62, damp * 0.42);
    gr = mix(gr, 66, damp * 0.42);
    b = mix(b, 42, damp * 0.42);

    const mossAmt = smoothstep(0.6, 0.8, mossField[i] * 0.65 + patch[i] * 0.35) * 0.34;
    r = mix(r, 56, mossAmt);
    gr = mix(gr, 78, mossAmt);
    b = mix(b, 44, mossAmt);

    // Dry yellow-green flecks.
    const dryAmt = smoothstep(0.62, 0.82, dry[i] * 0.5 + clumpFine[i] * 0.25 + bladesC[i] * 0.25) * 0.2;
    r = mix(r, 146, dryAmt);
    gr = mix(gr, 142, dryAmt);
    b = mix(b, 84, dryAmt);

    // Random pale flower/seed flecks and tiny dark soil specks.
    const fleck = smoothstep(0.82, 0.9, fleckField[i]) * 0.2;
    r = mix(r, 172, fleck);
    gr = mix(gr, 168, fleck);
    b = mix(b, 118, fleck);
    const soil = smoothstep(0.78, 0.9, soilField[i] * 0.5 + bladesB[i] * 0.5) * 0.24;
    r = mix(r, 72, soil);
    gr = mix(gr, 64, soil);
    b = mix(b, 42, soil);

    const k = i * 3;
    rgb[k] = r;
    rgb[k + 1] = gr;
    rgb[k + 2] = b;

    height[i] = blade * 0.62 + clumpFine[i] * 0.16 + clump[i] * 0.08 + macro[i] * 0.08 - soil * 0.2 - damp * 0.12;
    ao[i] = clamp01(0.8 + 0.2 * blade - damp * 0.12 - soil * 0.15);
    rough[i] = clamp01(0.9 + 0.04 * (blade - 0.5) + 0.03 * soil + 0.02 * damp);
  }
  return { rgb, height, ao, rough, normalStrength: 3.8 };
}

/** Faded russet dusty balustrade panels with lime bloom and damp streaks. */
function brickTread() {
  const macro = fbm(SIZE, 5, 5, 4, 4011);
  const mottle = fbm(SIZE, 13, 13, 4, 4113);
  const fine = fbm(SIZE, 48, 48, 3, 4207);
  const grain = valueNoise(SIZE, 120, 120, 4309);
  const bloom = fbm(SIZE, 7, 7, 4, 4411);
  const damp = streaks(SIZE, 24, 6, 4, 4513);
  const mossField = fbm(SIZE, 18, 18, 3, 4617);

  const rgb = new Float32Array(SIZE * SIZE * 3);
  const height = new Float32Array(SIZE * SIZE);
  const ao = new Float32Array(SIZE * SIZE);
  const rough = new Float32Array(SIZE * SIZE);

  for (let i = 0; i < SIZE * SIZE; i += 1) {
    {
      const m = mottle[i] * 0.62 + macro[i] * 0.38;
      const base = palette(m, [
        [0.0, [78, 44, 34]],
        [0.3, [122, 70, 50]],
        [0.55, [154, 96, 70]],
        [0.78, [178, 128, 96]],
        [1.0, [200, 164, 132]],
      ]);
      const g = (grain[i] - 0.5) * 20 + (fine[i] - 0.5) * 28;
      let r = base[0] + g;
      let gr = base[1] + g;
      let b = base[2] + g;

      // Pale dusty lime bloom over the russet panels.
      const bloomAmt = smoothstep(0.52, 0.7, bloom[i]) * 0.42;
      r = mix(r, 176, bloomAmt);
      gr = mix(gr, 170, bloomAmt);
      b = mix(b, 158, bloomAmt);

      // Dark damp runoff clusters (softer, no big blotches).
      const dampAmt = smoothstep(0.58, 0.72, damp[i]) * 0.42 + smoothstep(0.64, 0.72, mottle[i]) * 0.22;
      const dark = 1 - clamp01(dampAmt) * 0.5;
      r *= dark;
      gr *= dark;
      b *= dark;

      const moss = smoothstep(0.68, 0.79, mossField[i]) * 0.4;
      r = mix(r, 84, moss * 0.5);
      gr = mix(gr, 98, moss * 0.5);
      b = mix(b, 58, moss * 0.5);

      // Desaturate ~50% toward luma: weathered, dusty grey-rose panels that
      // sit quietly against the cool grey plaster (tr-front / tr-side).
      const luma = 0.299 * r + 0.587 * gr + 0.114 * b;
      r = mix(r, luma, 0.5);
      gr = mix(gr, luma, 0.5);
      b = mix(b, luma, 0.5);

      const k = i * 3;
      rgb[k] = r;
      rgb[k + 1] = gr;
      rgb[k + 2] = b;

      height[i] = 0.4 * mottle[i] + 0.25 * fine[i] + 0.12 * grain[i] - 0.18 * bloomAmt - 0.2 * dampAmt;
      ao[i] = clamp01(1 - 0.25 * dampAmt - 0.15 * (1 - mottle[i]));
      rough[i] = clamp01(0.85 + 0.05 * fine[i] + 0.04 * bloomAmt + 0.03 * dampAmt);
    }
  }
  return { rgb, height, ao, rough, normalStrength: 5.6 };
}

/** Deep emerald-jade Hoàn Kiếm water with low-frequency ripples and soft
 *  reflective roughness (ORM G in 0.24-0.30). */
function pondWater() {
  const macro = fbm(SIZE, 3, 3, 4, 5011);
  const swell = fbm(SIZE, 4, 8, 3, 5113);
  // Low-frequency horizontal ripple bands (gentle, not striped).
  const ripple = fbm(SIZE, 4, 12, 2, 5209);
  const fineRipple = valueNoise(SIZE, 16, 48, 5301);

  const rgb = new Float32Array(SIZE * SIZE * 3);
  const height = new Float32Array(SIZE * SIZE);
  const ao = new Float32Array(SIZE * SIZE);
  const rough = new Float32Array(SIZE * SIZE);

  for (let i = 0; i < SIZE * SIZE; i += 1) {
    const t = clamp01(0.5 * macro[i] + 0.3 * swell[i] + 0.2 * ripple[i]);
    // Rich dark emerald-jade lake body (tr-setting), clearly deeper than the
    // olive-green turf so lake and islet read apart.
    const base = palette(t, [
      [0.0, [22, 52, 44]],
      [0.35, [30, 68, 56]],
      [0.62, [38, 84, 68]],
      [0.85, [50, 100, 82]],
      [1.0, [68, 118, 98]],
    ]);
    const shimmer = (ripple[i] - 0.5) * 8;
    const k = i * 3;
    rgb[k] = base[0] + shimmer * 0.5;
    rgb[k + 1] = base[1] + shimmer;
    rgb[k + 2] = base[2] + shimmer * 0.7;

    height[i] = 0.55 * swell[i] + 0.35 * ripple[i] + 0.1 * fineRipple[i];
    ao[i] = 1;
    // Soft reflective water: ORM G in [0.24, 0.30], smoother on ripple crests.
    rough[i] = clamp01(0.27 + 0.03 * (ripple[i] - 0.5) - 0.03 * smoothstep(0.6, 0.8, ripple[i]));
  }
  return { rgb, height, ao, rough, normalStrength: 1.6 };
}

const MATERIALS = [
  {
    id: "lime_plaster",
    build: limePlaster,
    tileSizeM: 2,
    antiTiling: true,
    roughnessRange: [0.84, 0.96],
  },
  {
    id: "terracotta_tile",
    build: terracottaTile,
    tileSizeM: 1,
    antiTiling: false,
    roughnessRange: [0.84, 0.96],
  },
  {
    id: "limestone",
    build: limestone,
    tileSizeM: 1.5,
    antiTiling: true,
    roughnessRange: [0.78, 0.92],
  },
  {
    id: "glazed_green",
    build: grassTurf,
    tileSizeM: 2,
    antiTiling: false,
    roughnessRange: [0.86, 0.96],
  },
  {
    id: "brick_tread",
    build: brickTread,
    tileSizeM: 0.8,
    antiTiling: false,
    roughnessRange: [0.82, 0.94],
  },
  {
    id: "pond_water",
    build: pondWater,
    tileSizeM: 3,
    antiTiling: false,
    roughnessRange: [0.24, 0.30],
  },
];

async function writeWebp(file, data, channels, quality) {
  await sharp(data, { raw: { width: SIZE, height: SIZE, channels } })
    .webp({ quality, effort: 6, smartSubsample: true })
    .toFile(file);
}

/**
 * Recolour the "龜山塔" plaque albedo from the pristine source into weathered
 * antique grey-ochre lime stucco with dark moss settled in the recessed
 * border, matching tr-crown. Deterministic and idempotent (always reads the
 * untouched source copy, never the previous output).
 */
async function recolorPlaque() {
  const source = path.join(
    root,
    "scripts",
    "assets",
    "quy-son-thap-plaque-albedo-source.webp",
  );
  const target = path.join(
    outDir,
    "details",
    "quy-son-thap-plaque-albedo.webp",
  );
  const { data, info } = await sharp(source)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const channels = info.channels;
  const mottle = fbm(256, 5, 5, 4, 7301);
  const mossNoise = fbm(256, 8, 8, 4, 7411);
  const dampNoise = fbm(256, 4, 4, 3, 7517);
  const sample = (field, x, y) => {
    const u = Math.min(255, Math.max(0, Math.floor((x / w) * 256)));
    const v = Math.min(255, Math.max(0, Math.floor((y / h) * 256)));
    return field[v * 256 + u];
  };
  const out = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * channels;
      const r0 = data[i];
      const g0 = data[i + 1];
      const b0 = data[i + 2];
      const luma = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
      // Antique grey-ochre lime stucco: preserve relief luma, drop yellow cast.
      let r = luma * 1.02 + 5;
      let g = luma * 0.99 + 3;
      let b = luma * 0.9;
      const mottleShade = 0.9 + 0.16 * sample(mottle, x, y);
      r *= mottleShade;
      g *= mottleShade;
      b *= mottleShade;
      // Recessed border band (outer frame + inner groove) takes dark moss/damp.
      const edgeX = Math.min(x, w - 1 - x);
      const edgeY = Math.min(y, h - 1 - y);
      const outer =
        Math.max(
          1 - smoothstep(26, 46, edgeX),
          1 - smoothstep(20, 36, edgeY),
        );
      const groove =
        Math.max(
          smoothstep(50, 60, edgeX) * (1 - smoothstep(66, 78, edgeX)),
          smoothstep(38, 46, edgeY) * (1 - smoothstep(52, 62, edgeY)),
        );
      const border = clamp01(Math.max(outer, groove * 0.7));
      const moss = border * smoothstep(0.42, 0.7, sample(mossNoise, x, y)) * 0.62;
      const damp = border * smoothstep(0.4, 0.68, sample(dampNoise, x, y)) * 0.3;
      r = mix(r, 68, moss * 0.6 + damp * 0.35);
      g = mix(g, 80, moss * 0.6 + damp * 0.35);
      b = mix(b, 58, moss * 0.6 + damp * 0.35);
      const k = (y * w + x) * 3;
      out[k] = byte(r);
      out[k + 1] = byte(g);
      out[k + 2] = byte(b);
    }
  }
  await sharp(out, { raw: { width: w, height: h, channels: 3 } })
    .webp({ quality: 86, effort: 6, smartSubsample: true })
    .toFile(target);
  process.stdout.write("recoloured quy-son-thap-plaque-albedo\n");
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const manifestMaterials = [];
  for (const material of MATERIALS) {
    const maps = material.build();
    const prefix = path.join(outDir, material.id);
    await writeWebp(`${prefix}_albedo.webp`, albedoBuffer(maps.rgb), 3, 84);
    await writeWebp(`${prefix}_normal.webp`, normalBuffer(maps.height, maps.normalStrength), 3, 86);
    await writeWebp(`${prefix}_orm.webp`, ormBuffer(maps.ao, maps.rough), 3, 82);
    manifestMaterials.push({
      id: material.id,
      tileSizeM: material.tileSizeM,
      resolution: SIZE,
      tileable: true,
      antiTiling: material.antiTiling,
      roughnessRange: material.roughnessRange,
      metalness: 0,
      maps: {
        albedo: `${material.id}_albedo.webp`,
        normal: `${material.id}_normal.webp`,
        orm: `${material.id}_orm.webp`,
      },
    });
    process.stdout.write(`baked ${material.id}\n`);
  }
  await recolorPlaque();
  const manifest = {
    monument: "thap-rua",
    generatedAt: "2026-12-19T00:00:00.000Z",
    generator: "scripts/bake-thap-rua-materials.mjs",
    materials: manifestMaterials,
  };
  await writeFile(
    path.join(outDir, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
}

main().catch((error) => {
  process.stderr.write(`${error?.stack ?? error}\n`);
  process.exit(1);
});
