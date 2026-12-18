import {
  WOOD_MID,
  assemblyDimensions,
  fmt,
  materialOp,
  type AssemblyDimensions,
  type BuildingData,
} from "../load-data";
import {
  gableSpecs,
  mainSlopeAtX,
  mainSlopePoint,
  skirtPoint,
  type GableSpec,
  type Vec3,
} from "../roof-curve";
import { semanticMaterialOp } from "../semantic";
import { BEAM_HEIGHT } from "./beams";
import {
  ROOF_RIDGE_CAP_CENTER_HALF,
  ROOF_RIDGE_CAP_END_DROP,
  ROOF_RIDGE_CAP_HEIGHT,
  ROOF_TILE_SURFACE_DROP,
} from "./roof-tiles";

/** Roof frame member sizes (metres). */
export const ROOF_PLATE_WIDTH = 0.12;
export const ROOF_PLATE_HEIGHT = 0.1;
export const ROOF_RIDGE_BEAM_WIDTH = 0.12;
export const ROOF_RIDGE_BEAM_HEIGHT = 0.14;
export const ROOF_RAFTER_WIDTH = 0.08;
export const ROOF_RAFTER_DEPTH = 0.1;
export const ROOF_RAFTER_CLEARANCE = 0.09;
/** Main-slope rafter positions as fractions of the ridge half-length. */
export const ROOF_RAFTER_FRACTIONS = [-0.75, -0.375, 0, 0.375, 0.75];
/** Skirt rafter positions along the skirt eave, including both hip corners. */
export const ROOF_SKIRT_RAFTER_FRACTIONS = [-1, -0.5, 0, 0.5, 1];
export const ROOF_RAFTER_ROWS = 11;
export const ROOF_POST_SIZE = 0.08;
export const ROOF_POST_SEAT = 0.02;
export const ROOF_GABLE_OFFSET = 0.2;
/** Front thickness of the gable frame members along the ridge axis. */
export const ROOF_GABLE_BOARD = 0.06;
export const ROOF_GABLE_TIE_HEIGHT = 0.1;
export const ROOF_GABLE_TIE_LIFT = 0.02;
export const ROOF_GABLE_RAKE_WIDTH = 0.08;
/** Depth of the plaster rakes and tie from their front face inward. */
export const ROOF_GABLE_FRAME_DEPTH = 0.15;
/** Recess of the wooden infill board behind the gable frame plane. */
export const ROOF_GABLE_RECESS = 0.1;
/** Thickness of the solid wooden board closing the gable triangle. */
export const ROOF_GABLE_INFILL_THICKNESS = 0.045;
/** How far the plaster rakes lap inward over the wooden infill board. */
export const ROOF_GABLE_RAKE_OVERLAP = 0.015;
/** Gap kept between the tie ends and the plaster rake inner faces. */
export const ROOF_GABLE_TIE_INSET = 0.035;
/** Plan clearance kept between the infill corners and the hip bands. */
export const ROOF_GABLE_CORNER_CLEAR = 0.15;
/** Height above the gable base where the deep rake lap starts. */
export const ROOF_GABLE_RAKE_LAP_RISE = 0.11;
/** Relief of the carved lá đề panel in front of the infill board. */
export const ROOF_MEDALLION_PROUD = 0.035;
/** How far the carved panel laps back into the infill board. */
export const ROOF_MEDALLION_LAP = 0.02;
export const ROOF_MEDALLION_DROP = 0.32;
export const ROOF_MEDALLION_SAG = 0.09;
export const ROOF_MEDALLION_EDGE_GAP = 0.015;
export const ROOF_MEDALLION_ARC_SEGMENTS = 8;
/** Stepped outer bargeboard trim (bờ guột) along each rake (metres). */
export const ROOF_BARGEBOARD_WIDTH = 0.05;
export const ROOF_BARGEBOARD_DEPTH = 0.08;
export const ROOF_BARGEBOARD_PROUD = 0.02;
export const ROOF_BARGEBOARD_STEP_RISE = 0.24;
/** Exposed eave purlin swept under the rafter tails along the curved eaves. */
export const ROOF_PURLIN_INSET = 0.02;
export const ROOF_PURLIN_HALF = 0.04;
export const ROOF_PURLIN_SEGMENTS = 64;
export const ROOF_PURLIN_SAMPLES = 9;
/** Clearance kept between the cambered ridge-beam ends and the ridge cap. */
export const ROOF_RIDGE_BEAM_CLEARANCE = 0.002;

