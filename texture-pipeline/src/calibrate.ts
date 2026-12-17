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
  refCropsDir,
} from "./paths";
import { loadMaterialsManifest, type MaterialSpec } from "./schema";

/** Dielectric albedo clamp range in sRGB (delight floor and highlight ceiling). */
export const ALBEDO_MIN_SRGB = 45;
export const ALBEDO_MAX_SRGB = 240;
export const ALLOWED_RESOLUTIONS = [512, 1024] as const;
/** Tileable maps blend their border only when the raw seam exceeds this score. */
export const EDGE_BLEND_TRIGGER = 0.045;
/** Border strip width used by the wrap edge blend, as a fraction of the size. */
export const EDGE_BLEND_MARGIN_RATIO = 0.015;
/** Smallest border strip (pixels) used by the wrap edge blend. */
export const EDGE_BLEND_MIN_MARGIN = 4;
/** Slope multiplier for normals derived from photo luminance. */
export const PHOTO_NORMAL_STRENGTH = 2.0;
/** Slope multiplier for the procedural pond water wave normals. */
export const WATER_WAVE_STRENGTH = 3.0;
/** Slope multiplier for the procedural ceramic glaze crackle normals. */
export const GLAZE_NORMAL_STRENGTH = 5.0;
/** Roughness micro-variation amplitude around the range midpoint for glaze. */
export const GLAZE_ROUGHNESS_VARIATION = 0.08;

/** Integer-frequency waves (u, v in [0, 1)) keep the water surface seamless. */
export const WATER_WAVES = [
  { amplitude: 0.5, ku: 1, kv: 1, phase: 0 },
  { amplitude: 0.3, ku: 2, kv: -1, phase: 1.1 },
  { amplitude: 0.2, ku: 1, kv: -3, phase: 2.3 },
  { amplitude: 0.15, ku: 3, kv: 2, phase: 0.4 },
] as const;

/** Roughness micro-variation amplitude around the range midpoint for water. */
export const WATER_ROUGHNESS_VARIATION = 0.06;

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

function clampChannel(value: number, low = 0, high = 255): number {
  return Math.min(high, Math.max(low, Math.round(value)));
}

/** Build a 3-channel grey RGB image from one value per pixel. */
export function grayscaleImage(
  width: number,
  height: number,
  values: ArrayLike<number>,
): DecodedRgb {
  const data = new Uint8Array(width * height * 3);
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const value = clampChannel(values[pixel] ?? 0);
    data[pixel * 3] = value;
    data[pixel * 3 + 1] = value;
    data[pixel * 3 + 2] = value;
  }
  return { width, height, data };
}

/** Mean of one channel (0 = R, 1 = G, 2 = B) in 0..255. */
export function meanChannel(image: DecodedRgb, channel: 0 | 1 | 2 = 0): number {
  const pixels = image.width * image.height;
  if (pixels === 0) throw new Error("Cannot compute channel mean of an empty image");
  let sum = 0;
  for (let index = channel; index < image.data.length; index += 3) {
    sum += image.data[index] ?? 0;
  }
  return sum / pixels;
}

export type SplitArmMaps = {
  ao: DecodedRgb;
  roughness: DecodedRgb;
};

/**
 * Split a combined Poly Haven ARM map into its channels:
 * R = Ambient Occlusion, G = Roughness (B = Metalness is unused; every
 * heritage material is a dielectric).
 */
export function splitArmPixels(arm: DecodedRgb): SplitArmMaps {
  const pixels = arm.width * arm.height;
  const ao = new Uint8Array(pixels);
  const roughness = new Uint8Array(pixels);
  for (let pixel = 0; pixel < pixels; pixel += 1) {
    ao[pixel] = arm.data[pixel * 3] ?? 0;
    roughness[pixel] = arm.data[pixel * 3 + 1] ?? 0;
  }
  return {
    ao: grayscaleImage(arm.width, arm.height, ao),
    roughness: grayscaleImage(arm.width, arm.height, roughness),
  };
}

function roughnessMeanInRange(mean: number, range: [number, number]): boolean {
  return mean >= range[0] && mean <= range[1];
}

