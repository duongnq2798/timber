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

/** One wood tone: Sculta material name, display sRGB colour and roughness. */
export type WoodTone = {
  material: string;
  color: [number, number, number];
  roughness: number;
};

/** Three-tone wooden maquette palette (v0.5 spec §1.2). */
export const WOOD_LIGHT: WoodTone = {
  material: "wood_light",
  color: [0.875, 0.765, 0.608],
  roughness: 0.7,
};
export const WOOD_MID: WoodTone = {
  material: "wood_mid",
  color: [0.776, 0.612, 0.427],
  roughness: 0.68,
};
export const WOOD_DARK: WoodTone = {
  material: "wood_dark",
  color: [0.62, 0.455, 0.298],
  roughness: 0.64,
};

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

export type AssemblyDimensions = ModelDimensions & {
  pillarPlinthHeight: number;
  pillarPlinthProjection: number;
  pillarCapitalHeight: number;
  pillarCapitalProjection: number;
  floorDeckThickness: number;
  floorUndersideZ: number;
  floorBeamHeight: number;
  floorBeamWidth: number;
  floorBeamBottomZ: number;
  floorGridOffset: number;
  floorPostSize: number;
  floorHalf: number;
  pavilionSide: number;
  columnInset: number;
  columnHalf: number;
  columnCount: number;
  floorToEave: number;
  eaveZ: number;
  railingHeight: number;
  strutCount: number;
  strutRootDrop: number;
  strutRootZ: number;
  strutRadius: number;
  strutSeatDepth: number;
  roofEaveSide: number;
  roofEaveHalf: number;
  roofHeight: number;
  roofRidgeZ: number;
  roofRidgeHalf: number;
  roofCornerLift: number;
  roofSlopes: number;
  roofCornerCount: number;
  roofGableCount: number;
  roofGableBaseWidth: number;
  roofGableMedallionWidth: number;
  roofCornerFinialHeight: number;
  roofCornerFinialReach: number;
  roofTileModuleWidth: number;
  roofGableBaseZ: number;
  roofGableHeight: number;
  ridgeOrnamentHeight: number;
  ridgeOrnamentLength: number;
  ridgeMoonDiameter: number;
  gateWidth: number;
  gateHeight: number;
  gateLeafCount: number;
};

