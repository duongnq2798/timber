/**
 * 8-Gate Research Eval for the Timber Stage 0 research pipeline.
 *
 * Gates G1..G7 check URL liveness, on-disk proof integrity, quote grounding, photo
 * coverage, clean-context citation precision, golden-parameter recall and cost guardrails.
 * G8 checks that a bundle carries spatial topology (entry axis, column layout) and a
 * WGS-84 coordinate inside Vietnam; it is skipped for legacy bundles that carry neither.
 * Every gate result and metric is recorded through the TraceRecorder (`research.eval_gate`).
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { NOOP_TRACER } from "../types";
import type { SpanAttributes, TraceRecorder } from "../types";
import { verifyQuoteInText } from "./extractor";
import { runResearchJudge } from "./judge";
import type { JudgeResult, SourceExcerpt } from "./judge";
import {
  DEFAULT_RESEARCH_BUDGET,
  DiscoveryTierSchema,
  ResearchBudgetSchema,
  ResearchEvalReportSchema,
} from "./types";
import type {
  Contradiction,
  DiscoveryTier,
  ExtractedClaim,
  FetchedSourceProof,
  GeoCoordinate,
  PhotoProof,
  ResearchBudget,
  ResearchEvalGateResult,
  ResearchEvalReport,
  ResearchLlmClient,
  ResearchMode,
  ResearchPlan,
  SpatialTopology,
} from "./types";

export interface EvalThresholds {
  minSources: number;
  minQuoteGroundingRatio: number;
  minPhotoAngles: number;
  minCitationPrecision: number;
  minGoldenRecall: number;
  goldenToleranceRatio: number;
}

export const DEFAULT_EVAL_THRESHOLDS: EvalThresholds = {
  minSources: 3,
  minQuoteGroundingRatio: 0.95,
  minPhotoAngles: 2,
  minCitationPrecision: 0.9,
  minGoldenRecall: 0.8,
  goldenToleranceRatio: 0.02,
};

export interface GoldenParamSpec {
  key: string;
  value: number;
  unit?: string;
  toleranceRatio?: number;
}

/**
 * Sourced golden parameters of Chùa Một Cột, taken from `data/chua-mot-cot.json`
 * (only entries whose status is "sourced").
 */
export const CHUA_MOT_COT_GOLDEN_PARAMS: readonly GoldenParamSpec[] = [
  { key: "pillar.diameter", value: 1.2, unit: "m" },
  { key: "pillar.height", value: 4, unit: "m" },
  { key: "pillar.blocks", value: 2, unit: "count" },
  { key: "pavilion.side", value: 3, unit: "m" },
  { key: "pavilion.floorToEave", value: 2.2, unit: "m" },
  { key: "pavilion.columns", value: 8, unit: "count" },
  { key: "struts.count", value: 8, unit: "count" },
  { key: "roof.slopes", value: 4, unit: "count" },
  { key: "roof.cornerCount", value: 4, unit: "count" },
  { key: "steps.count", value: 13, unit: "count" },
  { key: "steps.width", value: 1.4, unit: "m" },
  { key: "pond.side", value: 16, unit: "m" },
];

export interface ResearchEvalInput {
  runId: string;
  mode: ResearchMode;
  monument: string;
  sources: FetchedSourceProof[];
  photos: PhotoProof[];
  claims: ExtractedClaim[];
  contradictions?: Contradiction[];
  plan?: ResearchPlan;
  budget?: Partial<ResearchBudget>;
  tier3Runs?: number;
  totalCostUsd?: number;
  tierMaxUsed?: DiscoveryTier;
  baseDir?: string;
  judgeResult?: JudgeResult;
  llmClient?: ResearchLlmClient;
  goldenParams?: readonly GoldenParamSpec[];
  thresholds?: Partial<EvalThresholds>;
  tracer?: TraceRecorder;
  /** Spatial layout of the monument; falls back to `plan.spatialTopology`. */
  spatialTopology?: SpatialTopology;
  /** WGS-84 coordinate of the monument; falls back to `plan.geo`. */
  geo?: GeoCoordinate;
  /**
   * Enforce G8 even when neither `spatialTopology` nor `geo` is supplied. New research
   * runs pass `true`; legacy bundles without both fields skip the gate.
   */
  requireSpatialAndGeo?: boolean;
}

/** Input accepted by {@link evaluateG8}. */
export interface G8Input {
  spatialTopology?: SpatialTopology;
  geo?: GeoCoordinate;
  requireSpatialAndGeo?: boolean;
}