/**
 * Linearly remap a roughness map (single channel, R = G = B) so its mean
 * lands on the middle of `range` when it falls outside, keeping as much
 * micro-contrast as the [0, 255] bounds allow.
 */
export function remapRoughnessToRange(
  image: DecodedRgb,
  range: [number, number],
): DecodedRgb {
  const pixels = image.width * image.height;
  if (pixels === 0) {
    throw new Error("Cannot remap roughness of an empty image");
  }
  const values = new Float64Array(pixels);
  let sum = 0;
  for (let pixel = 0; pixel < pixels; pixel += 1) {
    const value = image.data[pixel * 3] ?? 0;
    values[pixel] = value;
    sum += value;
  }
  const mean = sum / pixels;
  if (roughnessMeanInRange(mean / 255, range)) {
    return {
      width: image.width,
      height: image.height,
      data: new Uint8Array(image.data),
    };
  }
  const target = ((range[0] + range[1]) / 2) * 255;
  const low = range[0] * 255;
  const high = range[1] * 255;
  const remap = (contrast: number): { values: Float64Array; mean: number } => {
    const mapped = new Float64Array(pixels);
    let mappedSum = 0;
    for (let pixel = 0; pixel < pixels; pixel += 1) {
      const value = clampChannel(target + (values[pixel] - mean) * contrast);
      mapped[pixel] = value;
      mappedSum += value;
    }
    return { values: mapped, mean: mappedSum / pixels };
  };
  // Find the widest contrast scale (<= 1) whose clamped mean stays in range.
  const full = remap(1);
  let best = full;
  if (!roughnessInRange(full.mean, low, high)) {
    let lowK = 0;
    let highK = 1;
    for (let step = 0; step < 24; step += 1) {
      const midK = (lowK + highK) / 2;
      const candidate = remap(midK);
      if (roughnessInRange(candidate.mean, low, high)) {
        best = candidate;
        lowK = midK;
      } else {
        highK = midK;
      }
    }
  }
  return {
    width: image.width,
    height: image.height,
    data: grayscaleImage(image.width, image.height, best.values).data,
  };
}

function roughnessInRange(mean: number, low: number, high: number): boolean {
  return mean >= low && mean <= high;
}

/** Same edge deviation metric as eval.ts Gate 2 (kept local to avoid a cycle). */
export function seamDeviation(image: DecodedRgb): number {
  const { width, height } = image;
  if (width < 2 || height < 2) return 0;
  const diff = (aIndex: number, bIndex: number): number => {
    let sum = 0;
    for (let channel = 0; channel < 3; channel += 1) {
      sum += Math.abs(
        (image.data[aIndex + channel] ?? 0) - (image.data[bIndex + channel] ?? 0),
      );
    }
    return sum / (3 * 255);
  };
  let rowSum = 0;
  let colSum = 0;
  for (let x = 0; x < width; x += 1) {
    rowSum += diff(x * 3, ((height - 1) * width + x) * 3);
  }
  for (let y = 0; y < height; y += 1) {
    colSum += diff(y * width * 3, (y * width + width - 1) * 3);
  }
  return Math.max(rowSum / width, colSum / height);
}

/**
 * Wrap edge blend: ramp the last `margin` columns toward the first column and
 * the last `margin` rows toward the first row, so the opposite edges meet on
 * identical values (seam deviation 0) while only a thin border strip changes.
 */
export function blendEdges(image: DecodedRgb, margin: number): DecodedRgb {
  const { width, height } = image;
  const m = Math.max(1, Math.min(margin, Math.floor(Math.min(width, height) / 2)));
  const source = new Uint8Array(image.data);
  const data = new Uint8Array(image.data);
  for (let y = 0; y < height; y += 1) {
    for (let j = 0; j < m; j += 1) {
      const weight = (j + 1) / m;
      const x = width - m + j;
      for (let channel = 0; channel < 3; channel += 1) {
        const current = source[(y * width + x) * 3 + channel] ?? 0;
        const edge = source[y * width * 3 + channel] ?? 0;
        data[(y * width + x) * 3 + channel] = clampChannel(
          (1 - weight) * current + weight * edge,
        );
      }
    }
  }
  for (let x = 0; x < width; x += 1) {
    for (let j = 0; j < m; j += 1) {
      const weight = (j + 1) / m;
      const y = height - m + j;
      for (let channel = 0; channel < 3; channel += 1) {
        const current = data[(y * width + x) * 3 + channel] ?? 0;
        const edge = data[x * 3 + channel] ?? 0;
        data[(y * width + x) * 3 + channel] = clampChannel(
          (1 - weight) * current + weight * edge,
        );
      }
    }
  }
  return { width, height, data };
}

