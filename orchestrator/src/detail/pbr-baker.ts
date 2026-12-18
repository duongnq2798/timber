/**
 * Deterministic Stage 6.5 PBR texture baker.
 *
 * Reuses the `sharp` install from `texture-pipeline/package.json` (same pattern as
 * `scripts/build-kvc-detail-textures.mjs`) so the orchestrator adds no image dependency.
 * Produces compact WebP albedo, two-scale relief normal (1.5 px crisp detail plus
 * 6 px macro convexity) and material-calibrated roughness maps, optionally an ORM map
 * (R = analytical multi-radius contact AO, G = roughness, B = metalness), a
 * dark-backdrop crop and a pierced alpha cutout guarded by a solid top rail.
 */
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ComponentDetailSpec } from "./types.js";

export interface SharpRawInfo {
  width: number;
  height: number;
  channels: number;
}

export interface SharpPipeline {
  metadata(): Promise<{ width?: number; height?: number; channels?: number }>;
  extract(region: { left: number; top: number; width: number; height: number }): SharpPipeline;
  resize(width: number, height: number, options?: Record<string, unknown>): SharpPipeline;
  removeAlpha(): SharpPipeline;
  raw(options?: { depth?: string }): SharpPipeline;
  greyscale(): SharpPipeline;
  blur(sigma: number): SharpPipeline;
  toColourspace(space: string): SharpPipeline;
  toBuffer(options: { resolveWithObject: true }): Promise<{ data: Buffer; info: SharpRawInfo }>;
  toBuffer(): Promise<Buffer>;
  png(options?: Record<string, unknown>): SharpPipeline;
  webp(options?: Record<string, unknown>): SharpPipeline;
  toFile(file: string): Promise<{ size: number }>;
}

export type SharpFactory = (
  input: unknown,
  options?: Record<string, unknown>,
) => SharpPipeline;

// Resolve sharp from the texture-pipeline workspace (its only owner).
const sharpRequire = createRequire(
  path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../texture-pipeline/package.json",
  ),
);

let cachedSharp: SharpFactory | undefined;

/**
 * Load `sharp` from the texture-pipeline workspace.
 *
 * @returns The sharp factory.
 */
export function loadSharp(): SharpFactory {
  if (cachedSharp === undefined) {
    cachedSharp = sharpRequire("sharp") as SharpFactory;
  }
  return cachedSharp;
}

export type ReliefMaterialKind = "plaster" | "lacquer_gold" | "wood";

export interface BakeReliefPbrOptions {
  /** Output width in px (default 1024). */
  width?: number;
  /** Output height in px (default derived from the source aspect ratio). */
  height?: number;
  /** Trim dark backdrop bands above/below the carved band before resizing. */
  cropDarkBackdrop?: boolean;
  /**
   * When set, the albedo gets an alpha channel: pixels whose luma falls below
   * the threshold (smoothstepped from 60% to 100% of it) become transparent
   * holes, except the solid top rail kept opaque.
   */
  alphaLumaThreshold?: number;
  /** Fraction of the top rows forced to alpha 255 (default 0.22). */
  opaqueTopFraction?: number;
  /** Roughness calibration profile (default "plaster"). */
  materialKind?: ReliefMaterialKind;
  /** WebP quality for albedo and normal maps (default 82). */
  quality?: number;
  /**
   * Also write `${baseName}-orm.webp` at half resolution: R = contact AO from the
   * height field, G = roughness, B = metalness (GOLD_METALNESS on the gilt of a
   * `lacquer_gold` relief, 0 elsewhere). Near-lossless, so channels never bleed.
   */
  emitOrm?: boolean;
}

export interface BakedTextureFile {
  path: string;
  bytes: number;
  width: number;
  height: number;
  kind: "albedo" | "normal" | "roughness" | "orm";
}

export interface BakeReliefPbrResult {
  baseName: string;
  width: number;
  height: number;
  files: BakedTextureFile[];
  totalBytes: number;
}

