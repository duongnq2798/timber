/**
 * Deterministic Stage 0 photo quality and octant coverage screener.
 *
 * Grounded in Liu et al. (2026, Yingxian Wooden Pagoda, npj Heritage Science):
 * a reference photo set is only as good as its sharpest, least-occluded views
 * across camera octants. This module screens every photo in a Stage 0
 * `MANIFEST.json` (or inline `PhotoProof[]`) with pure TypeScript + Sharp:
 *
 * - Laplacian sharpness variance (`sharpPass: lapVar >= 100`)
 * - HSV foliage occlusion percentage (`hue in [65, 165], s > 0.22, v > 0.12`)
 * - Sky percentage and architectural context percentage
 * - Octant bucketing (`front_elevation`, `hero_3_4`, `side_or_back`,
 *   `closeup_detail`, `context`)
 *
 * Dropping policy is quota-aware: a flagged photo that is the sole view of its
 * octant is always kept, so Stage 0 never loses the last view of a sparse
 * octant while trying to remove blurry or foliage-heavy shots.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { loadSharp } from "../detail/pbr-baker.js";
import { PhotoProofSchema, type PhotoProof } from "./types.js";

/** Longest image edge fed to the screener (deterministic cost, no eager full-res decode). */
export const QUALITY_SCREEN_MAX_DIM = 256;
/** Minimum Laplacian variance for a photo to count as sharp. */
export const SHARPNESS_LAP_VAR_THRESHOLD = 100;
/** Foliage occlusion percentage above which a photo is flagged. */
export const FOLIAGE_OCCLUSION_WARN_PCT = 45;
/** Foliage pixel rule: green hue band, meaningful saturation, non-black value. */
export const FOLIAGE_HUE_MIN = 65;
export const FOLIAGE_HUE_MAX = 165;
export const FOLIAGE_SAT_MIN = 0.22;
export const FOLIAGE_VAL_MIN = 0.12;
/** Sky pixel rule: blue-cyan hue band, mild saturation, bright value. */
export const SKY_HUE_MIN = 175;
export const SKY_HUE_MAX = 265;
export const SKY_SAT_MIN = 0.15;
export const SKY_VAL_MIN = 0.45;

export const QUALITY_OCTANTS = [
  "front_elevation",
  "hero_3_4",
  "side_or_back",
  "closeup_detail",
  "context",
] as const;

export const QualityOctantSchema = z.enum(QUALITY_OCTANTS);
export type QualityOctant = z.infer<typeof QualityOctantSchema>;

export const PhotoQualityMetricsSchema = z.object({
  lapVar: z.number().nonnegative(),
  sharpPass: z.boolean(),
  foliagePct: z.number().min(0).max(100),
  skyPct: z.number().min(0).max(100),
  architecturalPct: z.number().min(0).max(100),
});

export type PhotoQualityMetrics = z.infer<typeof PhotoQualityMetricsSchema>;

export const PhotoQualityActionSchema = z.enum(["keep", "drop"]);
export type PhotoQualityAction = z.infer<typeof PhotoQualityActionSchema>;

export const PhotoQualityEntrySchema = z.object({
  id: z.string().min(1),
  localPath: z.string(),
  angle: z.string().min(1),
  octant: QualityOctantSchema,
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  metrics: PhotoQualityMetricsSchema,
  warnings: z.array(z.string()),
  /** True when this is the only photo bucketed into its octant. */
  soleInOctant: z.boolean(),
  /** Quota-aware recommendation: sole-in-octant flagged photos stay `keep`. */
  recommendedAction: PhotoQualityActionSchema,
});

export type PhotoQualityEntry = z.infer<typeof PhotoQualityEntrySchema>;

export const PhotoQualityScreenReportSchema = z.object({
  monument: z.string(),
  photos: z.array(PhotoQualityEntrySchema),
  octantCounts: z.object({
    front_elevation: z.number().int().nonnegative(),
    hero_3_4: z.number().int().nonnegative(),
    side_or_back: z.number().int().nonnegative(),
    closeup_detail: z.number().int().nonnegative(),
    context: z.number().int().nonnegative(),
  }),
  missingOctants: z.array(QualityOctantSchema),
  warnings: z.array(z.string()),
  ok: z.boolean(),
});

export type PhotoQualityScreenReport = z.infer<typeof PhotoQualityScreenReportSchema>;

/** Stage 0 MANIFEST.json shape read by the screener. */
export const PhotoManifestSchema = z.object({
  monument: z.string(),
  photos: z.array(PhotoProofSchema),
});

export type PhotoManifest = z.infer<typeof PhotoManifestSchema>;

/** Options for {@link screenStage0Photos}. */
export interface ScreenStage0PhotosOptions {
  /** Path to a Stage 0 MANIFEST.json. Mutually exclusive with `photos`. */
  manifestPath?: string;
  /** Inline photo proofs. Mutually exclusive with `manifestPath`. */
  photos?: readonly PhotoProof[];
  /** Monument slug when `photos` is supplied inline. */
  monument?: string;
  /** Base directory used to resolve relative `localPath` values (default cwd). */
  repoRoot?: string;
}

