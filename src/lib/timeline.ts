import { z } from "zod";
import timelineJson from "../../data/timeline.chua-mot-cot.json";
import { BilingualSchema, type Bilingual } from "./data/schema";

export type Lighting = "dawn" | "day" | "dusk" | "night";

export type Era = {
  id: string;
  year: number;
  label: Bilingual;
  caption: Bilingual;
  sourceIds: string[];
  scene: { structure: "intact" | "destroyed"; lighting: Lighting };
  formDocumented: boolean;
  formNote?: Bilingual;
};

const EraSchema = z
  .object({
    id: z.string().min(1),
    year: z.number().int(),
    label: BilingualSchema,
    caption: BilingualSchema,
    sourceIds: z.array(z.string().min(1)).min(1),
    scene: z.object({
      structure: z.enum(["intact", "destroyed"]),
      lighting: z.enum(["dawn", "day", "dusk", "night"]),
    }),
    formDocumented: z.boolean(),
    formNote: BilingualSchema.optional(),
  })
  .superRefine((era, ctx) => {
    if (!era.formDocumented && era.formNote === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "undocumented eras require a bilingual form note",
        path: ["formNote"],
      });
    }
  });

let erasCache: Era[] | undefined;

export function getEras(): Era[] {
  if (erasCache === undefined) {
    erasCache = EraSchema.array()
      .parse(timelineJson)
      .sort((a, b) => a.year - b.year);
  }
  // Return a copy so callers cannot mutate the shared cache.
  return [...erasCache];
}

export function getEra(id: string): Era {
  const era = getEras().find((candidate) => candidate.id === id);
  if (era === undefined) {
    throw new Error(`Unknown era id: ${id}`);
  }
  return era;
}

export const DEFAULT_ERA_ID = "today";
