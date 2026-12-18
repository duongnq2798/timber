import {
  dimensionCheck,
  type ClearanceZone,
  type DimensionCheck,
  type MonumentModel,
  type PartStats,
} from "../monument";
import type { SemanticMaterialId } from "../semantic";
import { kvcDimensions, loadKvcData, type KvcData, type KvcDimensions } from "./data";
import { KVC_PART_NAMES, type KvcPartName } from "./part-names";
import {
  FASCIA_PROJECTION,
  PILLAR_BASE_PROJECTION,
  galleryFloorPart,
  lowerBeamsPart,
  pillarsPart,
  plinthPart,
} from "./parts/base";
import {
  RAIL_POST_RISE,
  balustradePart,
  sunWindowsPart,
  upperWallsPart,
} from "./parts/gallery";
import {
  lowerRoofPart,
  roofOrnamentsPart,
  roofTierReach,
  upperRoofPart,
} from "./parts/roof";
import {
  partMaterials,
  plainPartScript,
  semanticPartScript,
  type KvcPart,
} from "./script";

/** Headroom of the open ground-floor passages above the plinth (metres). */
export const PASSAGE_HEADROOM = 2.4;
/** Clearance kept between a passage and the pillar faces. */
export const PASSAGE_MARGIN = 0.1;
/** Lift of the passages off the paving so they never graze it. */
export const PASSAGE_FLOOR_OFFSET = 0.01;

const PART_BUILDERS: Record<KvcPartName, (d: KvcDimensions) => KvcPart> = {
  plinth: plinthPart,
  pillars: pillarsPart,
  lowerBeams: lowerBeamsPart,
  galleryFloor: galleryFloorPart,
  balustrade: balustradePart,
  upperWalls: upperWallsPart,
  sunWindows: sunWindowsPart,
  lowerRoof: lowerRoofPart,
  upperRoof: upperRoofPart,
  roofOrnaments: roofOrnamentsPart,
};

/** Parts made of separate members: four pillars, four windows. */
export const KVC_MULTI_SHELL_PARTS: Partial<Record<KvcPartName, (d: KvcDimensions) => number>> = {
  pillars: (d) => d.pillarCount,
  sunWindows: (d) => d.windowCount,
};

/** All ten parts of Khuê Văn Các as semantic pieces. */
export function kvcParts(d: KvcDimensions): KvcPart[] {
  return KVC_PART_NAMES.map((name) => PART_BUILDERS[name](d));
}

/** Semantic slots each exported part GLB carries. */
export function kvcPartMaterials(d: KvcDimensions): Record<string, SemanticMaterialId[]> {
  return Object.fromEntries(kvcParts(d).map((part) => [part.name, partMaterials(part)]));
}

/** Plain scripts for the ten parts plus the combined assembly. */
export function kvcScripts(d: KvcDimensions): Record<string, string> {
  const scripts = Object.fromEntries(kvcParts(d).map((part) => [part.name, plainPartScript(part)]));
  const assembly = KVC_PART_NAMES.map((name) => scripts[name]).join("\n");
  return { ...scripts, assembly };
}

/** Datum heights of Khuê Văn Các derived from its building data. */
export function kvcDatums(d: KvcDimensions): Record<string, number> {
  return {
    groundZ: 0,
    plinthTopZ: d.plinthTop,
    pillarTopZ: d.pillarTop,
    galleryFloorZ: d.galleryTop,
    lowerEaveZ: d.lowerEaveZ,
    upperEaveZ: d.upperEaveZ,
    ridgeZ: d.ridgeZ,
    topZ: d.topZ,
  };
}

/**
 * The open ground floor: a north-south and an east-west passage between the
 * pillars, across the whole plinth, with headroom under the gallery beams.
 */
export function kvcEntryClearance(d: KvcDimensions): ClearanceZone[] {
  const half = d.pillarCentre - d.pillarWidth / 2 - PASSAGE_MARGIN;
  const z0 = d.plinthTop + PASSAGE_FLOOR_OFFSET;
  const z1 = d.plinthTop + PASSAGE_HEADROOM;
  return [
    { id: "axis-north-south", min: [-half, -d.planHalf, z0], max: [half, d.planHalf, z1] },
    { id: "axis-east-west", min: [-d.planHalf, -half, z0], max: [d.planHalf, half, z1] },
  ];
}

type Measured = { sx: number; sy: number; zMin: number; zMax: number };
type PartCheck = (m: Measured, d: KvcDimensions) => DimensionCheck[];
const check = dimensionCheck;