const DEFAULT_WIDTH = 1024;
const DEFAULT_OPAQUE_TOP_FRACTION = 0.22;
const DARK_ROW_LIT_THRESHOLD = 48;
const DARK_ROW_MIN_LIT_FRACTION = 0.02;
/** Two-scale relief normals: crisp detail and macro convexity blur radii (px). */
export const NORMAL_FINE_SIGMA = 1.5;
export const NORMAL_MACRO_SIGMA = 6.0;
const NORMAL_MACRO_WEIGHT = 1.5;
const NORMAL_STRENGTH = 4.0;
/** Contact AO radii (Gaussian sigma, px) and weights; AO never drops below the floor. */
export const AO_RADII: readonly { sigma: number; weight: number }[] = [
  { sigma: 2, weight: 0.5 },
  { sigma: 6, weight: 0.3 },
  { sigma: 16, weight: 0.2 },
];
const AO_STRENGTH = 2.5;
export const AO_FLOOR = 0.35;
/** Metalness of gilded glyphs and gold filigree; lacquer, plaster and wood stay 0. */
export const GOLD_METALNESS = 0.85;
const ORM_NEAR_LOSSLESS = 20;

interface RoughnessProfile {
  base: number;
  reliefDelta: number;
}

const ROUGHNESS_PROFILES: Record<ReliefMaterialKind, RoughnessProfile> = {
  plaster: { base: 0.95, reliefDelta: 0.13 },
  lacquer_gold: { base: 0.48, reliefDelta: 0.16 },
  wood: { base: 0.78, reliefDelta: 0.12 },
};

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  if (edge1 === edge0) return value >= edge1 ? 1 : 0;
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Find the lit carved band rows by scanning out from the vertical middle. */
function detectLitBand(
  data: Buffer,
  width: number,
  height: number,
): { top: number; bottom: number } | undefined {
  const rowLit = (y: number): number => {
    let lit = 0;
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 3;
      if (Math.max(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0) > DARK_ROW_LIT_THRESHOLD) {
        lit += 1;
      }
    }
    return lit / width;
  };
  const middle = Math.round(height / 2);
  if (rowLit(middle) < 0.5) return undefined;
  let top = middle;
  while (top > 0 && rowLit(top - 1) > DARK_ROW_MIN_LIT_FRACTION) top -= 1;
  let bottom = middle;
  while (bottom < height - 1 && rowLit(bottom + 1) > DARK_ROW_MIN_LIT_FRACTION) bottom += 1;
  if (bottom - top + 1 < height * 0.1) return undefined;
  return { top, bottom };
}

