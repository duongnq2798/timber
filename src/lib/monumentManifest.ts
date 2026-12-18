import { z } from "zod";
import chuaMotCotManifestJson from "../../data/monuments/chua-mot-cot.manifest.json";
import khueVanCacManifestJson from "../../data/monuments/khue-van-cac.manifest.json";
import thapRuaManifestJson from "../../data/monuments/thap-rua.manifest.json";
import { ALL_PARAM_KEYS, BilingualSchema, MonumentIdSchema } from "@/lib/data/schema";

const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);

/**
 * 3-tier epistemic provenance (Track 5): how a part's geometry is known —
 * measured (`observed_geometry`), inferred from the construction grammar
 * (`architectural_inference`) or synthesized by an AI generator (`ai_detail`).
 */
export const EpistemicSourceTierSchema = z.enum([
  "observed_geometry",
  "architectural_inference",
  "ai_detail",
]);

export type EpistemicSourceTier = z.infer<typeof EpistemicSourceTierSchema>;

export const EPISTEMIC_TIER_ORDER: readonly EpistemicSourceTier[] = [
  "observed_geometry",
  "architectural_inference",
  "ai_detail",
];

/** Extended Matrix paradata codes (US | USVs | USVn). */
export const ExtendedMatrixCodeSchema = z.enum(["US", "USVs", "USVn"]);

export type ExtendedMatrixCode = z.infer<typeof ExtendedMatrixCodeSchema>;

/** CRMdig derivation classes (D11 | D3 | D10). */
export const CrmDigClassSchema = z.enum(["D11", "D3", "D10"]);

export type CrmDigClass = z.infer<typeof CrmDigClassSchema>;

/** Canonical tier → Extended Matrix + CRMdig mapping. */
export const EPISTEMIC_TIER_MATRIX: Readonly<
  Record<EpistemicSourceTier, { extendedMatrix: ExtendedMatrixCode; crmDig: CrmDigClass }>
> = {
  observed_geometry: { extendedMatrix: "US", crmDig: "D11" },
  architectural_inference: { extendedMatrix: "USVs", crmDig: "D3" },
  ai_detail: { extendedMatrix: "USVn", crmDig: "D10" },
};

/** Paradata for one part or detail item: tier, matrix codes, confidence, proof. */
export const EpistemicProvenanceSchema = z
  .strictObject({
    tier: EpistemicSourceTierSchema,
    extendedMatrix: ExtendedMatrixCodeSchema,
    crmDig: CrmDigClassSchema,
    confidence: z.number().min(0).max(1),
    evidencePhotoIds: z.array(z.string().min(1)).default([]),
  })
  .superRefine((provenance, ctx) => {
    const expected = EPISTEMIC_TIER_MATRIX[provenance.tier];
    if (
      provenance.extendedMatrix !== expected.extendedMatrix ||
      provenance.crmDig !== expected.crmDig
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["extendedMatrix"],
        message:
          `tier "${provenance.tier}" must map to ${expected.extendedMatrix}/${expected.crmDig}, ` +
          `got ${provenance.extendedMatrix}/${provenance.crmDig}`,
      });
    }
    if (provenance.tier === "observed_geometry" && provenance.evidencePhotoIds.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["evidencePhotoIds"],
        message: "observed_geometry requires at least one bound evidence photo",
      });
    }
  });

export type EpistemicProvenance = z.infer<typeof EpistemicProvenanceSchema>;

/** Parametric template for a repeated component (one authored geometry). */
export const ParametricTemplateSchema = z.strictObject({
  id: z.string().min(1),
  forkThresholdMm: z.number().positive().default(15),
});

export type ParametricTemplate = z.infer<typeof ParametricTemplateSchema>;

/** One placed instance of a parametric template. */
export const ComponentInstanceSchema = z.strictObject({
  id: z.string().min(1),
  variantId: z.string().min(1).optional(),
  deviationMm: z.number().nonnegative().default(0),
  provenanceOverride: EpistemicProvenanceSchema.optional(),
});

export type ComponentInstance = z.infer<typeof ComponentInstanceSchema>;

