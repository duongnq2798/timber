/**
 * Automated Stage 6.5 (`component-detail`) runner.
 *
 * Reads `data/monuments/<monument>.detail.json` (or an injected manifest) and
 * drives each component by tier:
 * - `plaque_decal`: never calls Nano Banana 3 (AI must never hallucinate Hán-Nôm
 *   or Vietnamese glyphs); verifies the deterministic textures are on disk.
 * - `hero_sculpt`: delegated to Stage 6 Meshy (`make sculpts/generate`).
 * - `modular_relief`: cache check -> dry-run or budget-gated Nano Banana 3
 *   generation -> raw cache -> deterministic PBR bake -> WebP maps on disk.
 *
 * Ends by running the four deterministic gates in `evaluateDetailManifest`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { NOOP_TRACER, type TraceRecorder } from "../types.js";
import { evaluateDetailManifest, findBaseGeometryBlockers, type DetailEvalGate } from "./audit.js";
import {
  estimateNanoBananaCostUsd,
  generateNanoBananaImage,
  resolveNanoBananaModel,
  type FetchLike,
  type NanoBananaAspectRatio,
  type NanoBananaImageSize,
} from "./nano-banana.js";
import {
  bakeReliefPbr,
  buildOrthographicReliefPrompt,
  loadSharp,
  type BakeReliefPbrOptions,
  type BakedTextureFile,
} from "./pbr-baker.js";
import {
  DetailManifestSchema,
  type ComponentDetailSpec,
  type DetailManifest,
  type DetailManifestItem,
  type DetailTier,
} from "./types.js";

export const DEFAULT_MAX_NANO_BANANA_CALLS = 6;
export const DEFAULT_MAX_DETAIL_COST_USD = 0.6;
export const DEFAULT_DETAIL_IMAGE_SIZE: NanoBananaImageSize = "1K";

const CACHE_EXTENSIONS = ["png", "jpg", "webp"] as const;
const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};
const ASPECT_RATIO_VALUES: ReadonlyArray<{ label: NanoBananaAspectRatio; ratio: number }> = [
  { label: "1:1", ratio: 1 },
  { label: "3:4", ratio: 3 / 4 },
  { label: "4:3", ratio: 4 / 3 },
  { label: "9:16", ratio: 9 / 16 },
  { label: "16:9", ratio: 16 / 9 },
  { label: "21:9", ratio: 21 / 9 },
];

export type DetailItemStatus =
  | "cache_hit"
  | "planned_call"
  | "generated"
  | "plaque_deterministic"
  | "plaque_missing_assets"
  | "delegated_hero_sculpt"
  | "budget_exceeded";

export interface DetailItemReport {
  id: string;
  tier: DetailTier;
  status: DetailItemStatus;
  model?: string;
  aspectRatio?: NanoBananaAspectRatio;
  imageSize?: NanoBananaImageSize;
  estimatedCostUsd: number;
  referencePhotoPath?: string;
  cacheFile?: string;
  textures?: string[];
  note: string;
}

export interface DetailStageBudget {
  maxNanoBananaCalls: number;
  maxDetailCostUsd: number;
}

export interface DetailStageReport {
  monument: string;
  dryRun: boolean;
  model: string;
  items: DetailItemReport[];
  plannedCalls: number;
  nanoBananaCalls: number;
  estimatedCostUsd: number;
  cacheHits: number;
  budget: DetailStageBudget;
  gates: DetailEvalGate[];
  issues: string[];
  ok: boolean;
}

export interface RunDetailStageOptions {
  monument: string;
  repoRoot: string;
  /** Direct manifest override; otherwise data/monuments/<monument>.detail.json is read. */
  manifest?: DetailManifest;
  dryRun?: boolean;
  force?: boolean;
  model?: string;
  apiKey?: string;
  imageSize?: NanoBananaImageSize;
  fetchImpl?: FetchLike;
  tracer?: TraceRecorder;
  maxNanoBananaCalls?: number;
  maxDetailCostUsd?: number;
  /** Defaults to <repoRoot>/orchestrator/cache/details. */
  cacheRoot?: string;
  bakeOptions?: Partial<BakeReliefPbrOptions>;
  /** Passed to the Nano Banana client; false disables orchestrator/.env loading. */
  loadEnv?: boolean;
}

