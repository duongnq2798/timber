/**
 * Deterministic Stage 6.5 PBR texture baker.
 *
 * Reuses the `sharp` install from `texture-pipeline/package.json` (same pattern as
 * `scripts/build-kvc-detail-textures.mjs`) so the orchestrator adds no image dependency.
 * Produces compact WebP albedo, Sobel normal and material-calibrated roughness maps,
 * optionally with a dark-backdrop crop and a pierced alpha cutout guarded by a solid
 * top rail.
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
  raw(): SharpPipeline;
  greyscale(): SharpPipeline;
  blur(sigma: number): SharpPipeline;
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
}

export interface BakedTextureFile {
  path: string;
  bytes: number;
  width: number;
  height: number;
  kind: "albedo" | "normal" | "roughness";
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
const BLUR_SIGMA = 1.2;
const NORMAL_STRENGTH = 4.0;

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

/** Height field 0..1 from an RGB buffer's luma, lightly blurred. */
async function heightField(
  rgb: Buffer,
  width: number,
  height: number,
): Promise<Float32Array> {
  const sharp = loadSharp();
  const grey = await sharp(rgb, { raw: { width, height, channels: 3 } })
    .greyscale()
    .blur(BLUR_SIGMA)
    .raw()
    .toBuffer();
  const field = new Float32Array(width * height);
  const stride = grey.length / field.length;
  for (let i = 0; i < field.length; i += 1) {
    field[i] = (grey[Math.floor(i * stride)] ?? 0) / 255;
  }
  return field;
}

/** OpenGL (+Y up) tangent-space normal map from a height field, Sobel kernel. */
function sobelNormal(field: Float32Array, width: number, height: number): Buffer {
  const out = Buffer.alloc(width * height * 3);
  const at = (x: number, y: number): number =>
    field[clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1)] ?? 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx =
        at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) -
        (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
      const dy =
        at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) -
        (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
      const nx = -dx * NORMAL_STRENGTH;
      const ny = dy * NORMAL_STRENGTH;
      const len = Math.hypot(nx, ny, 1);
      const i = (y * width + x) * 3;
      out[i] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
    }
  }
  return out;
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
  const written = await sharp(buffer, { raw })
    .webp({ quality, effort: 6, alphaQuality: 90 })
    .toFile(file);
  return { path: file, bytes: written.size, width: raw.width, height: raw.height, kind };
}

/**
 * Bake albedo, Sobel normal and material-calibrated roughness WebP maps from one
 * relief image (generated by Nano Banana 3 or any other source).
 *
 * @param input - Source image buffer or file path.
 * @param outDir - Directory to write `${baseName}-{albedo,normal,roughness}.webp` into.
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
  const field = await heightField(data, width, height);
  const normal = sobelNormal(field, width, height);
  const roughness = buildRoughness(field, options.materialKind ?? "plaster");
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
