/**
 * Shared contract for the Timber v3.1 Stage 0 research pipeline (Wave 0).
 *
 * Every Wave 1 worker (router, planner, extractor, eval, judge) imports these schemas and
 * types; nobody edits this file after Wave 0 without agreement from all three workers, so
 * the three branches stay type-compatible.
 */
import { z } from "zod";

export const ResearchModeSchema = z.enum(["fast", "auto", "deep"]);

export type ResearchMode = z.infer<typeof ResearchModeSchema>;

export const SourceAuthorityTierSchema = z.enum(["A", "B", "C"]);

export type SourceAuthorityTier = z.infer<typeof SourceAuthorityTierSchema>;

export const ResearchBudgetSchema = z.object({
  maxTier2Calls: z.number().int().nonnegative().default(12),
  maxTier3Runs: z.number().int().nonnegative().default(1),
  maxCostUsd: z.number().nonnegative().default(2.5),
  minPhotos: z.number().int().nonnegative().default(4),
  minPhotoWidthPx: z.number().int().positive().default(1024),
});

export type ResearchBudget = z.infer<typeof ResearchBudgetSchema>;

export const DEFAULT_RESEARCH_BUDGET: ResearchBudget = ResearchBudgetSchema.parse({});

export const DiscoveryTierSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);

export type DiscoveryTier = z.infer<typeof DiscoveryTierSchema>;

export const FetchedSourceProofSchema = z.object({
  id: z.string().min(1),
  url: z.string().min(1),
  canonicalUrl: z.string().min(1),
  title: z.string(),
  publisher: z.string(),
  lang: z.string(),
  authorityTier: SourceAuthorityTierSchema,
  httpStatus: z.number().int(),
  fetchedAt: z.string(),
  sha256: z.string(),
  byteLength: z.number().int().nonnegative(),
  tokenEstimate: z.number().int().nonnegative(),
  snapshotPath: z.string(),
  discoveryTier: DiscoveryTierSchema,
  discoveryProvider: z.string(),
  duplicateOf: z.string().optional(),
});

export type FetchedSourceProof = z.infer<typeof FetchedSourceProofSchema>;

export const PHOTO_ANGLES = [
  "hero_3_4",
  "front_elevation",
  "roof_detail",
  "material_closeup",
  "context",
] as const;

export type PhotoAngle = (typeof PHOTO_ANGLES)[number];

export const PhotoAngleSchema = z.enum(PHOTO_ANGLES);

export const PhotoProofSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  url: z.string().min(1),
  localPath: z.string(),
  angle: PhotoAngleSchema,
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  mimeType: z.string(),
  license: z.string(),
  author: z.string(),
  sha256: z.string(),
});

export type PhotoProof = z.infer<typeof PhotoProofSchema>;

export const CLAIM_STATUSES = ["sourced", "estimated", "disputed", "unknown"] as const;

export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export const ClaimStatusSchema = z.enum(CLAIM_STATUSES);

export const ExtractedClaimSchema = z.object({
  id: z.string().regex(/^F\d+$/),
  paramKey: z.string().optional(),
  value: z.number().optional(),
  unit: z.string().optional(),
  statementVi: z.string(),
  statementEn: z.string(),
  status: ClaimStatusSchema,
  sourceId: z.string().optional(),
  exactQuote: z.string().optional(),
  rationale: z.string().optional(),
});

export type ExtractedClaim = z.infer<typeof ExtractedClaimSchema>;

export const ContradictionClaimSchema = z.object({
  sourceId: z.string().min(1),
  value: z.string(),
  quote: z.string(),
});

export type ContradictionClaim = z.infer<typeof ContradictionClaimSchema>;

export const ContradictionSchema = z.object({
  topic: z.string(),
  paramKey: z.string().optional(),
  claims: z.array(ContradictionClaimSchema),
  resolution: z.string(),
  resolved: z.boolean(),
});

export type Contradiction = z.infer<typeof ContradictionSchema>;

export const SUB_QUESTION_PRIORITIES = ["critical", "nice_to_have"] as const;

export type SubQuestionPriority = (typeof SUB_QUESTION_PRIORITIES)[number];

export const SubQuestionSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  priority: z.enum(SUB_QUESTION_PRIORITIES),
  expectedType: z.string(),
});