interface StageContext {
  monument: string;
  repoRoot: string;
  dryRun: boolean;
  force: boolean;
  model: string;
  imageSize: NanoBananaImageSize;
  apiKey?: string;
  fetchImpl?: FetchLike;
  tracer: TraceRecorder;
  cacheDir: string;
  budget: DetailStageBudget;
  bakeOptions?: Partial<BakeReliefPbrOptions>;
  loadEnv?: boolean;
  state: { calls: number; costUsd: number; plannedCalls: number };
}

/**
 * Read and validate `data/monuments/<monument>.detail.json`.
 *
 * @param repoRoot - Repository root.
 * @param monument - Monument slug.
 * @returns The parsed detail manifest.
 * @throws When the manifest file is missing or fails schema validation.
 */
export function loadDetailManifest(repoRoot: string, monument: string): DetailManifest {
  const file = join(repoRoot, "data", "monuments", `${monument}.detail.json`);
  if (!existsSync(file)) {
    throw new Error(`Detail manifest not found: ${file}`);
  }
  const parsed = DetailManifestSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
  if (!parsed.success) {
    throw new Error(`Detail manifest ${file} failed validation: ${parsed.error.message}`);
  }
  return parsed.data;
}

/**
 * Derive the output base name and repo-relative output dir for one item from its
 * manifest textures (first `*-albedo.webp` path), falling back to the item id.
 *
 * @param item - Manifest item.
 * @param monument - Monument slug used for the fallback directory.
 * @returns The texture prefix and repo-relative output directory.
 */
export function detailTextureTarget(
  item: DetailManifestItem,
  monument: string,
): { baseName: string; outDir: string } {
  for (const texture of item.textures) {
    const match = /(?:^|\/)([^/]+)-albedo\.webp$/i.exec(texture);
    if (match?.[1] !== undefined) {
      return { baseName: match[1], outDir: dirname(texture) };
    }
  }
  return {
    baseName: item.id,
    outDir: `public/textures/heritage/${monument}/details`,
  };
}

/**
 * Choose deterministic PBR bake options for one modular relief item.
 *
 * Pierced crimson-and-gold friezes get dark-backdrop cropping and an alpha
 * cutout; stucco relief panels keep a solid surface.
 *
 * @param item - Manifest item.
 * @returns Bake options for {@link bakeReliefPbr}.
 */
export function bakeOptionsForItem(item: DetailManifestItem): BakeReliefPbrOptions {
  const id = item.id.toLowerCase();
  if (id.includes("frieze") || id.includes("diềm")) {
    return {
      cropDarkBackdrop: true,
      alphaLumaThreshold: 30,
      opaqueTopFraction: 0.22,
      materialKind: "lacquer_gold",
      emitOrm: true,
    };
  }
  if (id.includes("pillar") || id.includes("stucco")) {
    return { cropDarkBackdrop: false, materialKind: "plaster", emitOrm: true };
  }
  return { cropDarkBackdrop: true, materialKind: "plaster", emitOrm: true };
}

function nearestAspectRatio(width: number, height: number): NanoBananaAspectRatio {
  const ratio = width / Math.max(1, height);
  let best = ASPECT_RATIO_VALUES[0]!;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of ASPECT_RATIO_VALUES) {
    const distance = Math.abs(Math.log(ratio / candidate.ratio));
    if (distance < bestDistance) {
      bestDistance = distance;
      best = candidate;
    }
  }
  return best.label;
}

/**
 * Infer the Nano Banana aspect ratio for one relief item from its existing
 * albedo texture on disk, falling back to a name-based default.
 *
 * @param item - Manifest item.
 * @param repoRoot - Repository root.
 * @returns One of the supported Gemini aspect ratios.
 */
export async function inferReliefAspectRatio(
  item: DetailManifestItem,
  repoRoot: string,
): Promise<NanoBananaAspectRatio> {
  const albedo = item.textures.find((texture) => /-albedo\.webp$/i.test(texture));
  if (albedo !== undefined) {
    const file = resolve(repoRoot, albedo);
    if (existsSync(file)) {
      const meta = await loadSharp()(file).metadata();
      if (meta.width !== undefined && meta.height !== undefined) {
        return nearestAspectRatio(meta.width, meta.height);
      }
    }
  }
  const id = item.id.toLowerCase();
  if (id.includes("frieze") || id.includes("band")) return "21:9";
  if (id.includes("pillar") || id.includes("panel")) return "9:16";
  return "1:1";
}