function gridLiteral(rows: Vec3[][]): string {
  const points = rows.map(
    (row) =>
      `[${row.map(([x, y, z]) => `(${fmt(x)}, ${fmt(y)}, ${fmt(z)})`).join(", ")}]`,
  );
  return `[${points.join(", ")}]`;
}

function rafterCenterZ(surfaceZ: number): number {
  return (
    surfaceZ -
    ROOF_TILE_SURFACE_DROP -
    ROOF_RAFTER_CLEARANCE -
    ROOF_RAFTER_DEPTH / 2
  );
}

/** Curved main-slope rafter strip at plan x. */
export function mainRafterDepths(d: AssemblyDimensions): number[] {
  const start = 0.06;
  const end = d.roofEaveHalf + 0.04;
  return Array.from(
    { length: ROOF_RAFTER_ROWS },
    (_, j) => start + ((end - start) * j) / (ROOF_RAFTER_ROWS - 1),
  );
}

export function mainRafterGrid(
  x: number,
  signY: 1 | -1,
  d: AssemblyDimensions,
): Vec3[][] {
  const left: Vec3[] = [];
  const right: Vec3[] = [];
  for (const depth of mainRafterDepths(d)) {
    for (const [target, off] of [
      [left, -ROOF_RAFTER_WIDTH / 2],
      [right, ROOF_RAFTER_WIDTH / 2],
    ] as [Vec3[], number][]) {
      const p = mainSlopeAtX(x + off, depth, signY, d);
      target.push([p[0], p[1], rafterCenterZ(p[2])]);
    }
  }
  return [left, right];
}

/**
 * Curved end-skirt rafter strip at constant skirt coordinate u: u = ±1 are
 * the two hip rafters that reach the upturned eave corners.
 */
export function skirtRafterGrid(
  u: number,
  signX: 1 | -1,
  d: AssemblyDimensions,
): Vec3[][] {
  const left: Vec3[] = [];
  const right: Vec3[] = [];
  const h = d.roofEaveHalf;
  const r = d.roofRidgeHalf;
  const tStart = 1.05;
  const tEnd = -0.04;
  for (let j = 0; j < ROOF_RAFTER_ROWS; j += 1) {
    const t = tStart + ((tEnd - tStart) * j) / (ROOF_RAFTER_ROWS - 1);
    const width = h + (r - h) * t;
    const halfU = ROOF_RAFTER_WIDTH / 2 / width;
    for (const [target, uOff] of [
      [left, -halfU],
      [right, halfU],
    ] as [Vec3[], number][]) {
      const p = skirtPoint(u + uOff, t, signX, d);
      target.push([p[0], p[1], rafterCenterZ(p[2])]);
    }
  }
  return [left, right];
}

/** Height of the rafter centreline where a post meets it. */
function mainPostTop(x: number, signY: 1 | -1, d: AssemblyDimensions): number {
  return rafterCenterZ(mainSlopeAtX(x, d.columnHalf, signY, d)[2]);
}

function skirtPostTop(y: number, signX: 1 | -1, d: AssemblyDimensions): number {
  const h = d.roofEaveHalf;
  const r = d.roofRidgeHalf;
  const t = (h - d.columnHalf) / (h - r);
  const width = h + (r - h) * t;
  return rafterCenterZ(skirtPoint(y / width, t, signX, d)[2]);
}

function postLine(x: number, y: number, bottom: number, top: number): string {
  const height = top - bottom;
  return `  box(${fmt(ROOF_POST_SIZE)}, ${fmt(ROOF_POST_SIZE)}, ${fmt(height)}, at=(${fmt(x)}, ${fmt(y)}, ${fmt(bottom + height / 2)}))`;
}

