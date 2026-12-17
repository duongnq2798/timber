import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { labToSrgb8, srgb8ToLab, type Lab } from "./color";
import {
  calibratedMaterialDir,
  isMainModule,
  materialsYamlPath,
  parseMonumentArg,
  rawMaterialDir,
} from "./paths";
import { loadMaterialsManifest, type MaterialSpec } from "./schema";

/** Dielectric albedo clamp range in sRGB (delight floor and highlight ceiling). */
export const ALBEDO_MIN_SRGB = 45;
export const ALBEDO_MAX_SRGB = 240;
export const ALLOWED_RESOLUTIONS = [512, 1024] as const;

/** Decoded 8-bit sRGB image, 3 channels interleaved. */
export type DecodedRgb = {
  width: number;
  height: number;
  data: Uint8Array;
};

export type NormalConvention = "opengl" | "directx";

/** Decode any sharp-readable image to 8-bit sRGB RGB pixels. */
export async function decodeRgb(input: Buffer): Promise<DecodedRgb> {
  const { data, info } = await sharp(input)
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 3) {
    throw new Error(`Expected 3 channels after decode, got ${info.channels}`);
  }
  return { width: info.width, height: info.height, data: new Uint8Array(data) };
}

/** Encode decoded RGB pixels to a PNG buffer. */
export async function encodePng(image: DecodedRgb): Promise<Buffer> {
  return sharp(Buffer.from(image.data), {
    raw: { width: image.width, height: image.height, channels: 3 },
  })
    .png()
    .toBuffer();
}

export function isPowerOfTwo(value: number): boolean {
  return Number.isInteger(value) && value > 0 && (value & (value - 1)) === 0;
}

/** Closest allowed texture size (512 or 1024) for a source image edge. */
export function nearestAllowedResolution(
  edge: number,
  allowed: readonly number[] = ALLOWED_RESOLUTIONS,
): number {
  let best = allowed[0] ?? 512;
  for (const size of allowed) {
    if (Math.abs(size - edge) < Math.abs(best - edge)) best = size;
  }
  return best;
}

/** Resize an image to a square power-of-two texture. */
export async function resizeToPot(
  input: Buffer,
  size: 512 | 1024,
): Promise<Buffer> {
  return sharp(input)
    .removeAlpha()
    .resize(size, size, { fit: "fill" })
    .png()
    .toBuffer();
}

/** Clamp every sRGB channel into [min, max] to remove dead shadows and glare. */
export function clampAlbedoPixels(
  image: DecodedRgb,
  min: number = ALBEDO_MIN_SRGB,
  max: number = ALBEDO_MAX_SRGB,
): DecodedRgb {
  if (min > max) {
    throw new Error(`Invalid albedo clamp range: min ${min} > max ${max}`);
  }
  const data = new Uint8Array(image.data.length);
  for (let index = 0; index < image.data.length; index += 1) {
    const value = image.data[index] ?? 0;
    data[index] = Math.min(max, Math.max(min, value));
  }
  return { width: image.width, height: image.height, data };
}

/** Mean CIE Lab of every pixel in an image. */
export function meanLab(image: DecodedRgb): Lab {
  const pixels = image.width * image.height;
  if (pixels === 0) {
    throw new Error("Cannot compute mean Lab of an empty image");
  }
  let sumL = 0;
  let sumA = 0;
  let sumB = 0;
  for (let index = 0; index < image.data.length; index += 3) {
    const lab = srgb8ToLab([
      image.data[index] ?? 0,
      image.data[index + 1] ?? 0,
      image.data[index + 2] ?? 0,
    ]);
    sumL += lab[0];
    sumA += lab[1];
    sumB += lab[2];
  }
  return [sumL / pixels, sumA / pixels, sumB / pixels];
}

/** Shift every pixel in Lab so the image mean lands on the target Lab. */
export function calibrateLabPixels(
  image: DecodedRgb,
  target: Lab,
  clampRange: [number, number] = [ALBEDO_MIN_SRGB, ALBEDO_MAX_SRGB],
): DecodedRgb {
  const mean = meanLab(image);
  const shift: Lab = [
    target[0] - mean[0],
    target[1] - mean[1],
    target[2] - mean[2],
  ];
  const data = new Uint8Array(image.data.length);
  const [low, high] = clampRange;
  for (let index = 0; index < image.data.length; index += 3) {
    const lab = srgb8ToLab([
      image.data[index] ?? 0,
      image.data[index + 1] ?? 0,
      image.data[index + 2] ?? 0,
    ]);
    const shifted = labToSrgb8([
      Math.min(100, Math.max(0, lab[0] + shift[0])),
      lab[1] + shift[1],
      lab[2] + shift[2],
    ]);
    data[index] = Math.min(high, Math.max(low, shifted[0]));
    data[index + 1] = Math.min(high, Math.max(low, shifted[1]));
    data[index + 2] = Math.min(high, Math.max(low, shifted[2]));
  }
  return { width: image.width, height: image.height, data };
}