export type SubQuestion = z.infer<typeof SubQuestionSchema>;

export const TargetParamSchema = z.object({
  key: z.string().min(1),
  unit: z.string(),
  description: z.string(),
  critical: z.boolean(),
});

export type TargetParam = z.infer<typeof TargetParamSchema>;

/**
 * Spatial layout of the monument: where the entrance axis runs, how columns are
 * arranged on the plan, which clearance zones must stay empty, and how the roof
 * gable and beams close. Scalar counts alone cannot prevent a pillar blocking a
 * doorway (Chùa Một Cột v4.0 review).
 */
export const SpatialTopologySchema = z.object({
  entryAxis: z.string(),
  columnLayout: z.string(),
  clearanceNotes: z.string(),
  gableClosure: z.string().optional(),
});

export type SpatialTopology = z.infer<typeof SpatialTopologySchema>;

/** WGS-84 geographic coordinate used to place the monument pin on the atlas. */
export const GeoCoordinateSchema = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  sourceId: z.string().optional(),
});

export type GeoCoordinate = z.infer<typeof GeoCoordinateSchema>;

export const ResearchPlanSchema = z.object({
  monument: z.string().min(1),
  nameVi: z.string(),
  nameEn: z.string(),
  buildingTypology: z.string(),
  structuralParts: z.array(z.string()),
  subQuestions: z.array(SubQuestionSchema),
  searchQueries: z.array(z.string()),
  targetParams: z.array(TargetParamSchema),
  spatialTopology: SpatialTopologySchema.optional(),
  geo: GeoCoordinateSchema.optional(),
});

export type ResearchPlan = z.infer<typeof ResearchPlanSchema>;

export const RESEARCH_EVAL_GATE_IDS = [
  "G1_url_liveness",
  "G2_proof_integrity",
  "G3_quote_grounding",
  "G4_photo_coverage",
  "G5_citation_precision",
  "G6_golden_recall",
  "G7_cost_guardrail",
  "G8_spatial_topology_and_geo",
] as const;

export type ResearchEvalGateId = (typeof RESEARCH_EVAL_GATE_IDS)[number];

export const ResearchEvalGateIdSchema = z.enum(RESEARCH_EVAL_GATE_IDS);

export const ResearchEvalGateResultSchema = z.object({
  gate: ResearchEvalGateIdSchema,
  ok: z.boolean(),
  detail: z.string(),
  score: z.number().optional(),
  threshold: z.string().optional(),
  skipped: z.boolean().optional(),
  notes: z.array(z.string()).optional(),
});

export type ResearchEvalGateResult = z.infer<typeof ResearchEvalGateResultSchema>;

export const ResearchEvalReportSchema = z.object({
  ok: z.boolean(),
  mode: ResearchModeSchema,
  monument: z.string().min(1),
  runId: z.string().min(1),
  citationPrecision: z.number().min(0).max(1),
  criticalSourcedRatio: z.number().min(0).max(1),
  raceScore: z.number().min(0).max(10),
  totalCostUsd: z.number().nonnegative(),
  tierMaxUsed: DiscoveryTierSchema,
  gates: z.array(ResearchEvalGateResultSchema),
  judgeSummary: z.string(),
  recommendations: z.array(z.string()),
  generatedAt: z.string().optional(),
});

export type ResearchEvalReport = z.infer<typeof ResearchEvalReportSchema>;

/** One chat message sent to the research LLM (planner, extractor or judge). */
export interface ResearchLlmMessage {
  role: "user" | "assistant";
  content: string;
}

/** Input for a single research LLM completion. */
export interface ResearchLlmRequest {
  system?: string;
  messages: ResearchLlmMessage[];
  maxTokens?: number;
  temperature?: number;
  /**
   * Ask the provider to skip extended thinking. Set by the JSON retry after a reasoning
   * model spent the whole token budget thinking and returned no text.
   */
  disableThinking?: boolean;
}

/** Text result of one research LLM completion. */
export interface ResearchLlmResponse {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
}

/**
 * Narrow LLM boundary shared by the planner, extractor and judge.
 *
 * Production code calls Fireworks Nexus (`auto`); unit tests inject a scripted mock.
 */
export interface ResearchLlmClient {
  complete(request: ResearchLlmRequest): Promise<ResearchLlmResponse>;
}
