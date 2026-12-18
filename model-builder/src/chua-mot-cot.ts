import {
  PART_NAMES,
  generateScripts,
  generateSemanticScripts,
  type PartName,
} from "./generate";
import {
  BASE_PLINTH_MARGIN,
  POND_COPING_HEIGHT,
  POND_RAILING_HEIGHT,
  STEP_WALL_HEIGHT,
  STEP_WALL_THICKNESS,
  assemblyDimensions,
  loadBuildingData,
  modelDimensions,
  param,
  type BuildingData,
} from "./load-data";
import {
  dimensionCheck,
  type ClearanceZone,
  type DimensionCheck,
  type MonumentModel,
  type PartStats,
} from "./monument";
import { BEAM_HEIGHT } from "./parts/beams";
import { GATE_LEAF_BOTTOM_CLEARANCE } from "./parts/gate";
import {
  ROOF_CORNER_CAP_INSET,
  ROOF_CORNER_CAP_RISE,
  ROOF_CORNER_CAP_SIZE,
  ROOF_TILE_SURFACE_DROP,
} from "./parts/roof-tiles";
import {
  STEP_BUD_PROFILE,
  STEP_HEAD_POST_RISE,
  STEP_POST_SIZE,
} from "./parts/steps";
import { WALL_PANEL_HEIGHT } from "./parts/walls";

/** Parts shown in the pavilion closeup (structure, walls and roof). */
export const CLOSEUP_PARTS: PartName[] = [
  "struts",
  "floorFrame",
  "columns",
  "beams",
  "walls",
  "roofFrame",
  "roofTiles",
  "dauDao",
  "ridgeOrnament",
];

/** Headroom of the stair entry walkway above the pavilion floor (metres). */
export const ENTRY_HEADROOM = 1.8;
/** Lift of the walkway off the floor so it never grazes the deck itself. */
export const ENTRY_FLOOR_OFFSET = 0.01;

/** Datum heights of Chùa Một Cột derived from its building data. */
export function expectedDatums(data: BuildingData): Record<string, number> {
  const a = assemblyDimensions(data);
  return {
    waterZ: 0,
    bankTopZ: a.bankHeight,
    pillarTopZ: a.pillarHeight,
    floorTopZ: a.floorTopY,
    eaveZ: a.eaveZ,
    ridgeZ: a.roofRidgeZ,
  };
}

/**
 * The walkway from the top stair step straight to the shrine at the centre:
 * as wide as the stair, from the floor edge to the centre, with headroom.
 */
export function expectedEntryClearance(data: BuildingData): ClearanceZone[] {
  const a = assemblyDimensions(data);
  const half = a.stepsWidth / 2;
  const base = a.floorTopY + ENTRY_FLOOR_OFFSET;
  return [
    {
      id: "stair-entry",
      min: [-half, -a.floorHalf, base],
      max: [half, 0, a.floorTopY + ENTRY_HEADROOM],
    },
  ];
}

/** Expected shell count per part: corner finials are four separate members. */
export function expectedComponents(name: string, data: BuildingData): number {
  if (name === "dauDao") {
    return Math.max(1, assemblyDimensions(data).roofCornerCount);
  }
  return 1;
}

