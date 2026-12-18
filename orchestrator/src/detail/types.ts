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
