import { readFileSync } from "node:fs";
import { z } from "zod";
import { BUILDING_DATA_PATH } from "./paths";

const BilingualSchema = z.object({
  vi: z.string().min(1),
  en: z.string().min(1),
});

export const ParamSchema = z.object({
  value: z.number(),
  unit: z.enum(["m", "count"]),
  sourceIds: z.array(z.string().min(1)).min(1),
  status: z.enum(["sourced", "estimated"]),
  note: BilingualSchema.optional(),
});

export const BuildingDataSchema = z.object({
  id: z.literal("chua-mot-cot"),
  name: BilingualSchema,
  params: z.record(z.string(), ParamSchema),
});

export type BuildingData = z.infer<typeof BuildingDataSchema>;

export function loadBuildingData(filePath: string = BUILDING_DATA_PATH): BuildingData {
  const raw = readFileSync(filePath, "utf8");
  return BuildingDataSchema.parse(JSON.parse(raw));
}

/** Read one numeric parameter from the building data; fail fast if missing. */
export function param(data: BuildingData, key: string): number {
  const entry = data.params[key];
  if (entry === undefined) {
    throw new Error(`Missing parameter "${key}" in ${data.id} data`);
  }
  return entry.value;
}

/**
 * Structural constants that are not cited in data/chua-mot-cot.json. They
 * mirror the viewer's dimensions.ts so both models share one construction.
 */
export const POND_WALL_THICKNESS = 0.5;
export const POND_RAILING_HEIGHT = 0.6;
export const POND_COPING_HEIGHT = 0.08;
export const POND_COPING_OVERHANG = 0.06;
export const STEP_WALL_THICKNESS = 0.16;
export const STEP_WALL_HEIGHT = 0.15;
export const BASE_PLINTH_MARGIN = 0.4;
export const BASE_PLINTH_THICKNESS = 0.24;

export type ModelDimensions = {
  pondSide: number;
  pondHalf: number;
  bankHeight: number;
  pillarDiameter: number;
  pillarRadius: number;
  pillarHeight: number;
  pillarBlocks: number;
  floorTopY: number;
  stepsCount: number;
  stepsWidth: number;
  stepsGapWidth: number;
  stairStartY: number;
  stairEndY: number;
  stairRiser: number;
  stairTread: number;
};

/** Every dimension the three base parts need, derived from the JSON data. */
export function modelDimensions(data: BuildingData): ModelDimensions {
  const pondSide = param(data, "pond.side");
  const pondHalf = pondSide / 2;
  const bankHeight = param(data, "pond.bankHeight");
  const pillarDiameter = param(data, "pillar.diameter");
  const pillarHeight = param(data, "pillar.height");
  const floorTopY = pillarHeight + param(data, "floor.zoneHeight");
  const stepsCount = Math.round(param(data, "steps.count"));
  const stepsWidth = param(data, "steps.width");
  const stairStartY = -(pondHalf - POND_WALL_THICKNESS);
  const stairEndY = -param(data, "pavilion.side") / 2;
  const stairRiser = (floorTopY - bankHeight) / stepsCount;
  const stairTread = (stairEndY - stairStartY) / stepsCount;
  return {
    pondSide,
    pondHalf,
    bankHeight,
    pillarDiameter,
    pillarRadius: pillarDiameter / 2,
    pillarHeight,
    pillarBlocks: Math.round(param(data, "pillar.blocks")),
    floorTopY,
    stepsCount,
    stepsWidth,
    stepsGapWidth: stepsWidth + 2 * STEP_WALL_THICKNESS,
    stairStartY,
    stairEndY,
    stairRiser,
    stairTread,
  };
}

/** Format a number for Sculta-Pipe source: plain decimal, no exponent. */
export function fmt(value: number): string {
  const rounded = Math.round(value * 1e6) / 1e6;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}