/** Apply the wrap edge blend only when the image still shows a visible seam. */
export function ensureSeamless(image: DecodedRgb): DecodedRgb {
  if (seamDeviation(image) < EDGE_BLEND_TRIGGER) return image;
  const margin = Math.max(
    EDGE_BLEND_MIN_MARGIN,
    Math.round(image.width * EDGE_BLEND_MARGIN_RATIO),
  );
  return blendEdges(image, margin);
}

/** Per-pixel luminance in [0, 1] (Rec. 709 weights on sRGB values). */
export function luminanceOf(image: DecodedRgb): Float32Array {
  const pixels = image.width * image.height;
  const luma = new Float32Array(pixels);
  for (let pixel = 0; pixel < pixels; pixel += 1) {
    const index = pixel * 3;
    luma[pixel] =
      (0.2126 * (image.data[index] ?? 0) +
        0.7152 * (image.data[index + 1] ?? 0) +
        0.0722 * (image.data[index + 2] ?? 0)) /
      255;
  }
  return luma;
}

/** Separable box blur over a float image with clamped borders. */
export function boxBlur(
  values: Float32Array,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const horizontal = new Float32Array(values.length);
  for (let y = 0; y < height; y += 1) {
    let sum = 0;
    for (let x = -radius; x <= radius; x += 1) {
      sum += values[y * width + Math.min(width - 1, Math.max(0, x))] ?? 0;
    }
    const window = radius * 2 + 1;
    for (let x = 0; x < width; x += 1) {
      horizontal[y * width + x] = sum / window;
      const remove = Math.min(width - 1, Math.max(0, x - radius));
      const add = Math.min(width - 1, Math.max(0, x + radius + 1));
      sum += (values[y * width + add] ?? 0) - (values[y * width + remove] ?? 0);
    }
  }
  const blurred = new Float32Array(values.length);
  for (let x = 0; x < width; x += 1) {
    let sum = 0;
    for (let y = -radius; y <= radius; y += 1) {
      sum += horizontal[Math.min(height - 1, Math.max(0, y)) * width + x] ?? 0;
    }
    const window = radius * 2 + 1;
    for (let y = 0; y < height; y += 1) {
      blurred[y * width + x] = sum / window;
      const remove = Math.min(height - 1, Math.max(0, y - radius));
      const add = Math.min(height - 1, Math.max(0, y + radius + 1));
      sum +=
        (horizontal[add * width + x] ?? 0) - (horizontal[remove * width + x] ?? 0);
    }
  }
  return blurred;
}

/**
 * Tangent-space OpenGL +Y normal map from luminance using a Sobel filter:
 * nx = -dL/dx, ny = +dL/dy (image y grows downward, OpenGL green points up).
 */
export function sobelNormalFromLuminance(
  image: DecodedRgb,
  strength: number = PHOTO_NORMAL_STRENGTH,
): DecodedRgb {
  const { width, height } = image;
  const luma = luminanceOf(image);
  const at = (x: number, y: number): number =>
    luma[
      Math.min(height - 1, Math.max(0, y)) * width +
        Math.min(width - 1, Math.max(0, x))
    ] ?? 0;
  const data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const gx =
        (at(x + 1, y - 1) +
          2 * at(x + 1, y) +
          at(x + 1, y + 1) -
          at(x - 1, y - 1) -
          2 * at(x - 1, y) -
          at(x - 1, y + 1)) /
        8;
      const gy =
        (at(x - 1, y + 1) +
          2 * at(x, y + 1) +
          at(x + 1, y + 1) -
          at(x - 1, y - 1) -
          2 * at(x, y - 1) -
          at(x + 1, y - 1)) /
        8;
      const nx = -gx * strength;
      const ny = gy * strength;
      const nz = 1;
      const length = Math.hypot(nx, ny, nz);
      const index = (y * width + x) * 3;
      data[index] = clampChannel(((nx / length) * 0.5 + 0.5) * 255);
      data[index + 1] = clampChannel(((ny / length) * 0.5 + 0.5) * 255);
      data[index + 2] = clampChannel(((nz / length) * 0.5 + 0.5) * 255);
    }
  }
  return { width, height, data };
}