/**
 * Exposed eave purlin swept under the rafter tails along one curved eave
 * (main slopes face signY * Y, end skirts face signX * X).
 */
function eavePurlinLine(
  name: string,
  eave: "main" | "skirt",
  sign: 1 | -1,
  d: AssemblyDimensions,
): string {
  const points: Vec3[] = [];
  for (let i = 0; i < ROOF_PURLIN_SAMPLES; i += 1) {
    const u = -1 + (2 * i) / (ROOF_PURLIN_SAMPLES - 1);
    const p =
      eave === "main"
        ? mainSlopePoint(u, d.roofEaveHalf - ROOF_PURLIN_INSET, sign, d)
        : skirtPoint(u, ROOF_PURLIN_INSET / (d.roofEaveHalf - d.roofRidgeHalf), sign, d);
    points.push([p[0], p[1], rafterCenterZ(p[2])]);
  }
  const path = `[${points.map(([x, y, z]) => `(${fmt(x)}, ${fmt(y)}, ${fmt(z)})`).join(", ")}]`;
  return `_frame_purlin_${name} = sweep(frame_purlin_profile, nurbs(${path}, degree=3, segs=${ROOF_PURLIN_SEGMENTS}))`;
}

type GableLines = {
  all: string[];
  wood: string[];
  plaster: string[];
  names: string[];
};

/** (z, y) polygon of the carved lá đề panel under the gable apex. */
function medallionPolygon(g: GableSpec, edgeInset: number): [number, number][] {
  const slope = g.baseHalf / (g.apexZ - g.baseZ);
  const topZ = g.apexZ - edgeInset / slope;
  const sideZ = g.apexZ - ROOF_MEDALLION_DROP;
  const sideY = slope * ROOF_MEDALLION_DROP - edgeInset;
  const points: [number, number][] = [
    [topZ, 0],
    [sideZ, sideY],
  ];
  for (let i = 1; i <= ROOF_MEDALLION_ARC_SEGMENTS; i += 1) {
    const t = i / ROOF_MEDALLION_ARC_SEGMENTS;
    const y = sideY * Math.cos(Math.PI * t);
    const z = sideZ - ROOF_MEDALLION_SAG * Math.sin(Math.PI * t);
    points.push([z, y]);
  }
  return points;
}

function polygonLiteral(points: [number, number][]): string {
  return `[${points.map(([z, y]) => `(${fmt(z)}, ${fmt(y)})`).join(", ")}]`;
}

/**
 * Gable end: plaster rake bars and a wood tie tucked inside them, a solid wood
 * infill board recessed behind the rakes, stepped bờ guột bargeboard trim
 * along each rake and the carved lá đề panel hugging the apex.
 */