/** One ordered part of a monument, with its bilingual copy and explode offset. */
export const MonumentPartSchema = z.strictObject({
  id: z.string().min(1),
  label: BilingualSchema,
  description: BilingualSchema,
  paramKeys: z.array(z.enum(ALL_PARAM_KEYS)),
  extraParamKeys: z.array(z.enum(ALL_PARAM_KEYS)).optional(),
  explodeOffset: Vec3Schema,
  stageId: z.string().min(1),
  /** 3-tier epistemic provenance of this part's CAD geometry. */
  epistemicProvenance: EpistemicProvenanceSchema.optional(),
});

export type MonumentPart = z.infer<typeof MonumentPartSchema>;

/** One ordered assembly stage: timing, parts dropped and bilingual copy. */
export const MonumentStageSchema = z.strictObject({
  id: z.string().min(1),
  seconds: z.number().positive(),
  parts: z.array(z.string().min(1)),
  label: BilingualSchema,
  caption: BilingualSchema,
});

export type MonumentStage = z.infer<typeof MonumentStageSchema>;

export const MonumentFramingModeSchema = z.enum([
  "hero",
  "roof",
  "struts",
  "pillar",
  "fixed",
]);

export type MonumentFramingMode = z.infer<typeof MonumentFramingModeSchema>;

export const MonumentFixedPoseSchema = z.strictObject({
  position: Vec3Schema,
  target: Vec3Schema,
  fov: z.number().positive().optional(),
});

export type MonumentFixedPose = z.infer<typeof MonumentFixedPoseSchema>;

export const MonumentCameraPresetSchema = z
  .strictObject({
    id: z.string().min(1),
    shortcut: z.enum(["1", "2", "3", "4"]),
    partId: z.string().min(1).optional(),
    label: BilingualSchema,
    framingMode: MonumentFramingModeSchema,
    fixedPose: MonumentFixedPoseSchema.optional(),
  })
  .superRefine((preset, ctx) => {
    if (preset.framingMode === "fixed" && preset.fixedPose === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["fixedPose"],
        message: `camera preset "${preset.id}" with framingMode "fixed" needs fixedPose`,
      });
    }
  });

export type MonumentCameraPreset = z.infer<typeof MonumentCameraPresetSchema>;

export const MonumentDecorSchema = z.strictObject({
  enabled: z.boolean(),
  kind: z.enum(["chua-mot-cot-lotus-shrine", "none"]).optional(),
});

export type MonumentDecor = z.infer<typeof MonumentDecorSchema>;

const MonumentAssemblySchema = z.strictObject({
  durationS: z.number().positive(),
  dropHeightM: z.number().nonnegative(),
  dropFraction: z.number().positive().max(1),
  stages: z.array(MonumentStageSchema).min(1),
});

export type MonumentAssembly = z.infer<typeof MonumentAssemblySchema>;

interface CameraPresetLabelSource {
  parts: readonly Pick<MonumentPart, "id" | "label">[];
  cameraPresets: readonly Pick<MonumentCameraPreset, "id" | "partId" | "label">[];
}

/**
 * Enforce the Camera Preset Part-Name Rule: `hero` is always
 * `{ vi: "Toàn cảnh", en: "Overview" }`, and every other preset must point at
 * an existing part with labels copied verbatim from that part.
 */
function checkCameraPresetLabels(
  manifest: CameraPresetLabelSource,
  ctx: z.RefinementCtx,
): void {
  for (const preset of manifest.cameraPresets) {
    if (preset.id === "hero") {
      if (preset.label.vi !== "Toàn cảnh" || preset.label.en !== "Overview") {
        ctx.addIssue({
          code: "custom",
          path: ["cameraPresets"],
          message: `camera preset "hero" must be labelled { vi: "Toàn cảnh", en: "Overview" }`,
        });
      }
      continue;
    }
    if (preset.partId === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["cameraPresets"],
        message: `camera preset "${preset.id}" needs a partId referencing a manifest part`,
      });
      continue;
    }
    const part = manifest.parts.find((candidate) => candidate.id === preset.partId);
    if (part === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["cameraPresets"],
        message: `camera preset "${preset.id}" refers to unknown part "${preset.partId}"`,
      });
      continue;
    }
    if (preset.label.vi !== part.label.vi || preset.label.en !== part.label.en) {
      ctx.addIssue({
        code: "custom",
        path: ["cameraPresets"],
        message:
          `camera preset "${preset.id}" label must match part "${part.id}" label ` +
          `({ vi: "${part.label.vi}", en: "${part.label.en}" })`,
      });
    }
  }
}