/** Soft AO from blurred luminance: dark recesses get a gentle occlusion dip. */
export function softAoFromLuminance(image: DecodedRgb): DecodedRgb {
  const { width, height } = image;
  const blurred = boxBlur(luminanceOf(image), width, height, 4);
  const values = new Uint8Array(width * height);
  for (let pixel = 0; pixel < values.length; pixel += 1) {
    values[pixel] = clampChannel(255 * (0.75 + 0.25 * (blurred[pixel] ?? 0)), 180, 255);
  }
  return grayscaleImage(width, height, values);
}

/** Roughness map inside `range` derived from smooth luminance variation. */
export function roughnessFromLuminance(
  image: DecodedRgb,
  range: [number, number],
): DecodedRgb {
  const { width, height } = image;
  const blurred = boxBlur(luminanceOf(image), width, height, 4);
  const [low, high] = range;
  const mid = (low + high) / 2;
  const values = new Uint8Array(width * height);
  for (let pixel = 0; pixel < values.length; pixel += 1) {
    const rough = mid + (0.5 - (blurred[pixel] ?? 0.5)) * 0.16;
    values[pixel] = clampChannel(rough * 255, low * 255, high * 255);
  }
  return grayscaleImage(width, height, values);
}

export type MaterialMaps = {
  albedo: DecodedRgb;
  normal: DecodedRgb;
  ao: DecodedRgb;
  roughness: DecodedRgb;
};

export type PhotoCropOptions = {
  resolution: 512 | 1024;
  roughnessRange: [number, number];
  targetLab?: Lab;
  min?: number;
  max?: number;
};

/**
 * Build the four maps of a `photo-crop` material from a reference crop:
 * delight-clamped and Lab-calibrated albedo, Sobel OpenGL normal, soft AO and
 * roughness inside `roughnessRange`.
 */
export async function buildPhotoCropMaps(
  input: Buffer,
  options: PhotoCropOptions,
): Promise<MaterialMaps> {
  const min = options.min ?? ALBEDO_MIN_SRGB;
  const max = options.max ?? ALBEDO_MAX_SRGB;
  const decoded = await decodeRgb(await resizeToPot(input, options.resolution));
  const clamped = clampAlbedoPixels(decoded, min, max);
  const albedo =
    options.targetLab === undefined
      ? clamped
      : calibrateLabPixels(clamped, options.targetLab, [min, max]);
  const normal = sobelNormalFromLuminance(albedo, PHOTO_NORMAL_STRENGTH);
  const ao = softAoFromLuminance(albedo);
  const roughness = remapRoughnessToRange(
    roughnessFromLuminance(albedo, options.roughnessRange),
    options.roughnessRange,
  );
  return { albedo, normal, ao, roughness };
}

export type ProceduralWaterOptions = {
  resolution: 512 | 1024;
  targetLab: Lab;
  roughnessRange: [number, number];
};

/**
 * Build the maps of the `procedural` pond water material: periodic moss-green
 * albedo around `targetLab` (clamped to the safe albedo band), gentle seamless
 * OpenGL +Y wave normals, flat AO and seamless roughness in `roughnessRange`.
 */
