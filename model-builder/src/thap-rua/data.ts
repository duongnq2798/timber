import { readFileSync } from "node:fs";
import { z } from "zod";
import { ParamSchema } from "../load-data";
import { buildingDataPath } from "../paths";

const BilingualSchema = z.object({ vi: z.string().min(1), en: z.string().min(1) });

const ThapRuaParamSchema = ParamSchema.refine(
  (entry) => entry.status === "sourced" || entry.note !== undefined,
  { message: "estimated parameters require a bilingual note" },
);

export const ThapRuaDataSchema = z.object({
  id: z.literal("thap-rua"),
  name: BilingualSchema,
  params: z.record(z.string(), ThapRuaParamSchema),
});

export type ThapRuaData = z.infer<typeof ThapRuaDataSchema>;

/** Load and validate data/thap-rua.json. */
export function loadThapRuaData(
  filePath: string = buildingDataPath("thap-rua"),
): ThapRuaData {
  return ThapRuaDataSchema.parse(JSON.parse(readFileSync(filePath, "utf8")));
}

/** Read one numeric parameter; fail fast with the key when it is missing. */
export function thapRuaParam(data: ThapRuaData, key: string): number {
  const entry = data.params[key];
  if (entry === undefined) {
    throw new Error(`Missing parameter "${key}" in data/thap-rua.json`);
  }
  return entry.value;
}

/** Thickness of the Hoàn Kiếm water sheet (metres); kept thin yet above the
 *  Sculta lint wall-thickness floor (0.5% of the 28 m basin diagonal). */
export const WATER_THICKNESS = 0.15;
/** Step heights of the two-tier masonry foundation plinth (metres). */
export const PLINTH_LOWER_STEP = 0.32;
/** Plinth projection past the first-storey envelope on every side (metres). */
export const PLINTH_MARGIN = 0.10;
/** Inset of the arcade wall shells behind the nominal plan envelope (metres). */
export const ARCADE_INSET = 0.09;
/** Inset of the sanctuary wall shell behind the third-storey envelope (metres). */
export const CHAMBER_INSET = 0.06;
/** Height of the square belvedere drum carrying the roof (metres). */
export const DRUM_HEIGHT = 0.75;
/** Side of the square belvedere drum (metres). */
export const DRUM_SIDE = 2.0;
/** Height of the roof ridge cap above the roof surface top (metres). */
export const RIDGE_CAP_HEIGHT = 0.09;
/** Half-width of the ridge cap along X and Y (metres). */
export const RIDGE_CAP_HALF_X = 0.32;
export const RIDGE_CAP_HALF_Y = 0.15;
/** Corner pedestals that seat the four roofFinials flush on the roof (metres). */
export const FINIAL_PEDESTAL_SIZE = 0.14;
export const FINIAL_PEDESTAL_RISE = 0.05;

/** Every height and plan size the ten parts need, derived from the data. */
export type ThapRuaDimensions = {
  /** Long axis of the concentric oval water basin along X (metres). */
  lakeLength: number;
  /** Short axis of the concentric oval water basin along Y (metres). */
  lakeWidth: number;
  waterZ: number;
  waterBottomZ: number;
  isletLength: number;
  isletWidth: number;
  isletHeight: number;
  isletTopZ: number;
  plinthHeight: number;
  plinthLength: number;
  plinthWidth: number;
  plinthTop: number;
  tier1: {
    length: number;
    width: number;
    height: number;
    archLong: number;
    archShort: number;
    parapetHeight: number;
    baseZ: number;
    topZ: number;
  };
  tier2: {
    /** Exterior envelope along X that drives the upper arcade and railing (metres). */
    length: number;
    /** Exterior envelope along Y that drives the upper arcade and railing (metres). */
    width: number;
    height: number;
    archLong: number;
    archShort: number;
    parapetHeight: number;
    baseZ: number;
    topZ: number;
  };
  tier3: {
    length: number;
    width: number;
    height: number;
    oculusDiameter: number;
    baseZ: number;
    topZ: number;
    chamberTopZ: number;
    drumBaseZ: number;
  };
  roof: {
    eaveLength: number;
    eaveWidth: number;
    height: number;
    cornerLift: number;
    eaveZ: number;
    ridgeCapTopZ: number;
    surfaceTopZ: number;
  };
  overallHeight: number;
  topZ: number;
};