async function loadNormalizedRgb(
  input: Buffer | string,
  options: BakeReliefPbrOptions,
): Promise<{ data: Buffer; width: number; height: number }> {
  const sharp = loadSharp();
  const meta = await sharp(input).metadata();
  const srcWidth = meta.width ?? DEFAULT_WIDTH;
  const srcHeight = meta.height ?? DEFAULT_WIDTH;
  const width = options.width ?? DEFAULT_WIDTH;
  const height = options.height ?? Math.max(1, Math.round((width * srcHeight) / srcWidth));

  let pipeline = sharp(input);
  if (options.cropDarkBackdrop === true) {
    const full = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const band = detectLitBand(full.data, full.info.width, full.info.height);
    if (band !== undefined) {
      pipeline = pipeline.extract({
        left: 0,
        top: band.top,
        width: full.info.width,
        height: band.bottom - band.top + 1,
      });
    }
  }
  const { data } = await pipeline
    .resize(width, height, { fit: "fill", kernel: "lanczos3" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width, height };
}

/** Height field 0..1 from an RGB buffer's luma, Gaussian-blurred by `sigma` px. */
async function heightField(
  rgb: Buffer,
  width: number,
  height: number,
  sigma: number,
): Promise<Float32Array> {
  const sharp = loadSharp();
  const grey = await sharp(rgb, { raw: { width, height, channels: 3 } })
    .greyscale()
    .blur(sigma)
    .raw()
    .toBuffer();
  const field = new Float32Array(width * height);
  const stride = grey.length / field.length;
  for (let i = 0; i < field.length; i += 1) {
    field[i] = (grey[Math.floor(i * stride)] ?? 0) / 255;
  }
  return field;
}

/** Gaussian blur of a 0..1 field at 16-bit precision. */
async function blurField(
  field: Float32Array,
  width: number,
  height: number,
  sigma: number,
): Promise<Float32Array> {
  const sharp = loadSharp();
  const grey = Uint16Array.from(field, (value) => Math.round(clamp(value, 0, 1) * 65535));
  const blurred = await sharp(grey, { raw: { width, height, channels: 1 } })
    .toColourspace("grey16")
    .blur(sigma)
    .raw({ depth: "ushort" })
    .toBuffer();
  const values = new Uint16Array(blurred.buffer, blurred.byteOffset, blurred.length / 2);
  return Float32Array.from(values, (value) => value / 65535);
}

/** Sobel slope (dx, dy) of a field at one pixel, edges clamped. */
function sobelAt(
  field: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
): [number, number] {
  const at = (px: number, py: number): number =>
    field[clamp(py, 0, height - 1) * width + clamp(px, 0, width - 1)] ?? 0;
  const dx =
    at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) -
    (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
  const dy =
    at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) -
    (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
  return [dx, dy];
}

/**
 * OpenGL (+Y up) tangent-space normal map from two height scales: the fine
 * field carries the crisp carving edges, the macro field the broad convexity
 * of each raised motif.
 *
 * @param fine - Height field blurred by {@link NORMAL_FINE_SIGMA}.
 * @param macro - Height field blurred by {@link NORMAL_MACRO_SIGMA}.
 * @param width - Field width in px.
 * @param height - Field height in px.
 * @param strength - Slope gain.
 * @returns Packed RGB normal map.
 */
export function twoScaleNormal(
  fine: Float32Array,
  macro: Float32Array,
  width: number,
  height: number,
  strength: number = NORMAL_STRENGTH,
): Buffer {
  const out = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [fx, fy] = sobelAt(fine, width, height, x, y);
      const [mx, my] = sobelAt(macro, width, height, x, y);
      const nx = -(fx + NORMAL_MACRO_WEIGHT * mx) * strength;
      const ny = (fy + NORMAL_MACRO_WEIGHT * my) * strength;
      const len = Math.hypot(nx, ny, 1);
      const i = (y * width + x) * 3;
      out[i] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
    }
  }
  return out;
}

/**
 * Analytical multi-radius contact AO from a height field: at each radius a
 * pixel lower than its blurred neighbourhood sits in a crevice, and the
 * weighted depth below the neighbourhood darkens it, floored at {@link AO_FLOOR}.
 *
 * @param field - Height field 0..1.
 * @param width - Field width in px.
 * @param height - Field height in px.
 * @returns AO per pixel, 1 = unoccluded.
 */
export async function contactAo(
  field: Float32Array,
  width: number,
  height: number,
): Promise<Float32Array> {
  const ao = new Float32Array(field.length).fill(1);
  for (const { sigma, weight } of AO_RADII) {
    const around = await blurField(field, width, height, sigma);
    for (let i = 0; i < ao.length; i += 1) {
      ao[i] = (ao[i] ?? 1) - AO_STRENGTH * weight * Math.max(0, (around[i] ?? 0) - (field[i] ?? 0));
    }
  }
  return ao.map((value) => clamp(value, AO_FLOOR, 1));
}

function buildAlbedo(
  data: Buffer,
  width: number,
  height: number,
  options: BakeReliefPbrOptions,
): { buffer: Buffer; channels: 3 | 4 } {
  if (options.alphaLumaThreshold === undefined) {
    return { buffer: data, channels: 3 };
  }
  const threshold = options.alphaLumaThreshold;
  const opaqueTopFraction = options.opaqueTopFraction ?? DEFAULT_OPAQUE_TOP_FRACTION;
  const solidRows = Math.round(height * opaqueTopFraction);
  const albedo = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const r = data[i * 3] ?? 0;
    const g = data[i * 3 + 1] ?? 0;
    const b = data[i * 3 + 2] ?? 0;
    albedo[i * 4] = r;
    albedo[i * 4 + 1] = g;
    albedo[i * 4 + 2] = b;
    const row = Math.floor(i / width);
    albedo[i * 4 + 3] =
      row < solidRows
        ? 255
        : Math.round(smoothstep(threshold * 0.6, threshold, luma(r, g, b)) * 255);
  }
  return { buffer: albedo, channels: 4 };
}