/** Mainland + archipelagos bounding box (WGS-84) used to validate monument pins. */
export const VIETNAM_GEO_BOUNDS = {
  minLat: 6,
  maxLat: 24,
  minLon: 102,
  maxLon: 118,
} as const;

interface SnapshotInfo {
  sha256?: string;
  text?: string;
  error?: string;
}

const OPEN_LICENSE_PATTERNS: readonly RegExp[] = [
  /^cc0(?:\b|$)/,
  /^cc[- ]?by(?:[- ]?sa)?(?:\s+\d|\s|$)/,
  /^public domain\b/,
  /^pd(?:[- ]|$)/,
];

const EVAL_ROUNDING = 10_000;
const TOLERANCE_EPSILON = 1e-9;

/**
 * Check whether a photo license belongs to the open group (CC0, CC BY, CC BY-SA,
 * Public domain). Non-commercial and no-derivative variants are rejected.
 *
 * @param license - Raw license string from the photo proof.
 * @returns True when the license is open.
 */
export function isOpenPhotoLicense(license: string): boolean {
  const normalized = license.normalize("NFC").trim().toLowerCase();
  return OPEN_LICENSE_PATTERNS.some((pattern) => pattern.test(normalized));
}

/**
 * Evaluate a research bundle against all 8 gates and return a validated report.
 *
 * G5 uses `judgeResult` when provided, otherwise calls `runResearchJudge` with
 * `llmClient`. The whole run is recorded as a `research.eval_gate` tool span plus
 * metrics on the tracer.
 *
 * @param input - Bundle artifacts, budget, golden params and optional judge inputs.
 * @returns A `ResearchEvalReport` validated by `ResearchEvalReportSchema`.
 */
export async function evaluateResearchBundle(
  input: ResearchEvalInput,
): Promise<ResearchEvalReport> {
  const tracer = input.tracer ?? NOOP_TRACER;
  return tracer.withToolSpan(
    "research.eval_gate",
    {
      runId: input.runId,
      monument: input.monument,
      mode: input.mode,
      sources: input.sources.length,
      claims: input.claims.length,
      photos: input.photos.length,
    },
    async () => {
      const report = await buildReport(input, tracer);
      tracer.recordMetrics(metricsFromReport(report));
      return {
        result: report,
        outputText: summarizeReport(report),
        passed: report.ok,
      };
    },
  );
}

async function buildReport(
  input: ResearchEvalInput,
  tracer: TraceRecorder,
): Promise<ResearchEvalReport> {
  const thresholds: EvalThresholds = {
    ...DEFAULT_EVAL_THRESHOLDS,
    ...(input.thresholds ?? {}),
  };
  const budget = ResearchBudgetSchema.parse({
    ...DEFAULT_RESEARCH_BUDGET,
    ...(input.budget ?? {}),
  });
  const baseDir = input.baseDir ?? process.cwd();
  const retained = input.sources.filter((source) => !source.duplicateOf);
  const snapshots = loadSnapshotMap(input.sources, baseDir);
  const judge = await resolveJudgeResult(input, retained, snapshots, tracer);
  const gates: ResearchEvalGateResult[] = [
    evaluateG1(retained, thresholds),
    evaluateG2(retained, input.photos, snapshots, baseDir),
    evaluateG3(input.claims, snapshots, thresholds),
    evaluateG4(input.photos, budget, thresholds),
    evaluateG5(judge.result, judge.error, thresholds),
    evaluateG6(input.claims, input.goldenParams, thresholds),
    evaluateG7(input, budget),
    evaluateG8({
      ...(input.spatialTopology !== undefined
        ? { spatialTopology: input.spatialTopology }
        : input.plan?.spatialTopology !== undefined
          ? { spatialTopology: input.plan.spatialTopology }
          : {}),
      ...(input.geo !== undefined
        ? { geo: input.geo }
        : input.plan?.geo !== undefined
          ? { geo: input.plan.geo }
          : {}),
      ...(input.requireSpatialAndGeo !== undefined
        ? { requireSpatialAndGeo: input.requireSpatialAndGeo }
        : {}),
    }),
  ];
  const judgeError = judge.error;
  return ResearchEvalReportSchema.parse({
    ok: gates.every((gate) => gate.ok),
    mode: input.mode,
    monument: input.monument,
    runId: input.runId,
    citationPrecision: judge.result?.citationPrecision ?? 0,
    criticalSourcedRatio: computeCriticalSourcedRatio(input.claims, input.plan),
    raceScore: judge.result?.raceScore ?? 0,
    totalCostUsd: input.totalCostUsd ?? 0,
    tierMaxUsed: resolveTierMaxUsed(input.sources, input.tierMaxUsed),
    gates,
    judgeSummary: judge.result?.summary ?? judgeError ?? "no judge result",
    recommendations: judge.result?.recommendations ?? [],
    generatedAt: new Date().toISOString(),
  });
}

