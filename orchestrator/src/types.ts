/**
 * Shared contract for the Timber v3.0 orchestrator harness (Wave 0).
 *
 * Every Wave 1 worker imports these types and schemas; nobody edits this file after Wave 0
 * without agreement from all three workers, so the three branches stay type-compatible.
 */
import { z } from "zod";
import { CadRebuildRequestSchema, EscalationRecordSchema } from "./escalation.js";

export const STAGE_ORDER = [
  "research",
  "init",
  "extract",
  "cad",
  "silhouette_gate",
  "texture",
  "sculpts",
  "detail",
  "vlm_review",
  "verify",
] as const;

export type StageName = (typeof STAGE_ORDER)[number];

export const StageNameSchema = z.enum(STAGE_ORDER);

export const STAGE_STATUSES = [
  "pending",
  "running",
  "passed",
  "failed",
  "skipped",
  "awaiting_approval",
] as const;

export type StageStatus = (typeof STAGE_STATUSES)[number];

export const StageStatusSchema = z.enum(STAGE_STATUSES);

export const BudgetConfigSchema = z.object({
  maxCadTurns: z.number().int().positive().default(10),
  maxVlmRounds: z.number().int().positive().default(3),
  maxMeshyCredits: z.number().nonnegative().default(100),
  maxNanoBananaCalls: z.number().int().nonnegative().default(6),
  maxDetailCostUsd: z.number().nonnegative().default(0.6),
  maxStageDurationMs: z.number().int().positive().default(600_000),
  maxEscalationsPerRun: z.number().int().nonnegative().default(3),
  maxStage3RebuildsPerRun: z.number().int().nonnegative().default(2),
  maxStage3RebuildsPerPart: z.number().int().nonnegative().default(1),
  maxStage5RetexturesPerRun: z.number().int().nonnegative().default(2),
});

export type BudgetConfig = z.infer<typeof BudgetConfigSchema>;

export const DEFAULT_BUDGET: BudgetConfig = BudgetConfigSchema.parse({});

/**
 * Build a budget from the defaults with optional overrides.
 *
 * @param overrides - Partial budget values that win over the defaults.
 * @returns A validated budget config.
 */
export function createBudget(overrides: Partial<BudgetConfig> = {}): BudgetConfig {
  return BudgetConfigSchema.parse({ ...DEFAULT_BUDGET, ...overrides });
}

export const StageRecordSchema = z.object({
  stage: StageNameSchema,
  status: StageStatusSchema,
  startedAt: z.string().optional(),
  finishedAt: z.string().optional(),
  durationMs: z.number().nonnegative().optional(),
  attempts: z.number().int().nonnegative(),
  summary: z.string().optional(),
  artifacts: z.array(z.string()).optional(),
  error: z.string().optional(),
});

export type StageRecord = z.infer<typeof StageRecordSchema>;

export const StagesSchema = z.object({
  research: StageRecordSchema,
  init: StageRecordSchema,
  extract: StageRecordSchema,
  cad: StageRecordSchema,
  silhouette_gate: StageRecordSchema.default({
    stage: "silhouette_gate",
    status: "pending",
    attempts: 0,
  }),
  texture: StageRecordSchema,
  sculpts: StageRecordSchema,
  detail: StageRecordSchema.default({ stage: "detail", status: "pending", attempts: 0 }),
  vlm_review: StageRecordSchema,
  verify: StageRecordSchema,
});

export type StagesRecord = z.infer<typeof StagesSchema>;

/**
 * Create the initial pending stage map for a fresh run.
 *
 * @returns One pending StageRecord per stage in STAGE_ORDER.
 */
export function createInitialStages(): StagesRecord {
  return {
    research: { stage: "research", status: "pending", attempts: 0 },
    init: { stage: "init", status: "pending", attempts: 0 },
    extract: { stage: "extract", status: "pending", attempts: 0 },
    cad: { stage: "cad", status: "pending", attempts: 0 },
    silhouette_gate: { stage: "silhouette_gate", status: "pending", attempts: 0 },
    texture: { stage: "texture", status: "pending", attempts: 0 },
    sculpts: { stage: "sculpts", status: "pending", attempts: 0 },
    detail: { stage: "detail", status: "pending", attempts: 0 },
    vlm_review: { stage: "vlm_review", status: "pending", attempts: 0 },
    verify: { stage: "verify", status: "pending", attempts: 0 },
  };
}

