import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

/** The seven semantic material slots shared with the Chùa Một Cột Sculta GLBs. */
export const SEMANTIC_MATERIAL_IDS = [
  "lim_wood",
  "lime_plaster",
  "terracotta_tile",
  "limestone",
  "glazed_green",
  "brick_tread",
  "pond_water",
] as const;

/** Additional heritage slot: deep aged red lacquer timber (Khuê Văn Các). */
export const LACQUER_RED_ID = "lacquer_red" as const;

/** Every semantic material slot any monument may declare. */
export const ALL_SEMANTIC_MATERIAL_IDS = [
  ...SEMANTIC_MATERIAL_IDS,
  LACQUER_RED_ID,
] as const;

export const SemanticMaterialIdSchema = z.enum(ALL_SEMANTIC_MATERIAL_IDS);
export type SemanticMaterialId = z.infer<typeof SemanticMaterialIdSchema>;

/** Semantic slots each known monument must declare in its materials.yaml. */
export const MONUMENT_REQUIRED_MATERIAL_IDS: Record<
  string,
  readonly SemanticMaterialId[]
> = {
  "chua-mot-cot": SEMANTIC_MATERIAL_IDS,
  "khue-van-cac": [
    "lacquer_red",
    "lime_plaster",
    "terracotta_tile",
    "limestone",
    "brick_tread",
    "lim_wood",
  ],
};

/** Required semantic slots of one monument (all slots for unknown monuments). */
export function requiredMaterialIds(
  monument: string,
): readonly SemanticMaterialId[] {
  return MONUMENT_REQUIRED_MATERIAL_IDS[monument] ?? ALL_SEMANTIC_MATERIAL_IDS;
}

/** CIE Lab (D65): L in [0, 100], a and b in [-128, 127]. */
export const LabSchema = z.tuple([
  z.number().min(0).max(100),
  z.number().min(-128).max(127),
  z.number().min(-128).max(127),
]);
export type LabTuple = z.infer<typeof LabSchema>;

export const MaterialSourceSchema = z
  .strictObject({
    kind: z.enum(["polyhaven", "photo-crop", "procedural"]),
    assetId: z.string().min(1).optional(),
    refCrop: z.string().min(1).optional(),
    note: z.string().min(1).optional(),
  })
  .superRefine((source, ctx) => {
    if (source.kind === "polyhaven" && source.assetId === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["assetId"],
        message: "polyhaven source requires an assetId",
      });
    }
    if (source.kind === "photo-crop" && source.refCrop === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["refCrop"],
        message: "photo-crop source requires a refCrop file name",
      });
    }
  });

export const MaterialSpecSchema = z
  .strictObject({
    id: SemanticMaterialIdSchema,
    label: z.string().min(1),
    source: MaterialSourceSchema,
    tileSizeM: z.number().positive(),
    resolution: z.union([z.literal(512), z.literal(1024)]),
    tileable: z.boolean(),
    antiTiling: z.boolean(),
    roughnessRange: z.tuple([
      z.number().min(0).max(1),
      z.number().min(0).max(1),
    ]),
    metalness: z.number().min(0).max(1),
    maxDeltaE: z.number().positive(),
    targetLab: LabSchema.optional(),
  })
  .superRefine((material, ctx) => {
    const [low, high] = material.roughnessRange;
    if (low >= high) {
      ctx.addIssue({
        code: "custom",
        path: ["roughnessRange"],
        message: "roughnessRange minimum must be lower than maximum",
      });
    }
  });

export type MaterialSpec = z.infer<typeof MaterialSpecSchema>;

function validateMaterialIds(
  ids: readonly string[],
  required: readonly string[],
  ctx: z.RefinementCtx,
): void {
  for (const id of required) {
    if (!ids.includes(id)) {
      ctx.addIssue({
        code: "custom",
        path: ["materials"],
        message: `missing semantic material "${id}"`,
      });
    }
  }
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) {
      ctx.addIssue({
        code: "custom",
        path: ["materials"],
        message: `duplicate semantic material "${id}"`,
      });
    }
    seen.add(id);
  }
}