function evaluateG1(
  sources: readonly FetchedSourceProof[],
  thresholds: EvalThresholds,
): ResearchEvalGateResult {
  const alive = sources.filter((source) => source.httpStatus === 200);
  const dead = sources.filter((source) => source.httpStatus !== 200);
  const enough = sources.length >= thresholds.minSources;
  const ok = enough && dead.length === 0 && sources.length > 0;
  const notes: string[] = [];
  if (!enough) {
    notes.push(`retained sources ${sources.length} < min ${thresholds.minSources}`);
  }
  for (const source of dead) {
    notes.push(`${source.id} returned HTTP ${source.httpStatus}`);
  }
  const detail = ok
    ? `${alive.length}/${sources.length} retained sources returned HTTP 200`
    : `G1 failed: ${notes.join("; ")}`;
  return {
    gate: "G1_url_liveness",
    ok,
    detail,
    score: sources.length === 0 ? 0 : round4(alive.length / sources.length),
    threshold: `100% HTTP 200 and >= ${thresholds.minSources} retained sources`,
    notes,
  };
}

function evaluateG2(
  sources: readonly FetchedSourceProof[],
  photos: readonly PhotoProof[],
  snapshots: ReadonlyMap<string, SnapshotInfo>,
  baseDir: string,
): ResearchEvalGateResult {
  const failures: string[] = [];
  let total = 0;
  for (const source of sources) {
    total += 1;
    const snapshot = snapshots.get(source.id);
    if (!snapshot || snapshot.sha256 === undefined) {
      failures.push(`${source.id}: snapshot unreadable (${snapshot?.error ?? "missing"})`);
      continue;
    }
    if (snapshot.sha256 !== source.sha256.toLowerCase()) {
      failures.push(`${source.id}: snapshot sha256 mismatch`);
    }
  }
  for (const photo of photos) {
    total += 1;
    const failure = verifyPhotoFile(photo, baseDir);
    if (failure) {
      failures.push(failure);
    }
  }
  const ok = total > 0 && failures.length === 0;
  const passed = total - failures.length;
  const detail = ok
    ? `${total}/${total} snapshot and photo files match their declared sha256`
    : `G2 failed: ${failures.join("; ")}`;
  return {
    gate: "G2_proof_integrity",
    ok,
    detail,
    score: total === 0 ? 0 : round4(passed / total),
    threshold: "100% of snapshot and photo files match declared sha256",
    notes: failures,
  };
}

function verifyPhotoFile(photo: PhotoProof, baseDir: string): string | undefined {
  const filePath = resolveInputPath(baseDir, photo.localPath);
  let actual: string;
  try {
    actual = sha256Hex(readFileSync(filePath));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return `${photo.id}: photo unreadable (${message})`;
  }
  if (actual !== photo.sha256.toLowerCase()) {
    return `${photo.id}: photo sha256 mismatch`;
  }
  return undefined;
}

function evaluateG3(
  claims: readonly ExtractedClaim[],
  snapshots: ReadonlyMap<string, SnapshotInfo>,
  thresholds: EvalThresholds,
): ResearchEvalGateResult {
  const sourced = claims.filter((claim) => claim.status === "sourced");
  const threshold = `>= ${thresholds.minQuoteGroundingRatio} of sourced claims grounded`;
  if (sourced.length === 0) {
    return {
      gate: "G3_quote_grounding",
      ok: false,
      detail: "G3 failed: no sourced claims to ground",
      score: 0,
      threshold,
      notes: ["no sourced claims"],
    };
  }
  const ungrounded = sourced
    .filter((claim) => !isQuoteGrounded(claim, snapshots))
    .map((claim) => claim.id);
  const grounded = sourced.length - ungrounded.length;
  const ratio = round4(grounded / sourced.length);
  const ok = ratio >= thresholds.minQuoteGroundingRatio;
  const detail = ok
    ? `${grounded}/${sourced.length} sourced claims grounded (${ratio})`
    : `G3 failed: ${grounded}/${sourced.length} grounded (${ratio}); ungrounded: ${ungrounded.join(", ")}`;
  return {
    gate: "G3_quote_grounding",
    ok,
    detail,
    score: ratio,
    threshold,
    notes: ungrounded,
  };
}