/** Every dimension the thirteen parts need, derived from the JSON data. */
export function assemblyDimensions(data: BuildingData): AssemblyDimensions {
  const pondSide = param(data, "pond.side");
  const pondHalf = pondSide / 2;
  const bankHeight = param(data, "pond.bankHeight");
  const pillarDiameter = param(data, "pillar.diameter");
  const pillarHeight = param(data, "pillar.height");
  const floorDeckThickness = param(data, "floor.deckThickness");
  const floorTopZ = pillarHeight + param(data, "floor.zoneHeight");
  const floorUndersideZ = floorTopZ - floorDeckThickness;
  const floorBeamHeight = param(data, "floor.beamHeight");
  const stepsCount = Math.round(param(data, "steps.count"));
  const stepsWidth = param(data, "steps.width");
  const pavilionSide = param(data, "pavilion.side");
  const stairStartY = -(pondHalf - POND_WALL_THICKNESS);
  const stairEndY = -pavilionSide / 2;
  const floorToEave = param(data, "pavilion.floorToEave");
  const eaveZ = floorTopZ + floorToEave;
  const roofEaveSide = param(data, "roof.eaveSide");
  const roofEaveHalf = roofEaveSide / 2;
  const roofHeight = param(data, "roof.height");
  const roofRidgeHalf = param(data, "roof.ridgeLength") / 2;
  const roofGableBaseZ = eaveZ + roofHeight * (1 - roofRidgeHalf / roofEaveHalf);
  const columnInset = param(data, "pavilion.columnInset");
  const columnHalf = pavilionSide / 2 - columnInset;
  return {
    pondSide,
    pondHalf,
    bankHeight,
    pillarDiameter,
    pillarRadius: pillarDiameter / 2,
    pillarHeight,
    pillarBlocks: Math.round(param(data, "pillar.blocks")),
    pillarPlinthHeight: param(data, "pillar.plinthHeight"),
    pillarPlinthProjection: param(data, "pillar.plinthProjection"),
    pillarCapitalHeight: param(data, "pillar.capitalHeight"),
    pillarCapitalProjection: param(data, "pillar.capitalProjection"),
    floorTopY: floorTopZ,
    stepsCount,
    stepsWidth,
    stepsGapWidth: stepsWidth + 2 * STEP_WALL_THICKNESS,
    stairStartY,
    stairEndY,
    stairRiser: (floorTopZ - bankHeight) / stepsCount,
    stairTread: (stairEndY - stairStartY) / stepsCount,
    floorDeckThickness,
    floorUndersideZ,
    floorBeamHeight,
    floorBeamWidth: param(data, "floor.beamWidth"),
    floorBeamBottomZ: floorUndersideZ - floorBeamHeight,
    floorGridOffset: param(data, "floor.gridOffset"),
    floorPostSize: param(data, "floor.postSize"),
    floorHalf: pavilionSide / 2,
    pavilionSide,
    columnInset,
    columnHalf,
    columnCount: Math.round(param(data, "pavilion.columns")),
    floorToEave,
    eaveZ,
    railingHeight: param(data, "walls.railingHeight"),
    strutCount: Math.round(param(data, "struts.count")),
    strutRootDrop: param(data, "struts.rootDrop"),
    strutRootZ: pillarHeight - param(data, "struts.rootDrop"),
    strutRadius: param(data, "struts.radius"),
    strutSeatDepth: param(data, "struts.seatDepth"),
    roofEaveSide,
    roofEaveHalf,
    roofHeight,
    roofRidgeZ: eaveZ + roofHeight,
    roofRidgeHalf,
    roofCornerLift: param(data, "roof.cornerLift"),
    roofSlopes: Math.round(param(data, "roof.slopes")),
    roofCornerCount: Math.round(param(data, "roof.cornerCount")),
    roofGableCount: Math.round(param(data, "roof.gableCount")),
    roofGableBaseWidth: param(data, "roof.gableBaseWidth"),
    roofGableMedallionWidth: param(data, "roof.gableMedallionWidth"),
    roofCornerFinialHeight: param(data, "roof.cornerFinialHeight"),
    roofCornerFinialReach: param(data, "roof.cornerFinialReach"),
    roofTileModuleWidth: param(data, "roof.tileModuleWidth"),
    roofGableBaseZ,
    roofGableHeight: eaveZ + roofHeight - roofGableBaseZ,
    ridgeOrnamentHeight: param(data, "ridge.ornamentHeight"),
    ridgeOrnamentLength: param(data, "ridge.ornamentLength"),
    ridgeMoonDiameter: param(data, "ridge.moonDiameter"),
    gateWidth: param(data, "gate.width"),
    gateHeight: param(data, "gate.height"),
    gateLeafCount: Math.round(param(data, "gate.leafCount")),
  };
}

/** The subset of dimensions the three base parts need. */
export function modelDimensions(data: BuildingData): ModelDimensions {
  const d = assemblyDimensions(data);
  return {
    pondSide: d.pondSide,
    pondHalf: d.pondHalf,
    bankHeight: d.bankHeight,
    pillarDiameter: d.pillarDiameter,
    pillarRadius: d.pillarRadius,
    pillarHeight: d.pillarHeight,
    pillarBlocks: d.pillarBlocks,
    floorTopY: d.floorTopY,
    stepsCount: d.stepsCount,
    stepsWidth: d.stepsWidth,
    stepsGapWidth: d.stepsGapWidth,
    stairStartY: d.stairStartY,
    stairEndY: d.stairEndY,
    stairRiser: d.stairRiser,
    stairTread: d.stairTread,
  };
}

/** Sculta-Pipe material pipeline line for one wood tone. */
export function materialOp(tone: WoodTone): string {
  return `  | mat("${tone.material}", color=(${tone.color.join(", ")}), roughness=${tone.roughness})`;
}

/** Format a number for Sculta-Pipe source: plain decimal, no exponent. */
export function fmt(value: number): string {
  const rounded = Math.round(value * 1e6) / 1e6;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}