/** Full per-monument manifest: parts, build assembly, camera presets and decor. */
export const MonumentManifestSchema = z
  .strictObject({
    id: MonumentIdSchema,
    parts: z.array(MonumentPartSchema).min(1),
    assembly: MonumentAssemblySchema,
    cameraPresets: z.array(MonumentCameraPresetSchema).min(1),
    decor: MonumentDecorSchema,
  })
  .superRefine((manifest, ctx) => {
    const partIds = new Set<string>();
    for (const part of manifest.parts) {
      if (partIds.has(part.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["parts"],
          message: `duplicate part id "${part.id}"`,
        });
      }
      partIds.add(part.id);
    }

    const stageIds = new Set<string>();
    for (const stage of manifest.assembly.stages) {
      if (stageIds.has(stage.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["assembly", "stages"],
          message: `duplicate stage id "${stage.id}"`,
        });
      }
      stageIds.add(stage.id);
      for (const partId of stage.parts) {
        if (!partIds.has(partId)) {
          ctx.addIssue({
            code: "custom",
            path: ["assembly", "stages"],
            message: `stage "${stage.id}" lists unknown part "${partId}"`,
          });
        }
      }
    }

    for (const part of manifest.parts) {
      const stage = manifest.assembly.stages.find(
        (candidate) => candidate.id === part.stageId,
      );
      if (stage === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["parts"],
          message: `part "${part.id}" refers to unknown stage "${part.stageId}"`,
        });
        continue;
      }
      if (!stage.parts.includes(part.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["parts"],
          message: `part "${part.id}" is not listed in stage "${part.stageId}"`,
        });
      }
    }

    for (const stage of manifest.assembly.stages) {
      for (const partId of stage.parts) {
        const part = manifest.parts.find((candidate) => candidate.id === partId);
        if (part !== undefined && part.stageId !== stage.id) {
          ctx.addIssue({
            code: "custom",
            path: ["assembly", "stages"],
            message: `part "${partId}" belongs to stage "${part.stageId}", not "${stage.id}"`,
          });
        }
      }
    }

    const presetIds = new Set<string>();
    const shortcuts = new Set<string>();
    for (const preset of manifest.cameraPresets) {
      if (presetIds.has(preset.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["cameraPresets"],
          message: `duplicate camera preset id "${preset.id}"`,
        });
      }
      presetIds.add(preset.id);
      if (shortcuts.has(preset.shortcut)) {
        ctx.addIssue({
          code: "custom",
          path: ["cameraPresets"],
          message: `duplicate camera preset shortcut "${preset.shortcut}"`,
        });
      }
      shortcuts.add(preset.shortcut);
    }

    checkCameraPresetLabels(manifest, ctx);
  });

export type MonumentManifest = z.infer<typeof MonumentManifestSchema>;

/**
 * Raw manifest files keyed by monument id. Wave 2 adds a monument by importing
 * its `data/monuments/<id>.manifest.json` and listing it here.
 */
const RAW_MANIFESTS: Readonly<Record<string, unknown>> = {
  "chua-mot-cot": chuaMotCotManifestJson,
  "khue-van-cac": khueVanCacManifestJson,
  "thap-rua": thapRuaManifestJson,
};

const manifestCache = new Map<string, MonumentManifest>();

/**
 * Validate a raw manifest against `MonumentManifestSchema` and register it so
 * `getMonumentManifest` can serve it by id.
 */
export function registerMonumentManifest(raw: unknown): MonumentManifest {
  const manifest = MonumentManifestSchema.parse(raw);
  manifestCache.set(manifest.id, manifest);
  return manifest;
}

/** Return the validated manifest for `id`; throws a clear error when unknown. */
export function getMonumentManifest(id: string): MonumentManifest {
  const cached = manifestCache.get(id);
  if (cached !== undefined) {
    return cached;
  }
  const raw = RAW_MANIFESTS[id];
  if (raw === undefined) {
    const known = Object.keys(RAW_MANIFESTS).join(", ");
    throw new Error(`Unknown monument manifest "${id}"; known manifests: ${known}`);
  }
  return registerMonumentManifest(raw);
}