function isQuoteGrounded(
  claim: ExtractedClaim,
  snapshots: ReadonlyMap<string, SnapshotInfo>,
): boolean {
  if (!claim.sourceId || !claim.exactQuote) {
    return false;
  }
  const snapshot = snapshots.get(claim.sourceId);
  if (!snapshot?.text) {
    return false;
  }
  return verifyQuoteInText(claim.exactQuote, snapshot.text);
}

function evaluateG4(
  photos: readonly PhotoProof[],
  budget: ResearchBudget,
  thresholds: EvalThresholds,
): ResearchEvalGateResult {
  const notes: string[] = [];
  const valid: PhotoProof[] = [];
  for (const photo of photos) {
    if (photo.width < budget.minPhotoWidthPx) {
      notes.push(`${photo.id}: width ${photo.width} < ${budget.minPhotoWidthPx}`);
      continue;
    }
    if (!isOpenPhotoLicense(photo.license)) {
      notes.push(`${photo.id}: license "${photo.license}" not open`);
      continue;
    }
    valid.push(photo);
  }
  const angles = new Set(valid.map((photo) => photo.angle));
  const ok = valid.length >= budget.minPhotos && angles.size >= thresholds.minPhotoAngles;
  const detail = ok
    ? `${valid.length} valid photos across ${angles.size} angles`
    : `G4 failed: ${valid.length} valid photos across ${angles.size} angles`;
  return {
    gate: "G4_photo_coverage",
    ok,
    detail,
    score: valid.length,
    threshold: `>= ${budget.minPhotos} photos >= ${budget.minPhotoWidthPx}px with open license across >= ${thresholds.minPhotoAngles} angles`,
    notes,
  };
}

function evaluateG5(
  judge: JudgeResult | undefined,
  error: string | undefined,
  thresholds: EvalThresholds,
): ResearchEvalGateResult {
  const threshold = `>= ${thresholds.minCitationPrecision} citation precision`;
  if (!judge) {
    return {
      gate: "G5_citation_precision",
      ok: false,
      detail: `G5 failed: ${error ?? "no judge result available"}`,
      score: 0,
      threshold,
    };
  }
  const precision = judge.citationPrecision;
  const ok = precision >= thresholds.minCitationPrecision;
  const detail = ok
    ? `citationPrecision=${precision} (${judge.supportedCount}/${judge.evaluatedCount} supported)`
    : `G5 failed: citationPrecision=${precision} (${judge.supportedCount}/${judge.evaluatedCount} supported)`;
  return {
    gate: "G5_citation_precision",
    ok,
    detail,
    score: precision,
    threshold,
    notes: judge.warnings,
  };
}

function evaluateG6(
  claims: readonly ExtractedClaim[],
  goldenParams: readonly GoldenParamSpec[] | undefined,
  thresholds: EvalThresholds,
): ResearchEvalGateResult {
  if (!goldenParams || goldenParams.length === 0) {
    return {
      gate: "G6_golden_recall",
      ok: true,
      skipped: true,
      detail: "no golden benchmark for new monument (skipped)",
      threshold: `>= ${thresholds.minGoldenRecall} golden recall`,
      notes: ["goldenParams not provided"],
    };
  }
  const misses: string[] = [];
  let hits = 0;
  for (const golden of goldenParams) {
    if (matchesGolden(claims, golden, thresholds)) {
      hits += 1;
    } else {
      misses.push(golden.key);
    }
  }
  const recall = round4(hits / goldenParams.length);
  const ok = recall >= thresholds.minGoldenRecall;
  const detail = ok
    ? `golden recall ${hits}/${goldenParams.length} (${recall})`
    : `G6 failed: golden recall ${hits}/${goldenParams.length} (${recall}); missed: ${misses.join(", ")}`;
  return {
    gate: "G6_golden_recall",
    ok,
    detail,
    score: recall,
    threshold: `>= ${thresholds.minGoldenRecall} recall within ${thresholds.goldenToleranceRatio * 100}% tolerance`,
    notes: misses,
  };
}

