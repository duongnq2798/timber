/**
 * Shared contract for the Timber v4.2 Stage 6.5 (`component-detail`) pipeline.
 *
 * Stage 6.5 compares one Stage 5 rendered component against Stage 0 reference photos
 * and classifies every missing craft detail into one of three GPU-safe tiers.
 */
import { z } from "zod";
import { ComponentAuditRecordSchema } from "./checklist.js";

export const DetailTierSchema = z.enum(["plaque_decal", "modular_relief", "hero_sculpt"]);

export type DetailTier = z.infer<typeof DetailTierSchema>;

/**
 * 3-tier epistemic provenance (Track 5): how each piece of geometry is known.
 *
 * - `observed_geometry`: measured/photographed directly (bound photo proof).
 * - `architectural_inference`: inferred from symmetry, typology or the
 *   monument's documented construction grammar.
 * - `ai_detail`: synthesized by an AI generator (Meshy sculpt, Nano Banana
 *   relief); never allowed on Hán-Nôm `plaque_decal` typography.
 */
export const EpistemicSourceTierSchema = z.enum([
  "observed_geometry",
  "architectural_inference",
  "ai_detail",
]);

export type EpistemicSourceTier = z.infer<typeof EpistemicSourceTierSchema>;

/** Extended Matrix paradata codes (US | USVs | USVn). */
export const ExtendedMatrixCodeSchema = z.enum(["US", "USVs", "USVn"]);

/** CRMdig derivation classes (D11 | D3 | D10). */
export const CrmDigClassSchema = z.enum(["D11", "D3", "D10"]);

/** Canonical tier → Extended Matrix + CRMdig mapping enforced by gate D7. */
export const EPISTEMIC_TIER_MATRIX: Readonly<
  Record<EpistemicSourceTier, { extendedMatrix: "US" | "USVs" | "USVn"; crmDig: "D11" | "D3" | "D10" }>
> = {
  observed_geometry: { extendedMatrix: "US", crmDig: "D11" },
  architectural_inference: { extendedMatrix: "USVs", crmDig: "D3" },
  ai_detail: { extendedMatrix: "USVn", crmDig: "D10" },
};

/** Paradata attached to one detail item or part. */
export const EpistemicProvenanceSchema = z.strictObject({
  tier: EpistemicSourceTierSchema,
  extendedMatrix: ExtendedMatrixCodeSchema,
  crmDig: CrmDigClassSchema,
  confidence: z.number().min(0).max(1),
  /** Photo ids that prove an `observed_geometry` claim. */
  evidencePhotoIds: z.array(z.string().min(1)).default([]),
});

export type EpistemicProvenance = z.infer<typeof EpistemicProvenanceSchema>;

/**
 * Parametric template for a repeated component: one authored geometry, many
 * placed instances with measured per-instance deviation.
 */
export const ParametricTemplateSchema = z.strictObject({
  id: z.string().min(1),
  /** Deviation (mm) beyond which an instance forks into its own variant. */
  forkThresholdMm: z.number().positive().default(15),
});

export type ParametricTemplate = z.infer<typeof ParametricTemplateSchema>;

/** One placed instance of a parametric template. */
export const ComponentInstanceSchema = z.strictObject({
  id: z.string().min(1),
  /** Variant fork id; required once deviationMm exceeds forkThresholdMm. */
  variantId: z.string().min(1).optional(),
  deviationMm: z.number().nonnegative().default(0),
  /** Per-instance epistemic tier (e.g. symmetry-inferred side faces). */
  provenanceOverride: EpistemicProvenanceSchema.optional(),
});

export type ComponentInstance = z.infer<typeof ComponentInstanceSchema>;

export const ComponentDetailSpecSchema = z.object({
  id: z.string().min(1),
  partId: z.string().min(1),
  titleVi: z.string().min(1),
  titleEn: z.string().min(1),
  missingFromRef: z.string().min(1),
  tier: DetailTierSchema,
  referencePhotoIds: z.array(z.string().min(1)).min(1),
  instanceCount: z.number().int().positive(),
  instanced: z.boolean(),
  castShadow: z.boolean(),
  estimatedTriangles: z.number().int().nonnegative(),
  targetFaceNotes: z.string(),
});

export type ComponentDetailSpec = z.infer<typeof ComponentDetailSpecSchema>;

export const DetailPlanSchema = z.object({
  monument: z.string().min(1),
  stage: z.literal("component_detail"),
  generatedAt: z.string().min(1),
  components: z.array(ComponentDetailSpecSchema),
});

export type DetailPlan = z.infer<typeof DetailPlanSchema>;

export const DetailManifestItemSchema = ComponentDetailSpecSchema.extend({
  textures: z.array(z.string().min(1)).default([]),
  modelPath: z.string().min(1).optional(),
  triangles: z.number().int().nonnegative(),
  verifiedAgainstRef: z.boolean(),
  /** 3-tier epistemic provenance (validated by gate D7). */
  epistemicProvenance: EpistemicProvenanceSchema.optional(),
  /** Repeated-component template + instances (validated by gate D8). */
  template: ParametricTemplateSchema.optional(),
  instances: z.array(ComponentInstanceSchema).optional(),
});

export type DetailManifestItem = z.infer<typeof DetailManifestItemSchema>;

export const DetailManifestSchema = z.object({
  monument: z.string().min(1),
  version: z.string().min(1),
  finishTab: z.literal("heritage"),
  maxAddedTriangles: z.number().int().positive().default(25000),
  items: z.array(DetailManifestItemSchema),
  componentCoverage: z.array(ComponentAuditRecordSchema).optional(),
});

export type DetailManifest = z.infer<typeof DetailManifestSchema>;
