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

/** Slug format shared by monument ids (e.g. `chua-mot-cot`, `khue-van-cac`). */
export const MONUMENT_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MonumentIdSchema = z.string().regex(MONUMENT_ID_PATTERN, {
  message: "monument id must be a lowercase kebab-case slug",
});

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
  "walls.railingHeight",
  "struts.count",
  "struts.rootDrop",
  "struts.radius",
  "struts.seatDepth",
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
  params: Record<ParamKey, Param>;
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

const paramsShape = Object.fromEntries(
  PARAM_KEYS.map((key) => [key, ParamSchema]),
) as Record<ParamKey, typeof ParamSchema>;

export const BuildingSchema = z.object({
  id: MonumentIdSchema,
  name: BilingualSchema,
  params: z.object(paramsShape),
});