export function buildProceduralWaterMaps(
  options: ProceduralWaterOptions,
): MaterialMaps {
  const size = options.resolution;
  const pixels = size * size;
  const [targetL, targetA, targetB] = options.targetLab;
  const [low, high] = options.roughnessRange;
  const roughMid = (low + high) / 2;
  const albedoData = new Uint8Array(pixels * 3);
  const normalData = new Uint8Array(pixels * 3);
  const roughnessValues = new Uint8Array(pixels);
  const tau = Math.PI * 2;
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const pixel = y * size + x;
      const dL = 1.6 * Math.sin(tau * (2 * u + v)) + 0.7 * Math.sin(tau * (3 * u - 2 * v) + 0.8);
      const dA = 0.7 * Math.sin(tau * (u + 2 * v) + 1.7);
      const dB = 0.7 * Math.sin(tau * (2 * u - v) + 2.1);
      const rgb = labToSrgb8([targetL + dL, targetA + dA, targetB + dB]);
      for (let channel = 0; channel < 3; channel += 1) {
        albedoData[pixel * 3 + channel] = clampChannel(
          rgb[channel] ?? 0,
          ALBEDO_MIN_SRGB,
          ALBEDO_MAX_SRGB,
        );
      }
      let dhdu = 0;
      let dhdv = 0;
      for (const wave of WATER_WAVES) {
        const argument = tau * (wave.ku * u + wave.kv * v) + wave.phase;
        const slope = wave.amplitude * tau * Math.cos(argument);
        dhdu += slope * wave.ku;
        dhdv += slope * wave.kv;
      }
      const nx = -(dhdu / size) * WATER_WAVE_STRENGTH;
      const ny = (dhdv / size) * WATER_WAVE_STRENGTH;
      const nz = 1;
      const length = Math.hypot(nx, ny, nz);
      normalData[pixel * 3] = clampChannel(((nx / length) * 0.5 + 0.5) * 255);
      normalData[pixel * 3 + 1] = clampChannel(((ny / length) * 0.5 + 0.5) * 255);
      normalData[pixel * 3 + 2] = clampChannel(((nz / length) * 0.5 + 0.5) * 255);
      const rough =
        roughMid +
        (WATER_ROUGHNESS_VARIATION / 2) *
          (Math.sin(tau * (2 * u + v)) + Math.sin(tau * (u - 2 * v) + 0.7));
      roughnessValues[pixel] = clampChannel(rough * 255, low * 255, high * 255);
    }
  }
  const aoValues = new Uint8Array(pixels).fill(255);
  return {
    albedo: { width: size, height: size, data: albedoData },
    normal: { width: size, height: size, data: normalData },
    ao: grayscaleImage(size, size, aoValues),
    roughness: remapRoughnessToRange(
      grayscaleImage(size, size, roughnessValues),
      options.roughnessRange,
    ),
  };
}

export type ProceduralGlazeOptions = {
  resolution: 512 | 1024;
  targetLab: Lab;
  roughnessRange: [number, number];
};

/** Thin periodic ridge near integer turns, for a crackle network. */
function glazeCrackleLine(turns: number): number {
  const ridge = Math.abs(Math.sin(Math.PI * turns));
  return (1 - ridge) ** 10;
}

/** Warped periodic crackle network in [0, 1] (0 between veins, 1 on a vein). */
export function glazeCrackle(u: number, v: number): number {
  const tau = Math.PI * 2;
  // Periodic domain warp keeps the network organic instead of a grid.
  const wu =
    u +
    0.07 * Math.sin(tau * (2 * u + v) + 0.4) +
    0.04 * Math.sin(tau * (3 * u - 2 * v) + 1.1);
  const wv =
    v +
    0.07 * Math.sin(tau * (u - 2 * v) + 0.6) +
    0.04 * Math.sin(tau * (2 * u + 3 * v) + 2.0);
  return Math.max(
    glazeCrackleLine(3 * wu + 2 * wv + 0.13),
    glazeCrackleLine(2 * wu - 3 * wv + 0.37),
    0.6 * glazeCrackleLine(5 * wu + wv + 0.71),
  );
}

/** Periodic glaze height in [0, 1]: soft pooling waves plus warped crackle. */
export function glazeHeight(u: number, v: number): number {
  const tau = Math.PI * 2;
  const pooling =
    0.45 * Math.sin(tau * (2 * u + v)) +
    0.3 * Math.sin(tau * (u - 3 * v) + 0.8) +
    0.25 * Math.sin(tau * (4 * u + 2 * v) + 1.9) +
    0.2 * Math.sin(tau * (3 * u - 5 * v) + 2.6);
  const crackle = glazeCrackle(u, v);
  return Math.min(1, Math.max(0, 0.5 + 0.3 * pooling + 0.16 * crackle));
}

