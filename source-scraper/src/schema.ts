import { z } from "zod";

export type Lang = "vi" | "en";

export type Bilingual = { vi: string; en: string };

export type Source = {
  id: string;
  title: string;
  publisher: string;
  date?: string;
  url: string;
};

export const PARAM_KEYS = [
  "pillar.diameter",
  "pillar.height",
  "pillar.blocks",
  "pillar.plinthHeight",
  "pillar.plinthProjection",
  "pillar.capitalHeight",
  "pillar.capitalProjection",
  "pavilion.side",
  "pavilion.columnInset",
  "pavilion.floorToEave",
  "pavilion.columns",
  "struts.count",
  "struts.rootDrop",
  "struts.radius",
  "struts.seatDepth",
  "struts.bowOut",
  "struts.bowRise",
  "floor.zoneHeight",
  "floor.deckThickness",
  "floor.beamWidth",
  "floor.beamHeight",
  "floor.gridOffset",
  "floor.postSize",
  "floor.postDrop",
  "floor.ringBeamWidth",
  "floor.ringBeamHeight",
  "roof.slopes",
  "roof.cornerCount",
  "roof.eaveSide",
  "roof.height",
  "roof.cornerLift",
  "roof.ridgeLength",
  "roof.gableCount",
  "roof.gableBaseWidth",
  "roof.gableMedallionWidth",
  "roof.cornerFinialHeight",
  "roof.cornerFinialReach",
  "roof.tileModuleWidth",
  "ridge.ornamentHeight",
  "ridge.ornamentLength",
  "ridge.moonDiameter",
  "steps.count",
  "steps.width",
  "gate.width",
  "gate.height",
  "gate.leafCount",
  "pond.side",
  "pond.bankHeight",
] as const;

export type ParamKey = (typeof PARAM_KEYS)[number];

export type Param = {
  value: number;
  unit: "m" | "count";
  sourceIds: string[];
  status: "sourced" | "estimated";
  note?: Bilingual;
};

export type Building = {
  id: string;
  name: Bilingual;
  params: Record<string, Param>;
};

export type TargetParam = {
  key: string;
  unit: "m" | "count";
  description?: string;
};

export type EvidenceQuote = {
  sourceId: string;
  quote: string;
};

export type ExtractedParam = Param & {
  evidenceQuotes: EvidenceQuote[];
};

export type ProvenanceTier = "sourced" | "partial" | "estimated";

export type ProvenanceSummary = {
  total: number;
  sourced: number;
  partial: number;
  estimated: number;
  sourcedPercent: number;
  partialPercent: number;
  estimatedPercent: number;
};

export const BilingualSchema = z.object({
  vi: z.string().min(1),
  en: z.string().min(1),
});

export const SourceSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  publisher: z.string().min(1),
  date: z.string().optional(),
  url: z.url(),
});

export const SourcesSchema = z.array(SourceSchema).superRefine((sources, ctx) => {
  const seen = new Set<string>();
  sources.forEach((source, index) => {
    if (seen.has(source.id)) {
      ctx.addIssue({
        code: "custom",
        message: `duplicate source id: ${source.id}`,
        path: [index, "id"],
      });
    }
    seen.add(source.id);
  });
});

export const ParamSchema = z
  .object({
    value: z.number(),
    unit: z.enum(["m", "count"]),
    sourceIds: z.array(z.string().min(1)).min(1),
    status: z.enum(["sourced", "estimated"]),
    note: BilingualSchema.optional(),
  })
  .superRefine((param, ctx) => {
    if (param.status === "estimated" && param.note === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "estimated parameters require a bilingual note",
        path: ["note"],
      });
    }
  });

export const TargetParamSchema = z.object({
  key: z.string().min(1),
  unit: z.enum(["m", "count"]),
  description: z.string().optional(),
});

export const TargetParamsSchema = z
  .array(TargetParamSchema)
  .min(1)
  .superRefine((params, ctx) => {
    const seen = new Set<string>();
    params.forEach((param, index) => {
      if (seen.has(param.key)) {
        ctx.addIssue({
          code: "custom",
          message: `duplicate target param key: ${param.key}`,
          path: [index, "key"],
        });
      }
      seen.add(param.key);
    });
  });

export const MonumentSourcesSchema = z.object({
  monument: z.object({
    id: z.string().min(1),
    name: BilingualSchema,
  }),
  sources: SourcesSchema,
});

const chuaMotCotParamsShape = Object.fromEntries(
  PARAM_KEYS.map((key) => [key, ParamSchema]),
) as Record<ParamKey, typeof ParamSchema>;

/**
 * Generic multi-monument building schema: identical to timber's BuildingSchema
 * except `id` is any non-empty string instead of the literal "chua-mot-cot".
 */
export const BuildingSchema = z.object({
  id: z.string().min(1),
  name: BilingualSchema,
  params: z
    .record(z.string().min(1), ParamSchema)
    .refine((params) => Object.keys(params).length > 0, {
      message: "params must contain at least one parameter",
    }),
});

/**
 * Exact mirror of timber/src/lib/data/schema.ts BuildingSchema for the pilot.
 */
export const ChuaMotCotBuildingSchema = z.object({
  id: z.literal("chua-mot-cot"),
  name: BilingualSchema,
  params: z.object(chuaMotCotParamsShape),
});

export function createBuildingSchema(
  paramKeys: readonly string[],
  monumentId?: string,
) {
  const paramsShape = Object.fromEntries(
    paramKeys.map((key) => [key, ParamSchema]),
  ) as Record<string, typeof ParamSchema>;
  const idSchema = monumentId ? z.literal(monumentId) : z.string().min(1);
  return z.object({
    id: idSchema,
    name: BilingualSchema,
    params: z.object(paramsShape),
  });
}

export function classifyProvenance(
  param: Pick<Param, "status" | "sourceIds">,
): ProvenanceTier {
  if (param.status === "estimated") return "estimated";
  return param.sourceIds.length >= 2 ? "sourced" : "partial";
}

export function summarizeProvenance(building: {
  params: Record<string, Param>;
}): ProvenanceSummary {
  const params = Object.values(building.params);
  const total = params.length;
  let sourced = 0;
  let partial = 0;
  let estimated = 0;

  for (const param of params) {
    const tier = classifyProvenance(param);
    if (tier === "sourced") sourced += 1;
    else if (tier === "partial") partial += 1;
    else estimated += 1;
  }

  const percent = (count: number) =>
    total === 0 ? 0 : Math.round((count / total) * 1000) / 10;

  return {
    total,
    sourced,
    partial,
    estimated,
    sourcedPercent: percent(sourced),
    partialPercent: percent(partial),
    estimatedPercent: percent(estimated),
  };
}
