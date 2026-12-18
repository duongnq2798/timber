import { readFileSync } from "node:fs";
import { z } from "zod";
import { ParamSchema } from "../load-data";
import { buildingDataPath } from "../paths";

const BilingualSchema = z.object({ vi: z.string().min(1), en: z.string().min(1) });

const KvcParamSchema = ParamSchema.refine(
  (entry) => entry.status === "sourced" || entry.note !== undefined,
  { message: "estimated parameters require a bilingual note" },
);

export const KvcDataSchema = z.object({
  id: z.literal("khue-van-cac"),
  name: BilingualSchema,
  params: z.record(z.string(), KvcParamSchema),
});

export type KvcData = z.infer<typeof KvcDataSchema>;

/** Load and validate data/khue-van-cac.json. */
export function loadKvcData(filePath: string = buildingDataPath("khue-van-cac")): KvcData {
  return KvcDataSchema.parse(JSON.parse(readFileSync(filePath, "utf8")));
}

/** Read one numeric parameter; fail fast with the key when it is missing. */
export function kvcParam(data: KvcData, key: string): number {
  const entry = data.params[key];
  if (entry === undefined) {
    throw new Error(`Missing parameter "${key}" in data/khue-van-cac.json`);
  }
  return entry.value;
}

/** Thickness of the Bát Tràng brick paving on top of the plinth (metres). */
export const KVC_PAVING_THICKNESS = 0.06;
/** Height of the plaster ridge cap on the upper roof (metres). */
export const KVC_RIDGE_CAP_HEIGHT = 0.1;

/** Every height and plan size the ten parts need, derived from the data. */
export type KvcDimensions = {
  planHalf: number;
  plinthTop: number;
  stepsCount: number;
  stepsWidth: number;
  stepTread: number;
  stepRiser: number;
  pillarCount: number;
  pillarWidth: number;
  pillarCentre: number;
  pillarSpan: number;
  pillarTop: number;
  beamsTop: number;
  galleryHalf: number;
  galleryTop: number;
  railingHeight: number;
  wallHalf: number;
  lowerEaveZ: number;
  windowCount: number;
  windowRingRadius: number;
  windowOpening: number;
  windowCentreZ: number;
  windowSpokes: number;
  lowerEaveHalf: number;
  lowerRoofTop: number;
  neckHalf: number;
  upperEaveZ: number;
  upperEaveHalf: number;
  ridgeZ: number;
  ridgeHalf: number;
  ornamentHeight: number;
  topZ: number;
  overallHeight: number;
  cornerCount: number;
};

function assertLayout(d: KvcDimensions): void {
  const problems = [
    Math.abs(d.topZ - d.overallHeight) > 1e-6 &&
      `component heights sum to ${d.topZ} m but overall.height is ${d.overallHeight} m`,
    d.pillarCount !== 4 && `pillar.count must be 4 (one per corner), got ${d.pillarCount}`,
    d.windowCount !== 4 && `sunWindow.count must be 4 (one per face), got ${d.windowCount}`,
    d.galleryHalf * 2 < d.pillarSpan && "gallery.side must cover pillar.span",
    d.wallHalf >= d.galleryHalf - 0.2 && "pavilion.side leaves no walkway inside the railing",
    d.windowCentreZ + d.windowOpening / 2 >= d.lowerEaveZ &&
      "the sun window opening reaches the lower eave",
    d.windowRingRadius >= d.windowOpening / 2 - 0.1 &&
      "sunWindow.ringDiameter leaves no room for the rays inside the opening",
    d.neckHalf >= d.wallHalf && "roof.neckSide must be narrower than pavilion.side",
    d.upperEaveHalf >= d.lowerEaveHalf && "the upper eave must be narrower than the lower eave",
    d.plinthTop / (d.stepsCount + 1) <= 0 && "steps need a positive riser",
  ].filter((entry): entry is string => typeof entry === "string");
  if (problems.length > 0) {
    throw new Error(`Inconsistent data/khue-van-cac.json: ${problems.join("; ")}`);
  }
}

/** Derive the full layout from data/khue-van-cac.json and check it is consistent. */
export function kvcDimensions(data: KvcData): KvcDimensions {
  const p = (key: string): number => kvcParam(data, key);
  const plinthTop = p("plinth.height");
  const stepsCount = Math.round(p("steps.count"));
  const pillarWidth = p("pillar.width");
  const pillarSpan = p("pillar.span");
  const pillarTop = plinthTop + p("pillar.height");
  const beamsTop = pillarTop + p("lowerBeams.height");
  const galleryTop = beamsTop + p("gallery.deckThickness");
  const lowerEaveZ = galleryTop + p("pavilion.floorToEave");
  const lowerRoofTop = lowerEaveZ + p("roof.lowerHeight");
  const upperEaveZ = lowerRoofTop + p("roof.neckHeight");
  const ridgeZ = upperEaveZ + p("roof.upperHeight");
  const ornamentHeight = p("ridge.ornamentHeight");
  const d: KvcDimensions = {
    planHalf: p("plan.side") / 2,
    plinthTop,
    stepsCount,
    stepsWidth: p("steps.width"),
    stepTread: p("steps.tread"),
    stepRiser: plinthTop / (stepsCount + 1),
    pillarCount: Math.round(p("pillar.count")),
    pillarWidth,
    pillarCentre: (pillarSpan - pillarWidth) / 2,
    pillarSpan,
    pillarTop,
    beamsTop,
    galleryHalf: p("gallery.side") / 2,
    galleryTop,
    railingHeight: p("walls.railingHeight"),
    wallHalf: p("pavilion.side") / 2,
    lowerEaveZ,
    windowCount: Math.round(p("sunWindow.count")),
    windowRingRadius: p("sunWindow.ringDiameter") / 2,
    windowOpening: p("sunWindow.openingSide"),
    windowCentreZ: galleryTop + p("sunWindow.centreHeight"),
    windowSpokes: Math.round(p("sunWindow.spokes")),
    lowerEaveHalf: p("roof.eaveSide") / 2,
    lowerRoofTop,
    neckHalf: p("roof.neckSide") / 2,
    upperEaveZ,
    upperEaveHalf: p("roof.upperEaveSide") / 2,
    ridgeZ,
    ridgeHalf: p("roof.ridgeLength") / 2,
    ornamentHeight,
    topZ: ridgeZ + ornamentHeight,
    overallHeight: p("overall.height"),
    cornerCount: Math.round(p("roof.cornerCount")),
  };
  assertLayout(d);
  return d;
}