/**
 * Build the maps of the `procedural` ceramic glaze material (glazed_green):
 * periodic jade glaze albedo around `targetLab` (clamped to the safe albedo
 * band), gentle seamless OpenGL +Y crackle normals, soft AO and seamless
 * roughness inside `roughnessRange`.
 */
export function buildProceduralGlazeMaps(
  options: ProceduralGlazeOptions,
): MaterialMaps {
  const size = options.resolution;
  const pixels = size * size;
  const [targetL, targetA, targetB] = options.targetLab;
  const [low, high] = options.roughnessRange;
  const roughMid = (low + high) / 2;
  const tau = Math.PI * 2;
  const heights = new Float32Array(pixels);
  const albedoData = new Uint8Array(pixels * 3);
  const normalData = new Uint8Array(pixels * 3);
  const aoValues = new Uint8Array(pixels);
  const roughnessValues = new Uint8Array(pixels);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const v = y / size;
      const height = glazeHeight(u, v);
      heights[y * size + x] = height;
      // Antique craquelure reads slightly darker along its veins.
      const dL = (height - 0.5) * 5.0 - 3.0 * glazeCrackle(u, v);
      const dA = 0.6 * Math.sin(tau * (2 * u - v) + 0.5);
      const dB = 0.6 * Math.sin(tau * (u + 2 * v) + 1.2);
      const rgb = labToSrgb8([targetL + dL, targetA + dA, targetB + dB]);
      for (let channel = 0; channel < 3; channel += 1) {
        albedoData[(y * size + x) * 3 + channel] = clampChannel(
          rgb[channel] ?? 0,
          ALBEDO_MIN_SRGB,
          ALBEDO_MAX_SRGB,
        );
      }
      aoValues[y * size + x] = clampChannel(232 + height * 23, 200, 255);
      const rough =
        roughMid +
        GLAZE_ROUGHNESS_VARIATION *
          (0.6 * Math.sin(tau * (3 * u + v)) + 0.4 * (height - 0.5));
      roughnessValues[y * size + x] = clampChannel(
        rough * 255,
        low * 255,
        high * 255,
      );
    }
  }
  const at = (x: number, y: number): number =>
    heights[((y + size) % size) * size + ((x + size) % size)] ?? 0.5;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const gx = (at(x + 1, y) - at(x - 1, y)) / 2;
      const gy = (at(x, y + 1) - at(x, y - 1)) / 2;
      const nx = -gx * GLAZE_NORMAL_STRENGTH;
      const ny = gy * GLAZE_NORMAL_STRENGTH;
      const nz = 1;
      const length = Math.hypot(nx, ny, nz);
      const index = (y * size + x) * 3;
      normalData[index] = clampChannel(((nx / length) * 0.5 + 0.5) * 255);
      normalData[index + 1] = clampChannel(((ny / length) * 0.5 + 0.5) * 255);
      normalData[index + 2] = clampChannel(((nz / length) * 0.5 + 0.5) * 255);
    }
  }
  return {
    albedo: { width: size, height: size, data: albedoData },
    normal: { width: size, height: size, data: normalData },
    ao: grayscaleImage(size, size, aoValues),
    roughness: remapRoughnessToRange(
      grayscaleImage(size, size, roughnessValues),
      options.roughnessRange,
    ),
  };
}

const RAW_CANDIDATES = ["png", "jpg", "jpeg", "webp"] as const;

