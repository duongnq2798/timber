import { z } from "zod";
import registryJson from "../../data/monuments.json";
import { BilingualSchema, MonumentIdSchema } from "@/lib/data/schema";

/** One monument's metadata, asset locations and part inventory. */
export const MonumentEntrySchema = z
  .strictObject({
    id: MonumentIdSchema,
    slug: MonumentIdSchema,
    name: BilingualSchema,
    location: BilingualSchema,
    assets: z.strictObject({
      modelsBase: z.string().min(1),
      heritageModelsBase: z.string().min(1),
      heritageTexturesBase: z.string().min(1),
      blueprintSvg: z.string().min(1),
      blueprintDownloadName: z.string().min(1),
    }),
    modelRotationY: z.number(),
    partIds: z.array(z.string().min(1)).min(1),
    heritageSculptPartIds: z.array(z.string().min(1)),
    manifest: z.string().min(1),
    /** Y of the shadow-catching studio floor, flush with the plinth base. */
    groundY: z.number().optional(),
    /** Heritage PBR slots that exist under the monument's texture directory. */
    heritageMaterials: z.array(z.string().min(1)).optional(),
  })
  .superRefine((entry, ctx) => {
    const parts = new Set(entry.partIds);
    if (parts.size !== entry.partIds.length) {
      ctx.addIssue({
        code: "custom",
        path: ["partIds"],
        message: `duplicate part id in monument "${entry.id}"`,
      });
    }
    for (const sculptId of entry.heritageSculptPartIds) {
      if (!parts.has(sculptId)) {
        ctx.addIssue({
          code: "custom",
          path: ["heritageSculptPartIds"],
          message: `heritage sculpt "${sculptId}" is not listed in partIds`,
        });
      }
    }
  });

export type MonumentEntry = z.infer<typeof MonumentEntrySchema>;

/** Central registry of every monument the viewer can load. */
export const MonumentRegistrySchema = z
  .strictObject({
    activeMonument: MonumentIdSchema,
    monuments: z.array(MonumentEntrySchema).min(1),
  })
  .superRefine((registry, ctx) => {
    const seen = new Set<string>();
    for (const entry of registry.monuments) {
      if (seen.has(entry.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["monuments"],
          message: `duplicate monument id "${entry.id}"`,
        });
      }
      seen.add(entry.id);
    }
    if (!seen.has(registry.activeMonument)) {
      ctx.addIssue({
        code: "custom",
        path: ["activeMonument"],
        message: `activeMonument "${registry.activeMonument}" is not in monuments`,
      });
    }
  });

export type MonumentRegistry = z.infer<typeof MonumentRegistrySchema>;

export const MONUMENT_REGISTRY: MonumentRegistry =
  MonumentRegistrySchema.parse(registryJson);

/** Look up a monument by id; throws a clear error when it is unknown. */
export function getMonument(id: string): MonumentEntry {
  const entry = MONUMENT_REGISTRY.monuments.find((monument) => monument.id === id);
  if (entry === undefined) {
    const known = MONUMENT_REGISTRY.monuments.map((monument) => monument.id).join(", ");
    throw new Error(`Unknown monument "${id}"; known monuments: ${known}`);
  }
  return entry;
}

/** Every registered monument, in manifest order. */
export function listMonuments(): readonly MonumentEntry[] {
  return MONUMENT_REGISTRY.monuments;
}

/** The monument the viewer renders right now. */
export const ACTIVE_MONUMENT: MonumentEntry = getMonument(
  MONUMENT_REGISTRY.activeMonument,
);

/** Public URL of a part's Sculta CAD GLB. */
export function getModelUrl(monument: MonumentEntry, partId: string): string {
  return `${monument.assets.modelsBase}/${partId}.glb`;
}

/** Public URL of a part's normalized heritage sculpt GLB. */
export function getHeritageModelUrl(
  monument: MonumentEntry,
  partId: string,
): string {
  return `${monument.assets.heritageModelsBase}/${partId}.glb`;
}

/** Public directory holding the monument's heritage PBR maps. */
export function getHeritageTextureDir(monument: MonumentEntry): string {
  return monument.assets.heritageTexturesBase;
}

/** Y of the studio shadow plane for a monument, flush with its plinth base. */
export function getMonumentGroundY(monument: MonumentEntry): number | undefined {
  return monument.groundY;
}

/** Heritage PBR slots present for a monument; undefined means all slots. */
export function getMonumentHeritageMaterials(
  monument: MonumentEntry,
): readonly string[] | undefined {
  return monument.heritageMaterials;
}