function gableLines(g: GableSpec, xPlane: number): GableLines {
  const tag = g.sign > 0 ? "p" : "n";
  const inward = -g.sign;
  const wood: string[] = [];
  const plaster: string[] = [];
  const frameFront = xPlane + g.sign * (ROOF_GABLE_BOARD / 2);
  const frameCenter = frameFront + inward * (ROOF_GABLE_FRAME_DEPTH / 2);
  const slopeRise = g.apexZ - g.baseZ;
  const slopeLen = Math.hypot(g.baseHalf, slopeRise);
  const slope = g.baseHalf / slopeRise;
  const normalY = slopeRise / slopeLen;
  const normalZ = g.baseHalf / slopeLen;
  const lapShift = ROOF_GABLE_RAKE_OVERLAP * (normalY + slope * normalZ);
  const tieBottom = g.baseZ + ROOF_GABLE_TIE_LIFT;
  const tieTop = tieBottom + ROOF_GABLE_TIE_HEIGHT;
  const tieHalf = slope * (g.apexZ - tieTop) - lapShift - ROOF_GABLE_TIE_INSET;
  wood.push(
    `_frame_gable_tie_${tag} = box(${fmt(ROOF_GABLE_FRAME_DEPTH)}, ${fmt(2 * tieHalf)}, ${fmt(ROOF_GABLE_TIE_HEIGHT)}, at=(${fmt(frameCenter)}, 0, ${fmt((tieBottom + tieTop) / 2)}))`,
  );
  for (const sy of [1, -1] as const) {
    const dy = sy * g.baseHalf;
    const dz = g.baseZ - g.apexZ;
    const len = Math.hypot(dy, dz);
    const alpha = (Math.atan2(-dy, dz) * 180) / Math.PI;
    const ny = (-dz * sy) / len;
    const nz = (dy * sy) / len;
    const offset = ROOF_GABLE_RAKE_WIDTH / 2 - ROOF_GABLE_RAKE_OVERLAP;
    const cy = dy / 2 + ny * offset;
    const cz = (g.apexZ + g.baseZ) / 2 + nz * offset;
    const cutOuter = Math.abs(xPlane) - ROOF_GABLE_BOARD / 2;
    const cutCenterX = g.sign * (cutOuter - 0.3);
    const cutTop = g.baseZ + ROOF_GABLE_RAKE_LAP_RISE;
    const cutHeight = cutTop - g.baseZ + 0.5;
    plaster.push(
      `_frame_rake_${tag}_${sy > 0 ? "p" : "n"} = box(${fmt(ROOF_GABLE_FRAME_DEPTH)}, ${fmt(ROOF_GABLE_RAKE_WIDTH)}, ${fmt(len)}) | rot(${fmt(alpha)}, 0, 0) | move(${fmt(frameCenter)}, ${fmt(cy)}, ${fmt(cz)}) | cut(box(0.6, 4, ${fmt(cutHeight)}, at=(${fmt(cutCenterX)}, 0, ${fmt(cutTop - cutHeight / 2)})))`,
    );
    const trimOffset =
      ROOF_GABLE_RAKE_WIDTH - ROOF_GABLE_RAKE_OVERLAP + ROOF_BARGEBOARD_WIDTH / 2 - 0.015;
    const ty = dy / 2 + ny * trimOffset;
    const tz = (g.apexZ + g.baseZ) / 2 + nz * trimOffset;
    const trimX = frameFront - g.sign * ROOF_BARGEBOARD_PROUD;
    const trimTop = g.baseZ + ROOF_BARGEBOARD_STEP_RISE;
    const trimCutHeight = trimTop - g.baseZ + 0.5;
    plaster.push(
      `_frame_barge_${tag}_${sy > 0 ? "p" : "n"} = box(${fmt(ROOF_BARGEBOARD_DEPTH)}, ${fmt(ROOF_BARGEBOARD_WIDTH)}, ${fmt(len)}) | rot(${fmt(alpha)}, 0, 0) | move(${fmt(trimX)}, ${fmt(ty)}, ${fmt(tz)}) | cut(box(0.6, 4, ${fmt(trimCutHeight)}, at=(${fmt(cutCenterX)}, 0, ${fmt(trimTop - trimCutHeight / 2)})))`,
    );
  }
  const boardFront = xPlane + inward * ROOF_GABLE_RECESS;
  const boardCenter = boardFront + inward * (ROOF_GABLE_INFILL_THICKNESS / 2);
  const boardHalf = ROOF_GABLE_INFILL_THICKNESS / 2;
  const boardBack =
    Math.abs(xPlane) - ROOF_GABLE_RECESS - ROOF_GABLE_INFILL_THICKNESS;
  const cornerHalf = Math.min(g.baseHalf, boardBack - ROOF_GABLE_CORNER_CLEAR);
  const slopeMeetZ = g.apexZ - cornerHalf / slope;
  wood.push(
    `_frame_gable_board_${tag} = extrude2d([(${fmt(g.baseZ)}, ${fmt(-cornerHalf)}), (${fmt(g.baseZ)}, ${fmt(cornerHalf)}), (${fmt(slopeMeetZ)}, ${fmt(cornerHalf)}), (${fmt(g.apexZ)}, 0), (${fmt(slopeMeetZ)}, ${fmt(-cornerHalf)})], ${fmt(-boardHalf)}, ${fmt(boardHalf)}) | rot(0, -90, 0) | move(${fmt(boardCenter)}, 0, 0)`,
  );
  const medFront = boardFront - inward * ROOF_MEDALLION_PROUD;
  const medBack = boardFront + inward * ROOF_MEDALLION_LAP;
  const medCenter = (medFront + medBack) / 2;
  const medHalf = (ROOF_MEDALLION_PROUD + ROOF_MEDALLION_LAP) / 2;
  const medInset = lapShift + ROOF_MEDALLION_EDGE_GAP;
  wood.push(
    `_frame_medallion_${tag} = extrude2d(${polygonLiteral(medallionPolygon(g, medInset))}, ${fmt(-medHalf)}, ${fmt(medHalf)}) | rot(0, -90, 0) | move(${fmt(medCenter)}, 0, 0)`,
  );
  return {
    all: [
      wood[0] ?? "",
      ...plaster,
      wood[1] ?? "",
      wood[2] ?? "",
    ],
    wood,
    plaster,
    names: [
      `_frame_gable_tie_${tag}`,
      `_frame_rake_${tag}_p`,
      `_frame_rake_${tag}_n`,
      `_frame_barge_${tag}_p`,
      `_frame_barge_${tag}_n`,
      `_frame_gable_board_${tag}`,
      `_frame_medallion_${tag}`,
    ],
  };
}