export const RUN_STATUSES = [
  "running",
  "passed",
  "failed",
  "awaiting_approval",
  "rolled_back",
] as const;

export type RunStatus = (typeof RUN_STATUSES)[number];

export const RunStatusSchema = z.enum(RUN_STATUSES);

export const RunMetricsSchema = z.object({
  totalInputTokens: z.number().int().nonnegative().default(0),
  totalOutputTokens: z.number().int().nonnegative().default(0),
  totalToolCalls: z.number().int().nonnegative().default(0),
  meshyCreditsSpent: z.number().nonnegative().default(0),
  nanoBananaCalls: z.number().int().nonnegative().default(0),
  detailCostUsd: z.number().nonnegative().default(0),
  vlmRounds: z.number().int().nonnegative().default(0),
});

export type RunMetrics = z.infer<typeof RunMetricsSchema>;

export const RunStateSchema = z.object({
  schemaVersion: z.literal(1),
  runId: z.string().min(1),
  monument: z.string().min(1),
  sandboxPath: z.string().min(1),
  branchName: z.string().optional(),
  status: RunStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  budget: BudgetConfigSchema,
  stages: StagesSchema,
  metrics: RunMetricsSchema,
  detailApproved: z.boolean().default(false),
  /** v5.0 closed-loop escalation counters and history. */
  escalationsTriggered: z.number().int().nonnegative().default(0),
  stage3Rebuilds: z.number().int().nonnegative().default(0),
  stage5Retextures: z.number().int().nonnegative().default(0),
  escalations: z.array(EscalationRecordSchema).default([]),
  activeCadRebuild: CadRebuildRequestSchema.optional(),
});

export type RunState = z.infer<typeof RunStateSchema>;

export const FEEDBACK_MODES = ["v1_raw", "v2_compact", "v3_anchored"] as const;

export type FeedbackMode = (typeof FEEDBACK_MODES)[number];

export const FeedbackModeSchema = z.enum(FEEDBACK_MODES);

export const LintDatumSchema = z.object({
  name: z.string(),
  declared: z.number(),
  expected: z.number(),
  tolerance: z.number(),
  ok: z.boolean(),
});

export type LintDatum = z.infer<typeof LintDatumSchema>;

export const LintDimensionSchema = z.object({
  name: z.string(),
  expected: z.number(),
  actual: z.number(),
  tolerance: z.number(),
  ok: z.boolean(),
});

export type LintDimension = z.infer<typeof LintDimensionSchema>;

export const PartLintSchema = z.object({
  watertight: z.boolean(),
  nonManifoldEdges: z.number().int(),
  boundaryEdges: z.number().int(),
  components: z.number().int(),
  verts: z.number().int(),
  tris: z.number().int(),
  size: z.tuple([z.number(), z.number(), z.number()]),
  bboxMin: z.tuple([z.number(), z.number(), z.number()]),
  bboxMax: z.tuple([z.number(), z.number(), z.number()]),
});

export type PartLint = z.infer<typeof PartLintSchema>;

export const ContactEdgeSchema = z.object({
  a: z.string(),
  b: z.string(),
  kind: z.string().nullable(),
  ok: z.boolean(),
});

export type ContactEdge = z.infer<typeof ContactEdgeSchema>;

export const ContactGraphSummarySchema = z.object({
  required: z.array(ContactEdgeSchema),
  forbidden: z.array(ContactEdgeSchema),
  intersecting: z.array(ContactEdgeSchema),
  nearGaps: z.array(ContactEdgeSchema),
  connectivity: z.object({
    connected: z.boolean(),
    reached: z.array(z.string()),
    missing: z.array(z.string()),
  }),
  ok: z.boolean(),
});

