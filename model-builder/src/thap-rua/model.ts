import {
  dimensionCheck,
  type ClearanceZone,
  type DimensionCheck,
  type MonumentModel,
  type PartStats,
} from "../monument";
import type { SemanticMaterialId } from "../semantic";
import {
  DRUM_SIDE,
  FINIAL_PEDESTAL_RISE,
  RIDGE_CAP_HALF_X,
  loadThapRuaData,
  thapRuaDimensions,
  type ThapRuaData,
  type ThapRuaDimensions,
} from "./data";
import { THAP_RUA_PART_NAMES, type ThapRuaPartName } from "./part-names";
import {
  basePlinthPart,
  lakeWaterPart,
  turtleIsletPart,
} from "./parts/base";
import {
  TIER1_PEDESTAL_RISE,
  TIER2_PEDESTAL_RISE,
  tier1ArcadePart,
  tier1BalustradePart,
  tier2ArcadePart,
  tier2BalustradePart,
} from "./parts/arcade";
import { CHAMBER_ROOF_EAVE_HALF_Y, tier3ChamberPart } from "./parts/chamber";
import {
  curvedRoofPart,
  finialPedestal,
  roofFinialsPart,
  roofReach,
  thapRuaRoofSurface,
} from "./parts/roof";
import {
  partMaterials,
  plainPartScript,
  semanticPartScript,
  type ThapRuaPart,
} from "./script";

export { TIER1_PEDESTAL_RISE, TIER2_PEDESTAL_RISE };

const PART_BUILDERS: Record<ThapRuaPartName, (d: ThapRuaDimensions) => ThapRuaPart> = {
  lakeWater: lakeWaterPart,
  turtleIslet: turtleIsletPart,
  basePlinth: basePlinthPart,
  tier1Arcade: tier1ArcadePart,
  tier1Balustrade: tier1BalustradePart,
  tier2Arcade: tier2ArcadePart,
  tier2Balustrade: tier2BalustradePart,
  tier3Chamber: tier3ChamberPart,
  curvedRoof: curvedRoofPart,
  roofFinials: roofFinialsPart,
};

/** Parts made of separate shells: four corner finials plus the central apex. */
export const THAP_RUA_MULTI_SHELL_PARTS: Partial<Record<ThapRuaPartName, (d: ThapRuaDimensions) => number>> = {
  roofFinials: () => 5,
};

/** All ten parts of Tháp Rùa as semantic pieces. */
export function thapRuaParts(d: ThapRuaDimensions): ThapRuaPart[] {
  return THAP_RUA_PART_NAMES.map((name) => PART_BUILDERS[name](d));
}

/** Semantic slots each exported part GLB carries. */
export function thapRuaPartMaterials(d: ThapRuaDimensions): Record<string, SemanticMaterialId[]> {
  return Object.fromEntries(thapRuaParts(d).map((part) => [part.name, partMaterials(part)]));
}

/** Plain scripts for the ten parts plus the combined assembly. */
export function thapRuaScripts(d: ThapRuaDimensions): Record<string, string> {
  const scripts = Object.fromEntries(thapRuaParts(d).map((part) => [part.name, plainPartScript(part)]));
  const assembly = THAP_RUA_PART_NAMES.map((name) => scripts[name]).join("\n");
  return { ...scripts, assembly };
}

/** Datum heights of Tháp Rùa derived from its building data. */
export function thapRuaDatums(d: ThapRuaDimensions): Record<string, number> {
  return {
    waterZ: d.waterZ,
    isletTopZ: d.isletTopZ,
    plinthTopZ: d.plinthTop,
    tier1TopZ: d.tier1.topZ,
    tier2TopZ: d.tier2.topZ,
    tier3TopZ: d.tier3.topZ,
    eaveZ: d.roof.eaveZ,
    ridgeCapTopZ: d.roof.ridgeCapTopZ,
    topZ: d.topZ,
  };
}

/** Open vaulted halls inside the two arcaded storeys that no part may enter. */
export function thapRuaEntryClearance(d: ThapRuaDimensions): ClearanceZone[] {
  // Clear hall volumes sit inside one vaulted bay cell, clear of the interior
  // partition walls, the ceiling ribs and the outer arcade shell.
  return [
    {
      id: "tier1-arcade-hall",
      min: [-1.0, 0.16, d.tier1.baseZ + 0.18],
      max: [1.0, 1.6, d.tier1.topZ - 0.45],
    },
    {
      id: "tier2-arcade-hall",
      min: [-0.9, 0.14, d.tier2.baseZ + 0.18],
      max: [0.9, 1.4, d.tier2.topZ - 0.44],
    },
  ];
}

type Measured = { sx: number; sy: number; zMin: number; zMax: number };
type PartCheck = (m: Measured, d: ThapRuaDimensions) => DimensionCheck[];
const check = dimensionCheck;