type RoofFrameParts = {
  header: string[];
  wood: string[];
  plaster: string[];
  gableNames: string[];
};

/** Geometry definitions for the roof frame, grouped by semantic material. */
function roofFrameParts(data: BuildingData): RoofFrameParts {
  const d = assemblyDimensions(data);
  const plateBottom = d.eaveZ + BEAM_HEIGHT;
  const plateTop = plateBottom + ROOF_PLATE_HEIGHT;
  const plateZ = plateBottom + ROOF_PLATE_HEIGHT / 2;
  const span = 2 * d.columnHalf;
  const off = d.columnHalf;
  const rafters: string[] = [];
  const wood: string[] = [];
  ROOF_RAFTER_FRACTIONS.forEach((fraction, i) => {
    const x = fraction * d.roofRidgeHalf;
    for (const [name, grid] of [
      [`_frame_rafter_mp_${i}`, mainRafterGrid(x, 1, d)],
      [`_frame_rafter_mn_${i}`, mainRafterGrid(x, -1, d)],
    ] as [string, Vec3[][]][]) {
      rafters.push(`${name} = sheet(${gridLiteral(grid)}, t=${fmt(ROOF_RAFTER_DEPTH)})`);
      wood.push(name);
    }
  });
  ROOF_SKIRT_RAFTER_FRACTIONS.forEach((u, i) => {
    for (const [name, grid] of [
      [`_frame_rafter_sp_${i}`, skirtRafterGrid(u, 1, d)],
      [`_frame_rafter_sn_${i}`, skirtRafterGrid(u, -1, d)],
    ] as [string, Vec3[][]][]) {
      rafters.push(`${name} = sheet(${gridLiteral(grid)}, t=${fmt(ROOF_RAFTER_DEPTH)})`);
      wood.push(name);
    }
  });
  const posts: string[] = [];
  ROOF_RAFTER_FRACTIONS.forEach((fraction) => {
    const at = fraction * d.roofRidgeHalf;
    posts.push(
      postLine(at, off, plateTop - ROOF_POST_SEAT, mainPostTop(at, 1, d)),
      postLine(at, -off, plateTop - ROOF_POST_SEAT, mainPostTop(at, -1, d)),
    );
  });
  ROOF_SKIRT_RAFTER_FRACTIONS.forEach((u) => {
    const at = u * d.columnHalf;
    posts.push(
      postLine(off, at, plateTop - ROOF_POST_SEAT, skirtPostTop(at, 1, d)),
      postLine(-off, at, plateTop - ROOF_POST_SEAT, skirtPostTop(at, -1, d)),
    );
  });
  const purlins = [
    eavePurlinLine("mp", "main", 1, d),
    eavePurlinLine("mn", "main", -1, d),
    eavePurlinLine("sp", "skirt", 1, d),
    eavePurlinLine("sn", "skirt", -1, d),
  ];
  const ridgeHalfLen =
    d.roofRidgeHalf + ROOF_GABLE_OFFSET - ROOF_GABLE_RECESS;
  const ridgeBeamTop = d.roofRidgeZ - ROOF_RIDGE_CAP_HEIGHT;
  const ridgeBeamZ = ridgeBeamTop - ROOF_RIDGE_BEAM_HEIGHT / 2;
  const capHalf = d.roofRidgeHalf - 0.02;
  const sideStart = ROOF_RIDGE_CAP_CENTER_HALF - 0.02;
  const capSideLen = capHalf - sideStart;
  const sideAngle = (Math.atan2(ROOF_RIDGE_CAP_END_DROP, capSideLen) * 180) / Math.PI;
  const beamSideStart = sideStart + 0.01;
  const beamSideLen = (ridgeHalfLen - beamSideStart) / Math.cos((sideAngle * Math.PI) / 180);
  const beamSideMidX = (beamSideStart + ridgeHalfLen) / 2;
  const beamSideTopZ =
    ridgeBeamTop -
    ROOF_RIDGE_CAP_END_DROP * ((beamSideMidX - sideStart) / capSideLen) -
    ROOF_RIDGE_BEAM_CLEARANCE;
  const beamSideMidZ = beamSideTopZ - ROOF_RIDGE_BEAM_HEIGHT / 2;
  const ridgeLines = [
    "",
    "# Ridge beam under the ridge cap, its top following the cap camber.",
    `_frame_ridge = box(${fmt(2 * ROOF_RIDGE_CAP_CENTER_HALF)}, ${fmt(ROOF_RIDGE_BEAM_WIDTH)}, ${fmt(ROOF_RIDGE_BEAM_HEIGHT)}, at=(0, 0, ${fmt(ridgeBeamZ)}))`,
    `  | add(box(${fmt(beamSideLen)}, ${fmt(ROOF_RIDGE_BEAM_WIDTH)}, ${fmt(ROOF_RIDGE_BEAM_HEIGHT)}) | rot(0, ${fmt(sideAngle)}, 0) | move(${fmt(beamSideMidX)}, 0, ${fmt(beamSideMidZ)}))`,
    `  | add(box(${fmt(beamSideLen)}, ${fmt(ROOF_RIDGE_BEAM_WIDTH)}, ${fmt(ROOF_RIDGE_BEAM_HEIGHT)}) | rot(0, ${fmt(-sideAngle)}, 0) | move(${fmt(-beamSideMidX)}, 0, ${fmt(beamSideMidZ)}))`,
  ];
  const gableLinesAll: string[] = [];
  const gableNames: string[] = [];
  const plaster: string[] = [];
  for (const g of gableSpecs(d)) {
    const xPlane = g.sign * (d.roofRidgeHalf + ROOF_GABLE_OFFSET);
    const lines = gableLines(g, xPlane);
    gableLinesAll.push(...lines.all);
    gableNames.push(...lines.names);
    wood.push(...lines.wood.map((line) => line.split(" = ")[0] ?? ""));
    plaster.push(...lines.plaster.map((line) => line.split(" = ")[0] ?? ""));
  }
  const header = [
    'units("m")',
    `roof_plate_z = ${fmt(plateZ)}`,
    `roof_plate_h = ${fmt(ROOF_PLATE_HEIGHT)}`,
    `roof_plate_w = ${fmt(ROOF_PLATE_WIDTH)}`,
    `frame_purlin_profile = [(${fmt(ROOF_PURLIN_HALF)}, ${fmt(ROOF_PURLIN_HALF)}), (${fmt(-ROOF_PURLIN_HALF)}, ${fmt(ROOF_PURLIN_HALF)}), (${fmt(-ROOF_PURLIN_HALF)}, ${fmt(-ROOF_PURLIN_HALF)}), (${fmt(ROOF_PURLIN_HALF)}, ${fmt(-ROOF_PURLIN_HALF)})]`,
    "",
    "# Wall plates on the beam heads carrying the rafters.",
    "_frame_plates = [",
    `  box(${fmt(span)}, ${fmt(ROOF_PLATE_WIDTH)}, ${fmt(ROOF_PLATE_HEIGHT)}, at=(0, ${fmt(off)}, ${fmt(plateZ)})),`,
    `  box(${fmt(span)}, ${fmt(ROOF_PLATE_WIDTH)}, ${fmt(ROOF_PLATE_HEIGHT)}, at=(0, ${fmt(-off)}, ${fmt(plateZ)})),`,
    `  box(${fmt(ROOF_PLATE_WIDTH)}, ${fmt(span)}, ${fmt(ROOF_PLATE_HEIGHT)}, at=(${fmt(off)}, 0, ${fmt(plateZ)})),`,
    `  box(${fmt(ROOF_PLATE_WIDTH)}, ${fmt(span)}, ${fmt(ROOF_PLATE_HEIGHT)}, at=(${fmt(-off)}, 0, ${fmt(plateZ)}))`,
    "]",
    "",
    "# Curved rafters on the four slopes, resting on short posts on the plates,",
    "# with exposed rui tails and swept eave purlins under the soffit.",
    ...rafters,
    "_frame_posts = [",
    ...posts.map((line) => `${line},`),
    "]",
    ...purlins,
    ...ridgeLines,
    "",
    "# Two gable ends with plaster rakes, stepped bờ guột bargeboards, recessed",
    "# wood infill and carved medallion.",
    ...gableLinesAll,
  ];
  wood.unshift("_frame_plates", "_frame_posts", "_frame_purlin_mp", "_frame_purlin_mn", "_frame_purlin_sp", "_frame_purlin_sn", "_frame_ridge");
  return { header, wood, plaster, gableNames };
}