const SIDE_OR_BACK_PATTERN = /\b(back|rear|side|behind)\b|(?:^|\s)(sau|bên)(?=\s|$)/iu;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Map a Stage 0 photo proof to its octant bucket. Titles/ids that explicitly name a
 * side or back view win over the coarse keyword `angle`; otherwise the five Stage 0
 * angles collapse onto the five octants (`roof_detail` and `material_closeup` both
 * become `closeup_detail`).
 *
 * @param photo - Photo proof or manifest entry.
 * @returns The octant bucket.
 */
export function classifyPhotoOctant(photo: Pick<PhotoProof, "angle" | "title" | "id">): QualityOctant {
  const label = `${photo.id} ${photo.title}`;
  if (SIDE_OR_BACK_PATTERN.test(label)) return "side_or_back";
  switch (photo.angle) {
    case "hero_3_4":
      return "hero_3_4";
    case "front_elevation":
      return "front_elevation";
    case "roof_detail":
    case "material_closeup":
      return "closeup_detail";
    case "context":
    default:
      return "context";
  }
}

/**
 * Convert one RGB pixel to HSV. Hue is degrees in [0, 360), saturation and value in [0, 1].
 *
 * @param r - Red 0..255.
 * @param g - Green 0..255.
 * @param b - Blue 0..255.
 * @returns HSV triple.
 */
export function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  let h = 0;
  if (delta > 0) {
    if (max === rn) {
      h = 60 * (((gn - bn) / delta) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / delta + 2);
    } else {
      h = 60 * ((rn - gn) / delta + 4);
    }
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : delta / max;
  return { h, s, v: max };
}

/** Pixel-level classification produced by {@link analyzePixels}. */
export interface PixelAnalysis {
  width: number;
  height: number;
  lapVar: number;
  sharpPass: boolean;
  foliagePct: number;
  skyPct: number;
  architecturalPct: number;
}

/**
 * Analyze a raw RGB buffer deterministically: Laplacian sharpness variance plus HSV
 * foliage/sky/architectural pixel shares.
 *
 * @param data - Packed RGB bytes (3 channels).
 * @param width - Image width in pixels.
 * @param height - Image height in pixels.
 * @returns Pixel metrics rounded to 2 decimals.
 */
export function analyzePixels(data: Buffer, width: number, height: number): PixelAnalysis {
  const pixelCount = width * height;
  const luma = new Float64Array(pixelCount);
  let foliage = 0;
  let sky = 0;
  let architectural = 0;

  for (let i = 0; i < pixelCount; i += 1) {
    const offset = i * 3;
    const r = data[offset] ?? 0;
    const g = data[offset + 1] ?? 0;
    const b = data[offset + 2] ?? 0;
    luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;

    const { h, s, v } = rgbToHsv(r, g, b);
    const isFoliage =
      h >= FOLIAGE_HUE_MIN &&
      h <= FOLIAGE_HUE_MAX &&
      s > FOLIAGE_SAT_MIN &&
      v > FOLIAGE_VAL_MIN;
    const isSky =
      !isFoliage &&
      h >= SKY_HUE_MIN &&
      h <= SKY_HUE_MAX &&
      s > SKY_SAT_MIN &&
      v > SKY_VAL_MIN;
    if (isFoliage) {
      foliage += 1;
    } else if (isSky) {
      sky += 1;
    } else {
      const warmOrNeutral = h <= 65 || h >= 330 || s <= 0.22;
      if (warmOrNeutral && v >= 0.08 && v <= 0.97) architectural += 1;
    }
  }

  // Laplacian [0,1,0; 1,-4,1; 0,1,0] over interior pixels, then variance.
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y += 1) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += 1) {
      const i = row + x;
      const response =
        (luma[i - width] ?? 0) +
        (luma[i + width] ?? 0) +
        (luma[i - 1] ?? 0) +
        (luma[i + 1] ?? 0) -
        4 * (luma[i] ?? 0);
      sum += response;
      sumSq += response * response;
      count += 1;
    }
  }
  const mean = count === 0 ? 0 : sum / count;
  const lapVar = count === 0 ? 0 : Math.max(0, sumSq / count - mean * mean);
  const lapVarRounded = round2(lapVar);
  const foliagePct = round2(pixelCount === 0 ? 0 : (foliage / pixelCount) * 100);
  const skyPct = round2(pixelCount === 0 ? 0 : (sky / pixelCount) * 100);
  const architecturalPct = round2(pixelCount === 0 ? 0 : (architectural / pixelCount) * 100);
  return {
    width,
    height,
    lapVar: lapVarRounded,
    sharpPass: lapVarRounded >= SHARPNESS_LAP_VAR_THRESHOLD,
    foliagePct,
    skyPct,
    architecturalPct,
  };
}