const PART_CHECKS: Record<KvcPartName, PartCheck> = {
  plinth: (m, d) => [
    check("plinth.width (plan.side)", 2 * d.planHalf, m.sx),
    check(
      "plinth.depth (plan.side + both step flights)",
      2 * d.planHalf + 2 * d.stepsCount * d.stepTread,
      m.sy,
    ),
    check("plinth.top (plinth.height)", d.plinthTop, m.zMax),
    check("plinth.base on the ground", 0, m.zMin),
  ],
  pillars: (m, d) => [
    check("pillars.span (+ base blocks)", d.pillarSpan + 2 * PILLAR_BASE_PROJECTION, m.sx),
    check("pillars.base on plinth", d.plinthTop, m.zMin),
    check("pillars.top (plinth + pillar.height)", d.pillarTop, m.zMax),
  ],
  lowerBeams: (m, d) => [
    check("lowerBeams.base on pillar heads", d.pillarTop, m.zMin),
    check("lowerBeams.top (+ lowerBeams.height)", d.beamsTop, m.zMax),
  ],
  galleryFloor: (m, d) => [
    check("galleryFloor.width (+ fascia)", 2 * (d.galleryHalf + FASCIA_PROJECTION), m.sx),
    check("galleryFloor.top", d.galleryTop, m.zMax),
  ],
  balustrade: (m, d) => [
    check("balustrade.base on gallery", d.galleryTop, m.zMin),
    check(
      "balustrade.post top (railingHeight + finial)",
      d.galleryTop + d.railingHeight + RAIL_POST_RISE,
      m.zMax,
    ),
  ],
  upperWalls: (m, d) => [
    check("upperWalls.width (pavilion.side)", 2 * d.wallHalf, m.sx),
    check("upperWalls.depth (pavilion.side)", 2 * d.wallHalf, m.sy),
    check("upperWalls.base on gallery", d.galleryTop, m.zMin),
    check("upperWalls.top at lower eave", d.lowerEaveZ, m.zMax),
  ],
  sunWindows: (m, d) => [
    check("sunWindows.opening bottom", d.windowCentreZ - d.windowOpening / 2, m.zMin),
    check("sunWindows.opening top", d.windowCentreZ + d.windowOpening / 2, m.zMax),
    check("sunWindows.across (pavilion.side)", 2 * d.wallHalf, m.sx),
  ],
  lowerRoof: (m, d) => [
    check("lowerRoof.eave on walls", d.lowerEaveZ, m.zMin),
    check(
      "lowerRoof.span (+ flare + đầu đao)",
      2 * (d.lowerEaveHalf + roofTierReach(d, "lower")),
      m.sx,
      0.01,
    ),
  ],
  upperRoof: (m, d) => [
    check("upperRoof.neck on lower roof", d.lowerRoofTop, m.zMin),
    check("upperRoof.ridge cap top", d.ridgeZ, m.zMax),
    check(
      "upperRoof.span (+ flare + đầu đao)",
      2 * (d.upperEaveHalf + roofTierReach(d, "upper")),
      m.sx,
      0.01,
    ),
  ],
  roofOrnaments: (m, d) => [
    check("roofOrnaments.base on ridge cap", d.ridgeZ, m.zMin),
    check("roofOrnaments.top (overall.height)", d.overallHeight, m.zMax, 0.01),
  ],
};

/** Measured part sizes of Khuê Văn Các against its building data. */
export function kvcDimensionChecks(
  parts: Record<string, PartStats>,
  d: KvcDimensions,
): DimensionCheck[] {
  return KVC_PART_NAMES.flatMap((name) => {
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

/** Pipeline model of Khuê Văn Các, read from data/khue-van-cac.json. */
export function khueVanCacModel(data: KvcData = loadKvcData()): MonumentModel {
  const d = kvcDimensions(data);
  return {
    id: "khue-van-cac",
    partNames: KVC_PART_NAMES,
    closeupParts: KVC_PART_NAMES.filter((name) => name !== "plinth"),
    multiShellParts: Object.keys(KVC_MULTI_SHELL_PARTS),
    scripts: () => kvcScripts(d),
    semanticScripts: () =>
      Object.fromEntries(kvcParts(d).map((part) => [part.name, semanticPartScript(part)])),
    expectedDatums: () => kvcDatums(d),
    expectedEntryClearance: () => kvcEntryClearance(d),
    expectedComponents: (part) => KVC_MULTI_SHELL_PARTS[part as KvcPartName]?.(d) ?? 1,
    dimensionChecks: (parts) => kvcDimensionChecks(parts, d),
  };
}