/** Sculta-Pipe source for the roof plates, rafters, ridge beam and gables. */
export function roofFrameScript(data: BuildingData): string {
  const parts = roofFrameParts(data);
  const rafterNames = parts.wood.filter((name) => name.startsWith("_frame_rafter_"));
  return [
    ...parts.header,
    "",
    "roofFrame = _frame_plates",
    "  | add(_frame_posts)",
    `  | add([${rafterNames.join(", ")}])`,
    "  | add(_frame_ridge)",
    "  | add([_frame_purlin_mp, _frame_purlin_mn, _frame_purlin_sp, _frame_purlin_sn])",
    `  | add([${parts.gableNames.join(", ")}])`,
    "  | unwrap()",
    materialOp(WOOD_MID),
    "",
  ].join("\n");
}

/**
 * Semantic export source: the rafters, plates, posts, purlins, ridge beam and
 * carved gable boards are lim wood, while the triangular bargeboard trim is
 * lime plaster. The union of the sub-meshes is the same solid as
 * {@link roofFrameScript}.
 */
export function roofFrameSemanticScript(data: BuildingData): string {
  const parts = roofFrameParts(data);
  const rafterNames = parts.wood.filter((name) => name.startsWith("_frame_rafter_"));
  const woodBoards = parts.wood.filter(
    (name) =>
      name.startsWith("_frame_gable_") || name.startsWith("_frame_medallion_"),
  );
  return [
    ...parts.header,
    "",
    "roofFrame__lim_wood = _frame_plates",
    "  | add(_frame_posts)",
    `  | add([${rafterNames.join(", ")}])`,
    "  | add(_frame_ridge)",
    "  | add([_frame_purlin_mp, _frame_purlin_mn, _frame_purlin_sp, _frame_purlin_sn])",
    `  | add([${woodBoards.join(", ")}])`,
    "  | unwrap()",
    semanticMaterialOp("lim_wood"),
    "",
    `roofFrame__lime_plaster = ${parts.plaster[0] ?? "_frame_rake_p_p"}`,
    `  | add([${parts.plaster.slice(1).join(", ")}])`,
    "  | unwrap()",
    semanticMaterialOp("lime_plaster"),
    "",
  ].join("\n");
}