const PART_CHECKS: Record<ThapRuaPartName, PartCheck> = {
  lakeWater: (m, d) => [
    check("lakeWater.length (lake.side)", d.lakeLength, m.sx),
    check("lakeWater.width (islet + water margin)", d.lakeWidth, m.sy),
    check("lakeWater.top at waterZ", d.waterZ, m.zMax),
    check("lakeWater.bottom", d.waterBottomZ, m.zMin),
  ],
  turtleIslet: (m, d) => [
    check("turtleIslet.length (islet.length)", d.isletLength, m.sx),
    check("turtleIslet.width (islet.width)", d.isletWidth, m.sy),
    check("turtleIslet.base on lake water", d.waterZ, m.zMin),
    check("turtleIslet.top at islet ground datum", d.isletTopZ, m.zMax),
  ],
  basePlinth: (m, d) => [
    check("basePlinth.length (tier1 + margins)", d.plinthLength, m.sx),
    check("basePlinth.width (tier1 + margins)", d.plinthWidth, m.sy),
    check("basePlinth.base on islet", d.isletTopZ, m.zMin),
    check("basePlinth.top (plinth.height)", d.plinthTop, m.zMax),
  ],
  tier1Arcade: (m, d) => [
    check("tier1Arcade.length (tier1.length)", d.tier1.length, m.sx),
    check("tier1Arcade.width (tier1.width)", d.tier1.width, m.sy),
    check("tier1Arcade.base on plinth", d.tier1.baseZ, m.zMin),
    check("tier1Arcade.top (+ tier1.height)", d.tier1.topZ, m.zMax),
  ],
  tier1Balustrade: (m, d) => [
    check("tier1Balustrade.length (tier1.length)", d.tier1.length, m.sx),
    check("tier1Balustrade.width (tier1.width)", d.tier1.width, m.sy),
    check("tier1Balustrade.base on terrace", d.tier1.topZ, m.zMin),
    check(
      "tier1Balustrade.top (parapet + pedestal)",
      d.tier1.topZ + d.tier1.parapetHeight + TIER1_PEDESTAL_RISE,
      m.zMax,
    ),
  ],
  tier2Arcade: (m, d) => [
    check("tier2Arcade.length (tier2.length)", d.tier2.length, m.sx),
    check("tier2Arcade.width (tier2.width)", d.tier2.width, m.sy),
    check("tier2Arcade.base on tier1 terrace", d.tier2.baseZ, m.zMin),
    check("tier2Arcade.top (+ tier2.height)", d.tier2.topZ, m.zMax),
  ],
  tier2Balustrade: (m, d) => [
    check("tier2Balustrade.length (tier2.length)", d.tier2.length, m.sx),
    check("tier2Balustrade.width (tier2.width)", d.tier2.width, m.sy),
    check("tier2Balustrade.base on terrace", d.tier2.topZ, m.zMin),
    check(
      "tier2Balustrade.top (parapet + pedestal)",
      d.tier2.topZ + d.tier2.parapetHeight + TIER2_PEDESTAL_RISE,
      m.zMax,
    ),
  ],
  tier3Chamber: (m, d) => [
    check("tier3Chamber.length (tier3.length)", d.tier3.length, m.sx),
    check(
      "tier3Chamber.width (drum side / lower roof eave)",
      Math.max(DRUM_SIDE, 2 * CHAMBER_ROOF_EAVE_HALF_Y),
      m.sy,
    ),
    check("tier3Chamber.base on tier2 terrace", d.tier3.baseZ, m.zMin),
    check("tier3Chamber.top (+ tier3.height)", d.tier3.topZ, m.zMax),
  ],
  curvedRoof: (m, d) => [
    check(
      "curvedRoof.length (eave + flare + band)",
      d.roof.eaveLength + 2 * roofReach(d),
      m.sx,
      0.08,
    ),
    check(
      "curvedRoof.width (eave + flare + band)",
      d.roof.eaveWidth + 2 * roofReach(d),
      m.sy,
      0.08,
    ),
    check("curvedRoof.eave on belvedere drum", d.roof.eaveZ, m.zMin, 0.01),
    check("curvedRoof.ridge top (roof.height)", d.roof.ridgeCapTopZ, m.zMax, 1e-6),
  ],
  roofFinials: (m, d) => {
    const pedestal = finialPedestal(thapRuaRoofSurface(d));
    return [
      check(
        "roofFinials.corner base on roof pedestal",
        d.roof.eaveZ + d.roof.cornerLift + FINIAL_PEDESTAL_RISE,
        m.zMin,
        0.02,
      ),
      check("roofFinials.apex (overall.height)", d.overallHeight, m.zMax, 1e-5),
      check(
        "roofFinials.span (corner scrolls)",
        2 * (pedestal.x + 0.34 / Math.SQRT2 + 0.035),
        m.sx,
        0.02,
      ),
    ];
  },
};

/** Measured part sizes of Tháp Rùa against its building data. */
export function thapRuaDimensionChecks(
  parts: Record<string, PartStats>,
  d: ThapRuaDimensions,
): DimensionCheck[] {
  return THAP_RUA_PART_NAMES.flatMap((name) => {
    const stats = parts[name];
    if (stats === undefined) {
      return [check(`${name} present`, 1, 0)];
    }
    const measured = {
      sx: stats.size[0],
      sy: stats.size[1],
      zMin: stats.bboxMin[2],
      zMax: stats.bboxMax[2],
    };
    return PART_CHECKS[name](measured, d);
  });
}

/** Pipeline model of Tháp Rùa, read from data/thap-rua.json. */
export function thapRuaModel(data: ThapRuaData = loadThapRuaData()): MonumentModel {
  const d = thapRuaDimensions(data);
  return {
    id: "thap-rua",
    partNames: THAP_RUA_PART_NAMES,
    closeupParts: THAP_RUA_PART_NAMES.filter((name) => name !== "lakeWater"),
    multiShellParts: Object.keys(THAP_RUA_MULTI_SHELL_PARTS),
    scripts: () => thapRuaScripts(d),
    semanticScripts: () =>
      Object.fromEntries(thapRuaParts(d).map((part) => [part.name, semanticPartScript(part)])),
    expectedDatums: () => thapRuaDatums(d),
    expectedEntryClearance: () => thapRuaEntryClearance(d),
    expectedComponents: (part) => THAP_RUA_MULTI_SHELL_PARTS[part as ThapRuaPartName]?.(d) ?? 1,
    dimensionChecks: (parts) => thapRuaDimensionChecks(parts, d),
  };
}

export { RIDGE_CAP_HALF_X };