/** Measured part sizes of Chùa Một Cột against its building data. */
export function dimensionChecks(
  parts: Record<string, PartStats>,
  data: BuildingData,
): DimensionCheck[] {
  const d = modelDimensions(data);
  const a = assemblyDimensions(data);
  const checks: DimensionCheck[] = [];
  const add = (name: string, expected: number, actual: number, tolerance = 1e-6): void => {
    checks.push(dimensionCheck(name, expected, actual, tolerance));
  };
  const pond = parts.pond;
  const pillar = parts.pillar;
  const steps = parts.steps;
  const gate = parts.gate;
  const struts = parts.struts;
  const floorFrame = parts.floorFrame;
  const columns = parts.columns;
  const beams = parts.beams;
  const walls = parts.walls;
  const roofTiles = parts.roofTiles;
  const dauDao = parts.dauDao;
  const ridgeOrnament = parts.ridgeOrnament;
  if (
    pond === undefined ||
    pillar === undefined ||
    steps === undefined ||
    gate === undefined ||
    struts === undefined ||
    floorFrame === undefined ||
    columns === undefined ||
    beams === undefined ||
    walls === undefined ||
    roofTiles === undefined ||
    dauDao === undefined ||
    ridgeOrnament === undefined
  ) {
    return checks;
  }
  const budOverhang = Math.max(...STEP_BUD_PROFILE.map(([r]) => r)) - STEP_POST_SIZE / 2;
  add(
    "pond.width (pond.side + 2 × plinth margin)",
    d.pondSide + 2 * BASE_PLINTH_MARGIN,
    pond.size[0],
  );
  add(
    "pond.top (bankHeight + coping + railing)",
    d.bankHeight + POND_COPING_HEIGHT + POND_RAILING_HEIGHT,
    pond.bboxMax[2],
  );
  add("pillar.height", param(data, "pillar.height"), pillar.size[2]);
  add(
    "pillar.outer diameter (diameter + 2 × plinth projection)",
    d.pillarDiameter + 2 * param(data, "pillar.plinthProjection"),
    pillar.size[0],
  );
  add("pillar.base on pond floor", 0, pillar.bboxMin[2]);
  add("steps.base on pond floor", 0, steps.bboxMin[2]);
  add(
    "steps.width with both side walls and newel posts",
    d.stepsWidth + 2 * STEP_WALL_THICKNESS + 2 * budOverhang,
    steps.size[0],
  );
  add(
    "steps.top above floor (side wall + head post + bud)",
    d.floorTopY +
      STEP_WALL_HEIGHT +
      STEP_HEAD_POST_RISE +
      Math.max(...STEP_BUD_PROFILE.map(([, h]) => h)) -
      0.005,
    steps.bboxMax[2],
    1e-5,
  );
  add("gate.threshold on pond plinth", 0, gate.bboxMin[2]);
  add(
    "gate.top (bankHeight + leaf clearance + gate.height)",
    d.bankHeight + GATE_LEAF_BOTTOM_CLEARANCE + a.gateHeight,
    gate.bboxMax[2],
  );
  add("struts inside floor footprint", a.floorHalf, struts.bboxMax[0]);
  add("floorFrame.width (pavilion.side)", a.pavilionSide, floorFrame.size[0]);
  add("floorFrame.depth (pavilion.side)", a.pavilionSide, floorFrame.size[1]);
  add("floorFrame.beam underside", a.floorBeamBottomZ, floorFrame.bboxMin[2]);
  add("floorFrame.top", a.floorTopY, floorFrame.bboxMax[2]);
  add("columns.height (pavilion.floorToEave)", a.floorToEave, columns.size[2]);
  add("columns.base on floor", a.floorTopY, columns.bboxMin[2]);
  add("beams.base on eave", a.eaveZ, beams.bboxMin[2]);
  add("beams.top (eave + beam height)", a.eaveZ + BEAM_HEIGHT, beams.bboxMax[2]);
  add("walls.base on floor", a.floorTopY, walls.bboxMin[2]);
  add(
    "walls.top (floor + railing + lattice panel)",
    a.floorTopY + a.railingHeight + WALL_PANEL_HEIGHT,
    walls.bboxMax[2],
  );
  add("roofTiles.ridge top", a.roofRidgeZ, roofTiles.bboxMax[2]);
  add(
    "roofTiles.eave span (eaveSide + corner caps)",
    a.roofEaveSide + ROOF_CORNER_CAP_SIZE - 2 * ROOF_CORNER_CAP_INSET,
    roofTiles.size[0],
  );
  add(
    "roofTiles.eave underside near eave line",
    a.eaveZ - ROOF_TILE_SURFACE_DROP,
    roofTiles.bboxMin[2],
    0.03,
  );
  add(
    "dauDao.seat on eave corner caps",
    a.eaveZ + a.roofCornerLift + ROOF_CORNER_CAP_RISE,
    dauDao.bboxMin[2],
  );
  add("ridgeOrnament.base on ridge cap", a.roofRidgeZ, ridgeOrnament.bboxMin[2]);
  add(
    "ridgeOrnament.height (ridge.ornamentHeight)",
    a.roofRidgeZ + a.ridgeOrnamentHeight,
    ridgeOrnament.bboxMax[2],
    0.02,
  );
  add(
    "ridgeOrnament.length (ridge.ornamentLength)",
    a.ridgeOrnamentLength,
    ridgeOrnament.size[0],
    0.01,
  );
  return checks;
}

/** Pipeline model of Chùa Một Cột, read from data/chua-mot-cot.json. */
export function chuaMotCotModel(data: BuildingData = loadBuildingData()): MonumentModel {
  return {
    id: "chua-mot-cot",
    partNames: PART_NAMES,
    closeupParts: CLOSEUP_PARTS,
    multiShellParts: ["dauDao"],
    scripts: () => generateScripts(data),
    semanticScripts: () => generateSemanticScripts(data),
    expectedDatums: () => expectedDatums(data),
    expectedEntryClearance: () => expectedEntryClearance(data),
    expectedComponents: (part) => expectedComponents(part, data),
    dimensionChecks: (parts) => dimensionChecks(parts, data),
  };
}