/** Gilt weight 0..1 of each pixel: gold-hued (G/R high) and bright. */
function giltMask(data: Buffer, pixels: number): Float32Array {
  const gilt = new Float32Array(pixels);
  for (let i = 0; i < pixels; i += 1) {
    const r = data[i * 3] ?? 0;
    const g = data[i * 3 + 1] ?? 0;
    const b = data[i * 3 + 2] ?? 0;
    gilt[i] = smoothstep(0.45, 0.7, g / Math.max(r, 1)) * smoothstep(60, 110, luma(r, g, b));
  }
  return gilt;
}

/** Pack AO, roughness (8-bit grey) and metalness into one RGB buffer. */
function packOrm(ao: Float32Array, roughness: Buffer, metalness: Float32Array): Buffer {
  const out = Buffer.alloc(ao.length * 3);
  for (let i = 0; i < ao.length; i += 1) {
    out[i * 3] = Math.round(clamp(ao[i] ?? 1, 0, 1) * 255);
    out[i * 3 + 1] = roughness[i] ?? 0;
    out[i * 3 + 2] = Math.round(clamp(metalness[i] ?? 0, 0, 1) * 255);
  }
  return out;
}

function buildRoughness(
  field: Float32Array,
  materialKind: ReliefMaterialKind,
): Buffer {
  const profile = ROUGHNESS_PROFILES[materialKind];
  const grey = Buffer.alloc(field.length);
  for (let i = 0; i < field.length; i += 1) {
    const h = field[i] ?? 0;
    const value = profile.base - profile.reliefDelta * smoothstep(0.35, 0.8, h);
    grey[i] = Math.round(clamp(value, 0, 1) * 255);
  }
  return grey;
}

async function writeWebp(
  file: string,
  buffer: Buffer,
  raw: { width: number; height: number; channels: number },
  quality: number,
  kind: BakedTextureFile["kind"],
): Promise<BakedTextureFile> {
  const sharp = loadSharp();
  // Sharp RGB to YUV keeps normal vectors closer than plain 4:2:0 subsampling.
  const smartSubsample = kind === "normal";
  const written = await sharp(buffer, { raw })
    .webp({ quality, effort: 6, alphaQuality: 90, smartSubsample })
    .toFile(file);
  return { path: file, bytes: written.size, width: raw.width, height: raw.height, kind };
}

/** Half-resolution near-lossless ORM WebP (no chroma bleed between channels). */
async function writeOrmWebp(
  file: string,
  orm: Buffer,
  width: number,
  height: number,
): Promise<BakedTextureFile> {
  const sharp = loadSharp();
  const half = { width: Math.max(1, Math.round(width / 2)), height: Math.max(1, Math.round(height / 2)) };
  const written = await sharp(orm, { raw: { width, height, channels: 3 } })
    .resize(half.width, half.height, { kernel: "lanczos3" })
    .webp({ nearLossless: true, quality: ORM_NEAR_LOSSLESS, effort: 6 })
    .toFile(file);
  return { path: file, bytes: written.size, ...half, kind: "orm" };
}

/**
 * Bake albedo, two-scale normal and material-calibrated roughness WebP maps (plus a
 * packed ORM map when `emitOrm` is set) from one relief image (generated by Nano
 * Banana 3 or any other source).
 *
 * @param input - Source image buffer or file path.
 * @param outDir - Directory to write `${baseName}-{albedo,normal,roughness[,orm]}.webp` into.
 * @param baseName - Output filename prefix.
 * @param options - Size, crop, pierced-alpha, material and quality controls.
 * @returns The written files with byte sizes and the output dimensions.
 */