async function analyzeImageFile(
  filePath: string,
): Promise<{ width: number; height: number; metrics: PhotoQualityMetrics }> {
  const sharp = loadSharp();
  const meta = await sharp(filePath).metadata();
  const srcWidth = meta.width ?? QUALITY_SCREEN_MAX_DIM;
  const srcHeight = meta.height ?? QUALITY_SCREEN_MAX_DIM;
  const scale = Math.min(1, QUALITY_SCREEN_MAX_DIM / Math.max(srcWidth, srcHeight));
  const width = Math.max(1, Math.round(srcWidth * scale));
  const height = Math.max(1, Math.round(srcHeight * scale));
  const { data } = await sharp(filePath)
    .resize(width, height, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const analysis = analyzePixels(data, width, height);
  return {
    width: srcWidth,
    height: srcHeight,
    metrics: {
      lapVar: analysis.lapVar,
      sharpPass: analysis.sharpPass,
      foliagePct: analysis.foliagePct,
      skyPct: analysis.skyPct,
      architecturalPct: analysis.architecturalPct,
    },
  };
}

async function loadManifest(options: ScreenStage0PhotosOptions): Promise<PhotoManifest> {
  if (options.manifestPath !== undefined && options.photos !== undefined) {
    throw new Error("screenStage0Photos: pass either manifestPath or photos, not both");
  }
  if (options.manifestPath !== undefined) {
    const raw = JSON.parse(await readFile(options.manifestPath, "utf8")) as unknown;
    return PhotoManifestSchema.parse(raw);
  }
  if (options.photos === undefined) {
    throw new Error("screenStage0Photos: manifestPath or photos is required");
  }
  return {
    monument: options.monument ?? "unknown",
    photos: options.photos.map((photo) => PhotoProofSchema.parse(photo)),
  };
}

/**
 * Screen a Stage 0 photo set for sharpness, foliage occlusion and octant coverage.
 *
 * @param options - Manifest path or inline photo proofs plus an optional repo root.
 * @returns A Zod-validated quality report with per-photo metrics and quota-aware warnings.
 */
export async function screenStage0Photos(
  options: ScreenStage0PhotosOptions,
): Promise<PhotoQualityScreenReport> {
  const manifest = await loadManifest(options);
  const baseDir = options.repoRoot ?? process.cwd();
  const octantCounts: Record<QualityOctant, number> = {
    front_elevation: 0,
    hero_3_4: 0,
    side_or_back: 0,
    closeup_detail: 0,
    context: 0,
  };
  const octants = manifest.photos.map((photo) => classifyPhotoOctant(photo));
  for (const octant of octants) octantCounts[octant] += 1;

  const photos: PhotoQualityEntry[] = [];
  const warnings: string[] = [];

  for (let index = 0; index < manifest.photos.length; index += 1) {
    const photo = manifest.photos[index] as PhotoProof;
    const octant = octants[index] as QualityOctant;
    const filePath = path.isAbsolute(photo.localPath)
      ? photo.localPath
      : path.join(baseDir, photo.localPath);
    const { width, height, metrics } = await analyzeImageFile(filePath);
    const photoWarnings: string[] = [];
    if (!metrics.sharpPass) {
      photoWarnings.push(
        `low sharpness: Laplacian variance ${metrics.lapVar.toFixed(2)} < ${SHARPNESS_LAP_VAR_THRESHOLD}`,
      );
    }
    if (metrics.foliagePct > FOLIAGE_OCCLUSION_WARN_PCT) {
      photoWarnings.push(
        `heavy foliage occlusion: ${metrics.foliagePct.toFixed(2)}% > ${FOLIAGE_OCCLUSION_WARN_PCT}%`,
      );
    }
    const soleInOctant = octantCounts[octant] === 1;
    let recommendedAction: PhotoQualityAction = photoWarnings.length === 0 ? "keep" : "drop";
    if (photoWarnings.length > 0 && soleInOctant) {
      recommendedAction = "keep";
      photoWarnings.push(
        `sole view of octant "${octant}"; retained to preserve Stage 0 coverage`,
      );
    }
    for (const warning of photoWarnings) {
      warnings.push(`${photo.id}: ${warning}`);
    }
    photos.push({
      id: photo.id,
      localPath: photo.localPath,
      angle: photo.angle,
      octant,
      width,
      height,
      metrics,
      warnings: photoWarnings,
      soleInOctant,
      recommendedAction,
    });
  }

  const missingOctants: QualityOctant[] = QUALITY_OCTANTS.filter(
    (octant) => octantCounts[octant] === 0,
  );
  for (const octant of missingOctants) {
    warnings.push(`missing octant "${octant}": 0 photos`);
  }
  for (const octant of QUALITY_OCTANTS) {
    if (octantCounts[octant] === 1) {
      warnings.push(
        `sparse octant "${octant}": only 1 photo; do not drop the last view`,
      );
    }
  }

  return PhotoQualityScreenReportSchema.parse({
    monument: manifest.monument,
    photos,
    octantCounts,
    missingOctants,
    warnings,
    ok: missingOctants.length === 0 && photos.every((photo) => photo.warnings.length === 0),
  });
}