function assertLayout(d: ThapRuaDimensions): void {
  const problems = [
    Math.abs(d.topZ - d.overallHeight) > 1e-6 &&
      `topZ ${d.topZ} m does not match overall.height ${d.overallHeight} m`,
    d.tier1.archLong < 1 && "tier1.archCountLong must be at least 1",
    d.tier1.archShort < 1 && "tier1.archCountShort must be at least 1",
    d.tier2.archLong < 1 && "tier2.archCountLong must be at least 1",
    d.tier2.archShort < 1 && "tier2.archCountShort must be at least 1",
    d.tier2.length >= d.tier1.length && "tier2 must set back inside tier1",
    d.tier2.width >= d.tier1.width && "tier2 must set back inside tier1",
    d.tier3.length >= d.tier2.length && "tier3 must set back inside tier2",
    d.tier3.width >= d.tier2.width && "tier3 must set back inside tier2",
    d.roof.eaveLength < DRUM_SIDE && "roof.eaveLength must overhang the belvedere drum",
    d.roof.eaveWidth < DRUM_SIDE && "roof.eaveWidth must overhang the belvedere drum",
    d.roof.height <= 0 && "roof.height must be positive",
    d.roof.cornerLift <= 0 && "roof.cornerLift must be positive",
    d.overallHeight < d.roof.ridgeCapTopZ - 1e-9 &&
      "overall.height must reach the roof ridge cap",
    d.overallHeight - d.roof.ridgeCapTopZ > 0.7 &&
      "overall.height leaves more than 0.7 m of apex above the ridge cap",
    d.tier3.oculusDiameter >= d.tier3.width - 0.4 &&
      "tier3.oculusDiameter leaves no wall around the oculus",
    d.lakeLength <= d.isletLength &&
      "the oval lake basin must extend past the islet along X",
    d.lakeWidth <= d.isletWidth &&
      "the oval lake basin must extend past the islet along Y",
  ].filter((entry): entry is string => typeof entry === "string");
  if (problems.length > 0) {
    throw new Error(`Inconsistent data/thap-rua.json: ${problems.join("; ")}`);
  }
}

/** Derive the full layout from data/thap-rua.json and check it is consistent. */
export function thapRuaDimensions(data: ThapRuaData): ThapRuaDimensions {
  const p = (key: string): number => thapRuaParam(data, key);
  const waterZ = -p("islet.height");
  const waterBottomZ = waterZ - WATER_THICKNESS;
  const isletTopZ = 0;
  const plinthHeight = p("plinth.height");
  const plinthTop = isletTopZ + plinthHeight;
  const tier1Length = p("tier1.length");
  const tier1Width = p("tier1.width");
  const tier1Base = plinthTop;
  const tier1Top = tier1Base + p("tier1.height");
  const tier2Length = p("tier2.length");
  const tier2Width = p("tier2.width");
  const tier2Base = tier1Top;
  const tier2Top = tier2Base + p("tier2.height");
  const tier3Length = p("tier3.length");
  const tier3Width = p("tier3.width");
  const tier3Base = tier2Top;
  const tier3Top = tier3Base + p("tier3.height");
  const drumBaseZ = tier3Top - DRUM_HEIGHT;
  const eaveZ = tier3Top;
  const ridgeCapTopZ = eaveZ + p("roof.height");
  const surfaceTopZ = ridgeCapTopZ - RIDGE_CAP_HEIGHT;
  const overallHeight = p("overall.height");
  const isletLength = p("islet.length");
  const isletWidth = p("islet.width");
  // One uniform water margin wraps the oval islet on every side, so the basin
  // stays concentric with Gò Rùa (22.0 m × 17.5 m for a 1.5 m margin).
  const lakeLength = p("lake.side");
  const lakeWidth = isletWidth + (lakeLength - isletLength);
  const d: ThapRuaDimensions = {
    lakeLength,
    lakeWidth,
    waterZ,
    waterBottomZ,
    isletLength,
    isletWidth,
    isletHeight: p("islet.height"),
    isletTopZ,
    plinthHeight,
    plinthLength: tier1Length + 2 * PLINTH_MARGIN,
    plinthWidth: tier1Width + 2 * PLINTH_MARGIN,
    plinthTop,
    tier1: {
      length: tier1Length,
      width: tier1Width,
      height: p("tier1.height"),
      archLong: Math.round(p("tier1.archCountLong")),
      archShort: Math.round(p("tier1.archCountShort")),
      parapetHeight: p("tier1.parapetHeight"),
      baseZ: tier1Base,
      topZ: tier1Top,
    },
    tier2: {
      length: tier2Length,
      width: tier2Width,
      height: p("tier2.height"),
      archLong: Math.round(p("tier2.archCountLong")),
      archShort: Math.round(p("tier2.archCountShort")),
      parapetHeight: p("tier2.parapetHeight"),
      baseZ: tier2Base,
      topZ: tier2Top,
    },
    tier3: {
      length: tier3Length,
      width: tier3Width,
      height: p("tier3.height"),
      oculusDiameter: p("tier3.oculusDiameter"),
      baseZ: tier3Base,
      topZ: tier3Top,
      chamberTopZ: drumBaseZ,
      drumBaseZ,
    },
    roof: {
      eaveLength: p("roof.eaveLength"),
      eaveWidth: p("roof.eaveWidth"),
      height: p("roof.height"),
      cornerLift: p("roof.cornerLift"),
      eaveZ,
      ridgeCapTopZ,
      surfaceTopZ,
    },
    overallHeight,
    topZ: overallHeight,
  };
  assertLayout(d);
  return d;
}