export async function bakeReliefPbr(
  input: Buffer | string,
  outDir: string,
  baseName: string,
  options: BakeReliefPbrOptions = {},
): Promise<BakeReliefPbrResult> {
  const { data, width, height } = await loadNormalizedRgb(input, options);
  const field = await heightField(data, width, height, NORMAL_FINE_SIGMA);
  const macro = await heightField(data, width, height, NORMAL_MACRO_SIGMA);
  const normal = twoScaleNormal(field, macro, width, height);
  const materialKind = options.materialKind ?? "plaster";
  const roughness = buildRoughness(field, materialKind);
  const albedo = buildAlbedo(data, width, height, options);
  const quality = options.quality ?? 82;

  await mkdir(outDir, { recursive: true });
  const albedoRaw = { width, height, channels: albedo.channels };
  const rgbRaw = { width, height, channels: 3 };
  const files: BakedTextureFile[] = [
    await writeWebp(
      path.join(outDir, `${baseName}-albedo.webp`),
      albedo.buffer,
      albedoRaw,
      quality + 3,
      "albedo",
    ),
    await writeWebp(
      path.join(outDir, `${baseName}-normal.webp`),
      normal,
      rgbRaw,
      Math.max(40, quality - 10),
      "normal",
    ),
    await writeWebp(
      path.join(outDir, `${baseName}-roughness.webp`),
      roughness,
      { width, height, channels: 1 },
      quality - 2,
      "roughness",
    ),
  ];
  if (options.emitOrm === true) {
    const metalness =
      materialKind === "lacquer_gold"
        ? giltMask(data, width * height).map((gilt) => GOLD_METALNESS * gilt)
        : new Float32Array(width * height);
    const ao = await contactAo(field, width, height);
    files.push(
      await writeOrmWebp(
        path.join(outDir, `${baseName}-orm.webp`),
        packOrm(ao, roughness, metalness),
        width,
        height,
      ),
    );
  }
  return {
    baseName,
    width,
    height,
    files,
    totalBytes: files.reduce((sum, file) => sum + file.bytes, 0),
  };
}

/**
 * Build the strict orthographic relief prompt for Nano Banana 3 from one detail spec.
 *
 * The prompt demands a flat, 100% frontal, perspective-free carving with even
 * diffuse lighting and NO text, calligraphy, people or watermark — plaques with
 * Hán-Nôm glyphs are never generated by AI.
 *
 * @param spec - Component detail spec from the Stage 6.5 plan.
 * @param monumentName - Human-readable monument name (e.g. "Khuê Văn Các").
 * @returns The prompt string sent to the model.
 */
export function buildOrthographicReliefPrompt(
  spec: ComponentDetailSpec,
  monumentName: string,
): string {
  return [
    `Heritage restoration texture for ${monumentName} (${spec.partId}): ${spec.titleEn} / ${spec.titleVi}.`,
    `Missing craft detail to recreate: ${spec.missingFromRef}`,
    `Placement: ${spec.targetFaceNotes}`,
    "",
    "Render the carved relief as a flat 100% orthographic frontal elevation: straight-on, parallel projection, zero perspective, zero foreshortening, zero camera angle.",
    "Fill the entire frame edge to edge with the carved panel; the relief is a repeating modular tile and must be seamless along its repeating axis.",
    "Use the attached real monument reference photograph ONLY to copy the authentic carving motif, proportions, patina and material colours; do not copy its perspective, background, sky or surroundings.",
    "Lighting: even, flat, diffuse museum lighting. No directional shadows, no cast shadows, no specular glare, no vignette.",
    "STRICT BANS: no text, no letters, no calligraphy, no Hán-Nôm or Chinese characters, no inscriptions, no numbers, no watermark, no signature, no people, no animals, no frame border, no background scenery.",
    "Output: one clean square-on relief texture ready for Sobel normal and roughness baking.",
  ].join("\n");
}