/** Flip the green channel of a tangent-space normal map (DirectX -> OpenGL). */
export function flipNormalGreen(image: DecodedRgb): DecodedRgb {
  const data = new Uint8Array(image.data);
  for (let index = 1; index < data.length; index += 3) {
    data[index] = 255 - (data[index] ?? 0);
  }
  return { width: image.width, height: image.height, data };
}

/** Normalize a normal map to the OpenGL +Y convention Three.js expects. */
export async function ensureOpenGlNormal(
  input: Buffer,
  convention: NormalConvention,
  size: 512 | 1024,
): Promise<{ buffer: Buffer; image: DecodedRgb; flipped: boolean }> {
  const resized = await decodeRgb(await resizeToPot(input, size));
  const flipped = convention === "directx";
  const image = flipped ? flipNormalGreen(resized) : resized;
  return { buffer: await encodePng(image), image, flipped };
}

export type CalibrateAlbedoOptions = {
  resolution: 512 | 1024;
  targetLab?: Lab;
  min?: number;
  max?: number;
};

/** Resize, delight-clamp and optionally Lab-calibrate an albedo map. */
export async function calibrateAlbedo(
  input: Buffer,
  options: CalibrateAlbedoOptions,
): Promise<{ buffer: Buffer; image: DecodedRgb }> {
  const resized = await decodeRgb(await resizeToPot(input, options.resolution));
  const clamped = clampAlbedoPixels(resized, options.min, options.max);
  const image =
    options.targetLab === undefined
      ? clamped
      : calibrateLabPixels(clamped, options.targetLab, [
          options.min ?? ALBEDO_MIN_SRGB,
          options.max ?? ALBEDO_MAX_SRGB,
        ]);
  return { buffer: await encodePng(image), image };
}

const RAW_CANDIDATES = ["png", "jpg", "jpeg", "webp"] as const;

function findRawMap(dir: string, map: string): string | null {
  for (const extension of RAW_CANDIDATES) {
    const candidate = path.join(dir, `${map}.${extension}`);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/** Calibrate every raw map of one material into work/<monument>/calibrated/<id>. */
export async function calibrateMaterial(
  monument: string,
  spec: MaterialSpec,
): Promise<string[]> {
  const rawDir = rawMaterialDir(monument, spec.id);
  const outDir = calibratedMaterialDir(monument, spec.id);
  const albedoPath = findRawMap(rawDir, "albedo");
  const normalPath = findRawMap(rawDir, "normal");
  const aoPath = findRawMap(rawDir, "ao");
  const roughnessPath = findRawMap(rawDir, "roughness");
  const missing = [
    ["albedo", albedoPath],
    ["normal", normalPath],
    ["ao", aoPath],
    ["roughness", roughnessPath],
  ].filter(([, value]) => value === null);
  if (missing.length > 0) {
    throw new Error(
      `Missing raw maps for ${spec.id} in ${rawDir}: ` +
        missing.map(([name]) => `${name}.{png,jpg,webp}`).join(", "),
    );
  }
  mkdirSync(outDir, { recursive: true });
  const written: string[] = [];
  const albedo = await calibrateAlbedo(readFileSync(albedoPath as string), {
    resolution: spec.resolution,
    targetLab: spec.targetLab,
  });
  writeFileSync(path.join(outDir, "albedo.png"), albedo.buffer);
  written.push("albedo.png");
  const normal = await ensureOpenGlNormal(
    readFileSync(normalPath as string),
    "opengl",
    spec.resolution,
  );
  writeFileSync(path.join(outDir, "normal.png"), normal.buffer);
  written.push("normal.png");
  for (const [name, filePath] of [
    ["ao", aoPath],
    ["roughness", roughnessPath],
  ] as const) {
    const resized = await resizeToPot(readFileSync(filePath as string), spec.resolution);
    writeFileSync(path.join(outDir, `${name}.png`), resized);
    written.push(`${name}.png`);
  }
  return written;
}

async function main(): Promise<void> {
  const monument = parseMonumentArg();
  const manifest = loadMaterialsManifest(materialsYamlPath(monument));
  for (const spec of manifest.materials) {
    try {
      const files = await calibrateMaterial(monument, spec);
      console.log(`calibrated ${spec.id}: ${files.join(", ")}`);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(`skipped ${spec.id}: ${reason}`);
    }
  }
}

if (isMainModule(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