function findRawMap(dir: string, map: string): string | null {
  for (const extension of RAW_CANDIDATES) {
    const candidate = path.join(dir, `${map}.${extension}`);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function requireRawMap(dir: string, map: string): string {
  const file = findRawMap(dir, map);
  if (file === null) {
    throw new Error(
      `Missing raw ${map} map for ${path.basename(path.dirname(dir))} in ${dir} ` +
        `(${map}.{png,jpg,jpeg,webp})`,
    );
  }
  return file;
}

async function decodeResized(filePath: string, size: 512 | 1024): Promise<DecodedRgb> {
  return decodeRgb(await resizeToPot(readFileSync(filePath), size));
}

async function loadPolyHavenMaps(
  monument: string,
  spec: MaterialSpec,
): Promise<MaterialMaps> {
  const rawDir = rawMaterialDir(monument, spec.id);
  const albedoPath = requireRawMap(rawDir, "albedo");
  const normalPath = requireRawMap(rawDir, "normal");
  const albedo = await calibrateAlbedo(readFileSync(albedoPath), {
    resolution: spec.resolution,
    targetLab: spec.targetLab,
  });
  const normal = await ensureOpenGlNormal(
    readFileSync(normalPath),
    "opengl",
    spec.resolution,
  );
  const aoPath = findRawMap(rawDir, "ao");
  const roughnessPath = findRawMap(rawDir, "roughness");
  let ao: DecodedRgb;
  let roughness: DecodedRgb;
  if (aoPath !== null && roughnessPath !== null) {
    ao = await decodeResized(aoPath, spec.resolution);
    roughness = await decodeResized(roughnessPath, spec.resolution);
  } else {
    const armPath = findRawMap(rawDir, "arm");
    if (armPath === null) {
      throw new Error(
        `Missing raw maps for ${spec.id} in ${rawDir}: ao/roughness or a combined arm map`,
      );
    }
    const split = splitArmPixels(await decodeResized(armPath, spec.resolution));
    ao = split.ao;
    roughness = split.roughness;
  }
  return {
    albedo: albedo.image,
    normal: normal.image,
    ao,
    roughness: remapRoughnessToRange(roughness, spec.roughnessRange),
  };
}

async function loadPhotoCropMaps(
  monument: string,
  spec: MaterialSpec,
): Promise<MaterialMaps> {
  const refCrop = spec.source.refCrop;
  if (refCrop === undefined) {
    throw new Error(`photo-crop material ${spec.id} has no refCrop`);
  }
  const cropPath = path.join(refCropsDir(monument), refCrop);
  if (!existsSync(cropPath)) {
    throw new Error(
      `Missing reference crop ${cropPath}; run "make ref-crops" first`,
    );
  }
  return buildPhotoCropMaps(readFileSync(cropPath), {
    resolution: spec.resolution,
    roughnessRange: spec.roughnessRange,
    targetLab: spec.targetLab,
  });
}

function loadProceduralMaps(spec: MaterialSpec): MaterialMaps {
  if (spec.id === "glazed_green") {
    return buildProceduralGlazeMaps({
      resolution: spec.resolution,
      targetLab: spec.targetLab ?? [42, -16, 6],
      roughnessRange: spec.roughnessRange,
    });
  }
  return buildProceduralWaterMaps({
    resolution: spec.resolution,
    targetLab: spec.targetLab ?? [28, -8, 2],
    roughnessRange: spec.roughnessRange,
  });
}

function finalizeTileable(spec: MaterialSpec, maps: MaterialMaps): MaterialMaps {
  if (!spec.tileable) return maps;
  return {
    albedo: ensureSeamless(maps.albedo),
    normal: ensureSeamless(maps.normal),
    ao: maps.ao,
    roughness: ensureSeamless(maps.roughness),
  };
}

/** Build the calibrated albedo, normal, AO and roughness maps of one material. */
export async function buildMaterialMaps(
  monument: string,
  spec: MaterialSpec,
): Promise<MaterialMaps> {
  let maps: MaterialMaps;
  switch (spec.source.kind) {
    case "polyhaven":
      maps = await loadPolyHavenMaps(monument, spec);
      break;
    case "photo-crop":
      maps = await loadPhotoCropMaps(monument, spec);
      break;
    case "procedural":
      maps = loadProceduralMaps(spec);
      break;
    default:
      throw new Error(`Unsupported source kind for ${spec.id}`);
  }
  return finalizeTileable(spec, maps);
}

/** Calibrate every raw map of one material into work/<monument>/calibrated/<id>. */
export async function calibrateMaterial(
  monument: string,
  spec: MaterialSpec,
): Promise<string[]> {
  const outDir = calibratedMaterialDir(monument, spec.id);
  const maps = await buildMaterialMaps(monument, spec);
  mkdirSync(outDir, { recursive: true });
  const written: string[] = [];
  for (const name of ["albedo", "normal", "ao", "roughness"] as const) {
    writeFileSync(path.join(outDir, `${name}.png`), await encodePng(maps[name]));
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