function matchesGolden(
  claims: readonly ExtractedClaim[],
  golden: GoldenParamSpec,
  thresholds: EvalThresholds,
): boolean {
  const candidates = claims.filter(
    (claim) => claim.paramKey === golden.key && typeof claim.value === "number",
  );
  const sourced = candidates.filter((claim) => claim.status === "sourced");
  const pool = sourced.length > 0 ? sourced : candidates;
  const tolerance = golden.toleranceRatio ?? thresholds.goldenToleranceRatio;
  const maxDelta = Math.abs(golden.value) * tolerance + TOLERANCE_EPSILON;
  return pool.some((claim) => Math.abs((claim.value as number) - golden.value) <= maxDelta);
}

function evaluateG7(
  input: ResearchEvalInput,
  budget: ResearchBudget,
): ResearchEvalGateResult {
  const tier3Runs = input.tier3Runs ?? 0;
  const totalCostUsd = input.totalCostUsd ?? 0;
  const tier3Ok = tier3Runs <= budget.maxTier3Runs;
  const costOk = totalCostUsd <= budget.maxCostUsd;
  const ok = tier3Ok && costOk;
  const detail = ok
    ? `tier3Runs=${tier3Runs}/${budget.maxTier3Runs}, totalCostUsd=${totalCostUsd}/${budget.maxCostUsd}`
    : `G7 failed: tier3Runs=${tier3Runs}/${budget.maxTier3Runs}, totalCostUsd=${totalCostUsd}/${budget.maxCostUsd}`;
  return {
    gate: "G7_cost_guardrail",
    ok,
    detail,
    score: totalCostUsd,
    threshold: `tier3Runs <= ${budget.maxTier3Runs} and totalCostUsd <= ${budget.maxCostUsd}`,
  };
}