export type ContactGraphSummary = z.infer<typeof ContactGraphSummarySchema>;

export const LintFindingSchema = z.object({
  code: z.string(),
  message: z.string(),
  part: z.string().optional(),
  severity: z.string(),
});

export type LintFinding = z.infer<typeof LintFindingSchema>;

export const LintBudgetSchema = z.record(z.string(), z.unknown());

export type LintBudget = z.infer<typeof LintBudgetSchema>;

export const LintReportSummarySchema = z.object({
  monument: z.string().optional(),
  ok: z.boolean(),
  datums: z.array(LintDatumSchema),
  contactGraph: ContactGraphSummarySchema,
  strict: z.object({
    ok: z.boolean().optional(),
    parts: z.record(z.string(), PartLintSchema),
  }),
  dimensions: z.array(LintDimensionSchema),
  lint: z
    .object({
      ok: z.boolean(),
      findings: z.array(LintFindingSchema).optional(),
    })
    .optional(),
  budget: LintBudgetSchema.optional(),
  files: z.array(z.object({ path: z.string(), bytes: z.number().int() })).optional(),
  totalGlbBytes: z.number().int().optional(),
  maxGlbBytes: z.number().int().optional(),
});

export type LintReportSummary = z.infer<typeof LintReportSummarySchema>;

export const VLM_SEVERITIES = ["blocker", "major", "minor"] as const;

export type VlmSeverity = (typeof VLM_SEVERITIES)[number];

export const VlmDefectSchema = z.object({
  part: z.string(),
  severity: z.enum(VLM_SEVERITIES),
  issue: z.string(),
  fix: z.string(),
});

export type VlmDefect = z.infer<typeof VlmDefectSchema>;

export const VlmCritiqueResultSchema = z.object({
  pass: z.boolean(),
  score: z.number().min(0).max(10),
  summary: z.string(),
  defects: z.array(VlmDefectSchema),
});

export type VlmCritiqueResult = z.infer<typeof VlmCritiqueResultSchema>;

export interface RunSpanMeta {
  runId: string;
  monument: string;
  mode: string;
}

export type SpanAttributes = Record<string, string | number | boolean>;

export interface ToolSpanOutcome<T> {
  result: T;
  outputText?: string;
  passed?: boolean;
  isError?: boolean;
}

/**
 * Tracing boundary shared by the runner and the loops. Implemented by Sentry/OTel in
 * tracing.ts and replaced by NOOP_TRACER in unit tests or when SENTRY_DSN is unset.
 */
export interface TraceRecorder {
  withRunSpan<T>(meta: RunSpanMeta, fn: () => Promise<T>): Promise<T>;
  withStageSpan<T>(
    stage: StageName,
    attrs: SpanAttributes,
    fn: () => Promise<T>,
  ): Promise<T>;
  withToolSpan<T>(
    toolName: string,
    input: Record<string, unknown>,
    fn: () => Promise<ToolSpanOutcome<T>>,
  ): Promise<T>;
  recordMetrics(attrs: SpanAttributes): void;
  captureError(err: unknown, context?: Record<string, unknown>): void;
  flush(timeoutMs?: number): Promise<boolean>;
}

/**
 * No-op tracer for unit tests and offline runs.
 */
export const NOOP_TRACER: TraceRecorder = {
  async withRunSpan<T>(_meta: RunSpanMeta, fn: () => Promise<T>): Promise<T> {
    return fn();
  },
  async withStageSpan<T>(
    _stage: StageName,
    _attrs: SpanAttributes,
    fn: () => Promise<T>,
  ): Promise<T> {
    return fn();
  },
  async withToolSpan<T>(
    _toolName: string,
    _input: Record<string, unknown>,
    fn: () => Promise<ToolSpanOutcome<T>>,
  ): Promise<T> {
    const outcome = await fn();
    return outcome.result;
  },
  recordMetrics(_attrs: SpanAttributes): void {},
  captureError(_err: unknown, _context?: Record<string, unknown>): void {},
  async flush(_timeoutMs?: number): Promise<boolean> {
    return true;
  },
};
