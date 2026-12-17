import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { SemanticMaterialIdSchema } from "./schema";

/** Default hard cap on every normalized sculpt GLB (500 KB). */
export const DEFAULT_MAX_OUTPUT_BYTES = 512000;
/** Default size above which meshoptimizer simplification kicks in (450 KB). */
export const DEFAULT_SIMPLIFY_TRIGGER_BYTES = 460800;

const SlugSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
  message: "must be a lowercase kebab-case slug",
});

export const MeshyConfigSchema = z.strictObject({
  mode: z.enum(["image-to-3d", "text-to-3d"]),
  imagePath: z.string().min(1).optional(),
  prompt: z.string().min(1).optional(),
  aiModel: z.string().min(1).default("latest"),
  shouldRemesh: z.boolean().default(true),
  shouldTexture: z.boolean().default(false),
  targetPolycount: z.number().int().positive().default(30000),
  topology: z.enum(["triangle", "quad"]).default("triangle"),
});

export type MeshyConfig = z.infer<typeof MeshyConfigSchema>;

export const RidgePlacementSchema = z.strictObject({
  kind: z.literal("ridge"),
  targetLengthM: z.number().positive(),
  minYM: z.number(),
});

export const CornerSignSchema = z.strictObject({
  sx: z.number(),
  sz: z.number(),
});

export const CornersPlacementSchema = z.strictObject({
  kind: z.literal("corners"),
  targetHeightM: z.number().positive(),
  cornerCentreM: z.number(),
  baseYM: z.number(),
  corners: z.array(CornerSignSchema).min(1),
});

export const AnchorPlacementSchema = z.strictObject({
  kind: z.literal("anchor"),
  targetHeightM: z.number().positive(),
  position: z.tuple([z.number(), z.number(), z.number()]),
  rotationYDeg: z.number().optional(),
});

export const PlacementSchema = z.discriminatedUnion("kind", [
  RidgePlacementSchema,
  CornersPlacementSchema,
  AnchorPlacementSchema,
]);

export type Placement = z.infer<typeof PlacementSchema>;
export type RidgePlacement = z.infer<typeof RidgePlacementSchema>;
export type CornersPlacement = z.infer<typeof CornersPlacementSchema>;
export type AnchorPlacement = z.infer<typeof AnchorPlacementSchema>;

export const SculptEntrySchema = z
  .strictObject({
    id: z.string().min(1),
    sourceFile: z.string().min(1),
    material: SemanticMaterialIdSchema,
    simplifyTargetTris: z.number().int().positive().nullable(),
    meshy: MeshyConfigSchema,
    placement: PlacementSchema,
  })
  .superRefine((entry, ctx) => {
    if (entry.meshy.mode === "text-to-3d" && entry.meshy.prompt === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["meshy", "prompt"],
        message: `sculpt "${entry.id}" uses text-to-3d and requires a prompt`,
      });
    }
  });

export type SculptEntry = z.infer<typeof SculptEntrySchema>;

export const SculptsManifestSchema = z
  .strictObject({
    monument: SlugSchema,
    maxOutputBytes: z.number().int().positive().default(DEFAULT_MAX_OUTPUT_BYTES),
    simplifyTriggerBytes: z
      .number()
      .int()
      .positive()
      .default(DEFAULT_SIMPLIFY_TRIGGER_BYTES),
    sculpts: z.array(SculptEntrySchema).min(1),
  })
  .superRefine((manifest, ctx) => {
    const seen = new Set<string>();
    for (const entry of manifest.sculpts) {
      if (seen.has(entry.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["sculpts"],
          message: `duplicate sculpt id "${entry.id}"`,
        });
      }
      seen.add(entry.id);
    }
    if (manifest.simplifyTriggerBytes > manifest.maxOutputBytes) {
      ctx.addIssue({
        code: "custom",
        path: ["simplifyTriggerBytes"],
        message: "simplifyTriggerBytes must not exceed maxOutputBytes",
      });
    }
  });

export type SculptsManifest = z.infer<typeof SculptsManifestSchema>;

/** Parse and validate a sculpts.yaml manifest from disk. */
export function loadSculptsManifest(filePath: string): SculptsManifest {
  const raw = readFileSync(filePath, "utf8");
  return parseSculptsManifest(raw, filePath);
}

/** Parse and validate a sculpts.yaml manifest from a string. */
export function parseSculptsManifest(
  raw: string,
  source = "sculpts.yaml",
): SculptsManifest {
  let decoded: unknown;
  try {
    decoded = parseYaml(raw);
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid YAML in ${source}: ${reason}`);
  }
  const parsed = SculptsManifestSchema.safeParse(decoded);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid sculpts manifest ${source}: ${issues}`);
  }
  return parsed.data;
}