function isNonEmptyText(value: string | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function isInsideVietnam(geo: GeoCoordinate): boolean {
  return (
    geo.lat >= VIETNAM_GEO_BOUNDS.minLat &&
    geo.lat <= VIETNAM_GEO_BOUNDS.maxLat &&
    geo.lon >= VIETNAM_GEO_BOUNDS.minLon &&
    geo.lon <= VIETNAM_GEO_BOUNDS.maxLon
  );
}

/**
 * Evaluate G8: spatial topology (entry axis + column layout) and a WGS-84 coordinate
 * inside Vietnam.
 *
 * When neither `spatialTopology` nor `geo` is supplied and `requireSpatialAndGeo` is not
 * true (legacy bundles), the gate passes as skipped. Otherwise it passes only when
 * `entryAxis`, `columnLayout` and a Vietnam-bounded `geo` are all present.
 *
 * @param input - Spatial topology, coordinate and the strict-mode flag.
 * @returns The G8 gate result.
 */
export function evaluateG8(input: G8Input): ResearchEvalGateResult {
  const { spatialTopology, geo, requireSpatialAndGeo = false } = input;
  const threshold =
    "entryAxis, columnLayout and geo inside Vietnam " +
    `(lat ${VIETNAM_GEO_BOUNDS.minLat}..${VIETNAM_GEO_BOUNDS.maxLat}, ` +
    `lon ${VIETNAM_GEO_BOUNDS.minLon}..${VIETNAM_GEO_BOUNDS.maxLon})`;
  if (!requireSpatialAndGeo && spatialTopology === undefined && geo === undefined) {
    return {
      gate: "G8_spatial_topology_and_geo",
      ok: true,
      skipped: true,
      detail:
        "spatialTopology and geo not provided (legacy bundle skipped); " +
        "pass requireSpatialAndGeo: true to enforce",
      threshold,
      notes: ["spatialTopology and geo not provided"],
    };
  }
  const failures: string[] = [];
  if (spatialTopology === undefined) {
    failures.push("spatialTopology missing");
  } else {
    if (!isNonEmptyText(spatialTopology.entryAxis)) {
      failures.push("spatialTopology.entryAxis is empty");
    }
    if (!isNonEmptyText(spatialTopology.columnLayout)) {
      failures.push("spatialTopology.columnLayout is empty");
    }
  }
  if (geo === undefined) {
    failures.push("geo missing");
  } else if (!isInsideVietnam(geo)) {
    failures.push(
      `geo (${geo.lat}, ${geo.lon}) is outside Vietnam bounds ` +
        `(lat ${VIETNAM_GEO_BOUNDS.minLat}..${VIETNAM_GEO_BOUNDS.maxLat}, ` +
        `lon ${VIETNAM_GEO_BOUNDS.minLon}..${VIETNAM_GEO_BOUNDS.maxLon})`,
    );
  }
  const ok = failures.length === 0;
  const passed = Math.max(0, 3 - failures.length);
  return {
    gate: "G8_spatial_topology_and_geo",
    ok,
    detail: ok
      ? `entryAxis="${spatialTopology?.entryAxis}", ` +
        `columnLayout="${spatialTopology?.columnLayout}", ` +
        `geo=(${geo?.lat}, ${geo?.lon})`
      : `G8 failed: ${failures.join("; ")}`,
    score: round4(passed / 3),
    threshold,
    notes: failures,
  };
}

async function resolveJudgeResult(
  input: ResearchEvalInput,
  retained: readonly FetchedSourceProof[],
  snapshots: ReadonlyMap<string, SnapshotInfo>,
  tracer: TraceRecorder,
): Promise<{ result?: JudgeResult; error?: string }> {
  if (input.judgeResult) {
    return { result: input.judgeResult };
  }
  if (!input.llmClient) {
    return { error: "no judgeResult or llmClient provided" };
  }
  const excerpts: SourceExcerpt[] = retained.map((source) => ({
    sourceId: source.id,
    url: source.url,
    title: source.title,
    text: snapshots.get(source.id)?.text ?? "",
  }));
  try {
    const result = await runResearchJudge(
      {
        monument: input.monument,
        claims: input.claims,
        sourceExcerpts: excerpts,
        contradictions: input.contradictions ?? [],
      },
      input.llmClient,
      tracer,
    );
    return { result };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { error: `judge failed: ${message}` };
  }
}

function loadSnapshotMap(
  sources: readonly FetchedSourceProof[],
  baseDir: string,
): Map<string, SnapshotInfo> {
  const map = new Map<string, SnapshotInfo>();
  for (const source of sources) {
    map.set(source.id, readSnapshot(resolveInputPath(baseDir, source.snapshotPath)));
  }
  return map;
}

function readSnapshot(filePath: string): SnapshotInfo {
  try {
    const buffer = readFileSync(filePath);
    return { sha256: sha256Hex(buffer), text: buffer.toString("utf8") };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

function resolveInputPath(baseDir: string, filePath: string): string {
  return isAbsolute(filePath) ? filePath : resolve(baseDir, filePath);
}

function sha256Hex(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

function computeCriticalSourcedRatio(
  claims: readonly ExtractedClaim[],
  plan: ResearchPlan | undefined,
): number {
  const criticalKeys = (plan?.targetParams ?? [])
    .filter((param) => param.critical)
    .map((param) => param.key);
  if (criticalKeys.length > 0) {
    const sourcedKeys = new Set(
      claims
        .filter((claim) => claim.status === "sourced" && claim.paramKey !== undefined)
        .map((claim) => claim.paramKey as string),
    );
    const covered = criticalKeys.filter((key) => sourcedKeys.has(key)).length;
    return round4(covered / criticalKeys.length);
  }
  if (claims.length === 0) {
    return 0;
  }
  const sourced = claims.filter((claim) => claim.status === "sourced").length;
  return round4(sourced / claims.length);
}

function resolveTierMaxUsed(
  sources: readonly FetchedSourceProof[],
  explicit: DiscoveryTier | undefined,
): DiscoveryTier {
  if (explicit !== undefined) {
    return DiscoveryTierSchema.parse(explicit);
  }
  let maxTier: DiscoveryTier = 0;
  for (const source of sources) {
    if (source.discoveryTier > maxTier) {
      maxTier = source.discoveryTier;
    }
  }
  return maxTier;
}

function metricsFromReport(report: ResearchEvalReport): SpanAttributes {
  const metrics: SpanAttributes = {
    "timber.research.eval_ok": report.ok,
    "timber.research.citation_precision": report.citationPrecision,
    "timber.research.critical_sourced_ratio": report.criticalSourcedRatio,
    "timber.research.race_score": report.raceScore,
    "timber.research.total_cost_usd": report.totalCostUsd,
    "timber.research.tier_max_used": report.tierMaxUsed,
  };
  for (const gate of report.gates) {
    metrics[`timber.research.gate.${gate.gate}.ok`] = gate.ok;
  }
  return metrics;
}

function summarizeReport(report: ResearchEvalReport): string {
  const passed = report.gates.filter((gate) => gate.ok).length;
  return `eval ok=${report.ok} gates=${passed}/${report.gates.length} citationPrecision=${report.citationPrecision} raceScore=${report.raceScore}`;
}

function round4(value: number): number {
  return Math.round(value * EVAL_ROUNDING) / EVAL_ROUNDING;
}