/**
 * Find a Stage 0 reference photo for one item from
 * `texture-pipeline/SOURCES/<monument>/ref-photos/MANIFEST.json`.
 *
 * @param item - Manifest item citing referencePhotoIds.
 * @param repoRoot - Repository root.
 * @param monument - Monument slug.
 * @returns Absolute path to the first matching photo, or undefined when none matches.
 */
export function findReferencePhoto(
  item: ComponentDetailSpec,
  repoRoot: string,
  monument: string,
): string | undefined {
  const photoDir = join(repoRoot, "texture-pipeline", "SOURCES", monument, "ref-photos");
  const manifestFile = join(photoDir, "MANIFEST.json");
  if (!existsSync(manifestFile)) return undefined;
  try {
    const parsed = JSON.parse(readFileSync(manifestFile, "utf8")) as {
      photos?: Array<{ id?: string; localPath?: string }>;
    };
    for (const photoId of item.referencePhotoIds) {
      const match = parsed.photos?.find((photo) => photo.id === photoId);
      if (match?.localPath === undefined) continue;
      const candidate = resolve(repoRoot, match.localPath);
      if (existsSync(candidate)) return candidate;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function findCachedRaw(cacheDir: string, itemId: string): string | undefined {
  for (const ext of CACHE_EXTENSIONS) {
    const file = join(cacheDir, `${itemId}.${ext}`);
    if (existsSync(file)) return file;
  }
  return undefined;
}

function writeRawCache(cacheDir: string, itemId: string, mimeType: string, buffer: Buffer): string {
  const ext = MIME_TO_EXT[mimeType] ?? "png";
  mkdirSync(cacheDir, { recursive: true });
  const file = join(cacheDir, `${itemId}.${ext}`);
  writeFileSync(file, buffer);
  return file;
}

function missingTextures(repoRoot: string, textures: readonly string[]): string[] {
  return textures.filter((texture) => !existsSync(resolve(repoRoot, texture)));
}

function toRepoRelative(repoRoot: string, absolutePath: string): string {
  return resolve(absolutePath).slice(resolve(repoRoot).length + 1).split("\\").join("/");
}

function plaqueReport(item: DetailManifestItem, ctx: StageContext): DetailItemReport {
  const missing = missingTextures(ctx.repoRoot, item.textures);
  if (missing.length === 0) {
    return {
      id: item.id,
      tier: item.tier,
      status: "plaque_deterministic",
      estimatedCostUsd: 0,
      note: "deterministic calligraphy textures present; Nano Banana 3 is never called for glyphs",
    };
  }
  return {
    id: item.id,
    tier: item.tier,
    status: "plaque_missing_assets",
    estimatedCostUsd: 0,
    note: `deterministic plaque textures missing (${missing.join(", ")}); run the SVG/Songti calligraphy generator, never AI`,
  };
}

function heroSculptReport(item: DetailManifestItem): DetailItemReport {
  return {
    id: item.id,
    tier: item.tier,
    status: "delegated_hero_sculpt",
    estimatedCostUsd: 0,
    note: "delegated to Stage 6 Meshy: make sculpts/generate MONUMENT=<slug>",
  };
}

async function bakeFromSource(
  sourcePath: string,
  item: DetailManifestItem,
  ctx: StageContext,
): Promise<string[]> {
  const target = detailTextureTarget(item, ctx.monument);
  const outDir = resolve(ctx.repoRoot, target.outDir);
  const baked: BakedTextureFile[] = (
    await bakeReliefPbr(sourcePath, outDir, target.baseName, {
      ...bakeOptionsForItem(item),
      ...ctx.bakeOptions,
    })
  ).files;
  return baked.map((file) => toRepoRelative(ctx.repoRoot, file.path));
}

async function generateAndBake(
  item: DetailManifestItem,
  ctx: StageContext,
  aspectRatio: NanoBananaAspectRatio,
  referencePhotoPath: string | undefined,
  plannedCostUsd: number,
): Promise<DetailItemReport> {
  const { state, budget } = ctx;
  const overCalls = state.calls + 1 > budget.maxNanoBananaCalls;
  const overCost = state.costUsd + plannedCostUsd > budget.maxDetailCostUsd + 1e-9;
  if (overCalls || overCost) {
    return {
      id: item.id,
      tier: item.tier,
      status: "budget_exceeded",
      model: ctx.model,
      aspectRatio,
      imageSize: ctx.imageSize,
      estimatedCostUsd: 0,
      note: `budget exceeded (calls ${state.calls + 1}/${budget.maxNanoBananaCalls}, cost $${(state.costUsd + plannedCostUsd).toFixed(2)}/$${budgetLabel(budget)})`,
    };
  }
  const generated = await generateNanoBananaImage(
    {
      prompt: buildOrthographicReliefPrompt(item, ctx.monument),
      aspectRatio,
      imageSize: ctx.imageSize,
      ...(referencePhotoPath === undefined ? {} : { referencePhotoPath }),
    },
    {
      apiKey: ctx.apiKey,
      model: ctx.model,
      fetchImpl: ctx.fetchImpl,
      tracer: ctx.tracer,
      loadEnv: ctx.loadEnv,
    },
  );
  state.calls += 1;
  state.costUsd += generated.estimatedCostUsd;
  const cacheFile = writeRawCache(ctx.cacheDir, item.id, generated.mimeType, generated.image);
  const textures = await bakeFromSource(cacheFile, item, ctx);
  return {
    id: item.id,
    tier: item.tier,
    status: "generated",
    model: generated.model,
    aspectRatio,
    imageSize: ctx.imageSize,
    estimatedCostUsd: generated.estimatedCostUsd,
    ...(referencePhotoPath === undefined ? {} : { referencePhotoPath }),
    cacheFile: toRepoRelative(ctx.repoRoot, cacheFile),
    textures,
    note: `generated via ${generated.model} and baked albedo/normal/roughness/ORM WebP maps`,
  };
}

function budgetLabel(budget: DetailStageBudget): string {
  return budget.maxDetailCostUsd.toFixed(2);
}

async function processModularRelief(
  item: DetailManifestItem,
  ctx: StageContext,
): Promise<DetailItemReport> {
  const missing = missingTextures(ctx.repoRoot, item.textures);
  const cachedRaw = findCachedRaw(ctx.cacheDir, item.id);
  const aspectRatio = await inferReliefAspectRatio(item, ctx.repoRoot);
  const referencePhotoPath = findReferencePhoto(item, ctx.repoRoot, ctx.monument);
  const plannedCostUsd = estimateNanoBananaCostUsd(ctx.model, ctx.imageSize);
  const baseFields = {
    id: item.id,
    tier: item.tier,
    model: ctx.model,
    aspectRatio,
    imageSize: ctx.imageSize,
    ...(referencePhotoPath === undefined ? {} : { referencePhotoPath }),
  };

  if (!ctx.force && missing.length === 0) {
    return {
      ...baseFields,
      status: "cache_hit",
      estimatedCostUsd: 0,
      note: "target textures already on disk; 0 API calls",
    };
  }
  if (!ctx.force && cachedRaw !== undefined) {
    if (ctx.dryRun) {
      return {
        ...baseFields,
        status: "cache_hit",
        estimatedCostUsd: 0,
        cacheFile: toRepoRelative(ctx.repoRoot, cachedRaw),
        note: "raw Nano Banana image cached; 0 API calls",
      };
    }
    const textures = await bakeFromSource(cachedRaw, item, ctx);
    return {
      ...baseFields,
      status: "cache_hit",
      estimatedCostUsd: 0,
      cacheFile: toRepoRelative(ctx.repoRoot, cachedRaw),
      textures,
      note: "baked from cached raw Nano Banana image; 0 API calls",
    };
  }
  if (ctx.dryRun) {
    ctx.state.plannedCalls += 1;
    const exceeds =
      ctx.state.plannedCalls > ctx.budget.maxNanoBananaCalls ||
      ctx.state.costUsd + plannedCostUsd > ctx.budget.maxDetailCostUsd + 1e-9;
    ctx.state.costUsd += plannedCostUsd;
    return {
      ...baseFields,
      status: "planned_call",
      estimatedCostUsd: plannedCostUsd,
      note: exceeds
        ? `would exceed budget (calls ${ctx.state.plannedCalls}/${ctx.budget.maxNanoBananaCalls}, $${ctx.state.costUsd.toFixed(2)}/$${budgetLabel(ctx.budget)})`
        : `planned Nano Banana 3 call with ${referencePhotoPath === undefined ? "no reference photo" : "Stage 0 reference photo"}`,
    };
  }
  return generateAndBake(item, ctx, aspectRatio, referencePhotoPath, plannedCostUsd);
}

async function processItem(
  item: DetailManifestItem,
  ctx: StageContext,
): Promise<DetailItemReport> {
  if (item.tier === "plaque_decal") return plaqueReport(item, ctx);
  if (item.tier === "hero_sculpt") return heroSculptReport(item);
  return processModularRelief(item, ctx);
}

/**
 * Run Stage 6.5 for one monument: plan/dry-run/cache/generate/bake every detail
 * item under the hard budget, then evaluate the four deterministic gates.
 *
 * @param options - Monument, repo root, dry-run/force/model, budget and injections.
 * @returns The full stage report, including per-item statuses and gate results.
 */
export async function runDetailStage(
  options: RunDetailStageOptions,
): Promise<DetailStageReport> {
  const manifest = options.manifest ?? loadDetailManifest(options.repoRoot, options.monument);
  const model = resolveNanoBananaModel({ model: options.model, loadEnv: options.loadEnv });
  const budget: DetailStageBudget = {
    maxNanoBananaCalls: options.maxNanoBananaCalls ?? DEFAULT_MAX_NANO_BANANA_CALLS,
    maxDetailCostUsd: options.maxDetailCostUsd ?? DEFAULT_MAX_DETAIL_COST_USD,
  };
  const cacheRoot = options.cacheRoot ?? join(options.repoRoot, "orchestrator", "cache", "details");
  const ctx: StageContext = {
    monument: options.monument,
    repoRoot: options.repoRoot,
    dryRun: options.dryRun === true,
    force: options.force === true,
    model,
    imageSize: options.imageSize ?? DEFAULT_DETAIL_IMAGE_SIZE,
    ...(options.apiKey === undefined ? {} : { apiKey: options.apiKey }),
    ...(options.fetchImpl === undefined ? {} : { fetchImpl: options.fetchImpl }),
    tracer: options.tracer ?? NOOP_TRACER,
    cacheDir: join(cacheRoot, options.monument),
    budget,
    ...(options.bakeOptions === undefined ? {} : { bakeOptions: options.bakeOptions }),
    ...(options.loadEnv === undefined ? {} : { loadEnv: options.loadEnv }),
    state: { calls: 0, costUsd: 0, plannedCalls: 0 },
  };

  const blockers = findBaseGeometryBlockers(manifest.componentCoverage ?? []);
  if (blockers.length > 0) {
    // Gate D6: a base-geometry blocker hard-blocks Stage 6.5 before any paid call.
    const blockedEvaluation = evaluateDetailManifest(manifest, { baseDir: options.repoRoot });
    return {
      monument: manifest.monument,
      dryRun: ctx.dryRun,
      model,
      items: [],
      plannedCalls: 0,
      nanoBananaCalls: 0,
      estimatedCostUsd: 0,
      cacheHits: 0,
      budget,
      gates: blockedEvaluation.gates,
      issues: blockedEvaluation.issues,
      ok: false,
    };
  }

  const items: DetailItemReport[] = [];
  for (const item of manifest.items) {
    items.push(await processItem(item, ctx));
  }
  const evaluation = evaluateDetailManifest(manifest, { baseDir: options.repoRoot });
  const budgetExceeded = items.some((item) => item.status === "budget_exceeded");
  const issues = budgetExceeded
    ? [...evaluation.issues, ...items.filter((i) => i.status === "budget_exceeded").map((i) => `${i.id}: ${i.note}`)]
    : evaluation.issues;
  return {
    monument: manifest.monument,
    dryRun: ctx.dryRun,
    model,
    items,
    plannedCalls: ctx.state.plannedCalls,
    nanoBananaCalls: ctx.state.calls,
    estimatedCostUsd: Number(ctx.state.costUsd.toFixed(4)),
    cacheHits: items.filter((item) => item.status === "cache_hit").length,
    budget,
    gates: evaluation.gates,
    issues,
    ok: evaluation.ok && !budgetExceeded,
  };
}