export const MaterialsManifestSchema = z
  .strictObject({
    monument: z.string().min(1),
    materials: z.array(MaterialSpecSchema).min(1),
  })
  .superRefine((manifest, ctx) => {
    validateMaterialIds(
      manifest.materials.map((material) => material.id),
      requiredMaterialIds(manifest.monument),
      ctx,
    );
  });

export type MaterialsManifest = z.infer<typeof MaterialsManifestSchema>;

export const GATE_IDS = [
  "albedo_luminance",
  "seamless_tiling",
  "physical_roughness",
  "normal_opengl",
  "color_delta_e",
  "pot_budget",
] as const;

export const GateIdSchema = z.enum(GATE_IDS);
export type GateId = z.infer<typeof GateIdSchema>;

export const MetricValueSchema = z.union([
  z.number(),
  z.string(),
  z.boolean(),
]);

export const GateResultSchema = z.strictObject({
  gate: GateIdSchema,
  ok: z.boolean(),
  metrics: z.record(z.string(), MetricValueSchema),
  message: z.string(),
});

export type GateResult = z.infer<typeof GateResultSchema>;

export const MaterialEvalSchema = z.strictObject({
  id: SemanticMaterialIdSchema,
  ok: z.boolean(),
  gates: z.array(GateResultSchema),
});

export type MaterialEval = z.infer<typeof MaterialEvalSchema>;

export const EvalReportSchema = z
  .strictObject({
    monument: z.string().min(1),
    generatedAt: z.string().min(1),
    ok: z.boolean(),
    totalMapBytes: z.number().int().nonnegative(),
    maxBudgetBytes: z.number().int().positive(),
    materials: z.array(MaterialEvalSchema).min(1),
  })
  .superRefine((report, ctx) => {
    validateMaterialIds(
      report.materials.map((material) => material.id),
      [],
      ctx,
    );
  });

export type EvalReport = z.infer<typeof EvalReportSchema>;

export const TextureManifestEntrySchema = z.strictObject({
  id: SemanticMaterialIdSchema,
  tileSizeM: z.number().positive(),
  resolution: z.number().int().positive(),
  tileable: z.boolean(),
  antiTiling: z.boolean(),
  roughnessRange: z.tuple([z.number().min(0), z.number().max(1)]),
  metalness: z.number().min(0).max(1),
  maps: z.strictObject({
    albedo: z.string().min(1),
    normal: z.string().min(1),
    orm: z.string().min(1),
  }),
  credits: z.string().optional(),
});

export type TextureManifestEntry = z.infer<typeof TextureManifestEntrySchema>;

export const TextureManifestSchema = z
  .strictObject({
    monument: z.string().min(1),
    generatedAt: z.string().min(1),
    materials: z.array(TextureManifestEntrySchema).min(1),
  })
  .superRefine((manifest, ctx) => {
    validateMaterialIds(
      manifest.materials.map((material) => material.id),
      [],
      ctx,
    );
  });

export type TextureManifest = z.infer<typeof TextureManifestSchema>;

/** Parse and validate a materials.yaml manifest from disk. */
export function loadMaterialsManifest(filePath: string): MaterialsManifest {
  const raw = readFileSync(filePath, "utf8");
  return parseMaterialsManifest(raw, filePath);
}

/** Parse and validate a materials.yaml manifest from a string. */
export function parseMaterialsManifest(
  raw: string,
  source = "materials.yaml",
): MaterialsManifest {
  let decoded: unknown;
  try {
    decoded = parseYaml(raw);
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid YAML in ${source}: ${reason}`);
  }
  const parsed = MaterialsManifestSchema.safeParse(decoded);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid materials manifest ${source}: ${issues}`);
  }
  return parsed.data;
}
