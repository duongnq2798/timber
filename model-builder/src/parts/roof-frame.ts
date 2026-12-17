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
  skirtPoint,
  type GableSpec,
  type Vec3,
} from "../roof-curve";
import { semanticMaterialOp } from "../semantic";
import { BEAM_HEIGHT } from "./beams";
import {
  ROOF_RIDGE_CAP_HEIGHT,
  ROOF_TILE_SURFACE_DROP,
} from "./roof-tiles";

/** Roof frame member sizes (metres). */
export const ROOF_PLATE_WIDTH = 0.12;
export const ROOF_PLATE_HEIGHT = 0.1;
export const ROOF_RIDGE_BEAM_WIDTH = 0.12;
export const ROOF_RIDGE_BEAM_HEIGHT = 0.14;
export const ROOF_RIDGE_BEAM_EXTENSION = 0.05;
export const ROOF_RAFTER_WIDTH = 0.08;
export const ROOF_RAFTER_DEPTH = 0.1;
export const ROOF_RAFTER_CLEARANCE = 0.09;
export const ROOF_RAFTER_FRACTIONS = [-0.75, -0.375, 0, 0.375, 0.75];
export const ROOF_RAFTER_ROWS = 9;
export const ROOF_POST_SIZE = 0.08;
export const ROOF_POST_SEAT = 0.02;
export const ROOF_GABLE_OFFSET = 0.2;
export const ROOF_GABLE_BOARD = 0.06;
export const ROOF_GABLE_TIE_HEIGHT = 0.1;
export const ROOF_GABLE_TIE_LIFT = 0.02;
export const ROOF_GABLE_RAKE_WIDTH = 0.08;
export const ROOF_KING_WIDTH = 0.06;
export const ROOF_MEDALLION_HOLE_RADIUS = 0.09;
export const ROOF_MEDALLION_SLOT_WIDTH = 0.03;
export const ROOF_MEDALLION_SLOT_HEIGHT = 0.12;
export const ROOF_MEDALLION_SLOT_FRACTION = 0.32;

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

/** Curved end-skirt rafter strip at plan y. */
export function skirtRafterGrid(
  y: number,
  signX: 1 | -1,
  d: AssemblyDimensions,
): Vec3[][] {
  const left: Vec3[] = [];
  const right: Vec3[] = [];
  const h = d.roofEaveHalf;
  const r = d.roofRidgeHalf;
  const tStart = 1.15;
  const tEnd = -0.04;
  for (let j = 0; j < ROOF_RAFTER_ROWS; j += 1) {
    const t = tStart + ((tEnd - tStart) * j) / (ROOF_RAFTER_ROWS - 1);
    const width = h + (r - h) * t;
    for (const [target, off] of [
      [left, -ROOF_RAFTER_WIDTH / 2],
      [right, ROOF_RAFTER_WIDTH / 2],
    ] as [Vec3[], number][]) {
      const p = skirtPoint((y + off) / width, t, signX, d);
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

type GableLines = {
  all: string[];
  wood: string[];
  plaster: string[];
  names: string[];
};

/** Gable frame boards, king post and openwork medallion at one ridge end. */
function gableLines(g: GableSpec, xPlane: number): GableLines {
  const tag = g.sign > 0 ? "p" : "n";
  const wood: string[] = [];
  const plaster: string[] = [];
  const tieZ = g.baseZ + ROOF_GABLE_TIE_LIFT + ROOF_GABLE_TIE_HEIGHT / 2;
  const tieLen = 2 * g.baseHalf + 2 * ROOF_GABLE_RAKE_WIDTH;
  wood.push(
    `_frame_gable_tie_${tag} = box(${fmt(ROOF_GABLE_BOARD)}, ${fmt(tieLen)}, ${fmt(ROOF_GABLE_TIE_HEIGHT)}, at=(${fmt(xPlane)}, 0, ${fmt(tieZ)}))`,
  );
  for (const sy of [1, -1] as const) {
    const dy = sy * g.baseHalf;
    const dz = g.baseZ - g.apexZ;
    const len = Math.hypot(dy, dz);
    const alpha = (Math.atan2(-dy, dz) * 180) / Math.PI;
    const ny = (-dz * sy) / len;
    const nz = (dy * sy) / len;
    const cy = dy / 2 + ny * (ROOF_GABLE_RAKE_WIDTH / 2);
    const cz = (g.apexZ + g.baseZ) / 2 + nz * (ROOF_GABLE_RAKE_WIDTH / 2);
    plaster.push(
      `_frame_rake_${tag}_${sy > 0 ? "p" : "n"} = box(${fmt(ROOF_GABLE_BOARD)}, ${fmt(ROOF_GABLE_RAKE_WIDTH)}, ${fmt(len)}) | rot(${fmt(alpha)}, 0, 0) | move(${fmt(xPlane)}, ${fmt(cy)}, ${fmt(cz)})`,
    );
  }
  const kingBottom = g.baseZ + ROOF_GABLE_TIE_LIFT + ROOF_GABLE_TIE_HEIGHT / 2;
  const kingTop = g.apexZ + 0.04;
  const kingH = kingTop - kingBottom;
  wood.push(
    `_frame_king_${tag} = box(${fmt(ROOF_GABLE_BOARD)}, ${fmt(ROOF_KING_WIDTH)}, ${fmt(kingH)}, at=(${fmt(xPlane)}, 0, ${fmt(kingBottom + kingH / 2)}))`,
  );
  const hole = `cyl(${fmt(ROOF_MEDALLION_HOLE_RADIUS)}, 0.3, segs=24, axis=x) | move(${fmt(xPlane)}, 0, ${fmt(g.medallionCenterZ)})`;
  const slotY = g.medallionWidth * ROOF_MEDALLION_SLOT_FRACTION;
  wood.push(
    `_frame_medallion_${tag} = box(${fmt(ROOF_GABLE_BOARD)}, ${fmt(g.medallionWidth)}, ${fmt(g.medallionHeight)}, at=(${fmt(xPlane)}, 0, ${fmt(g.medallionCenterZ)}))` +
      ` | cut(${hole})` +
      ` | cut(box(0.3, ${fmt(ROOF_MEDALLION_SLOT_WIDTH)}, ${fmt(ROOF_MEDALLION_SLOT_HEIGHT)}, at=(${fmt(xPlane)}, ${fmt(slotY)}, ${fmt(g.medallionCenterZ)})))` +
      ` | cut(box(0.3, ${fmt(ROOF_MEDALLION_SLOT_WIDTH)}, ${fmt(ROOF_MEDALLION_SLOT_HEIGHT)}, at=(${fmt(xPlane)}, ${fmt(-slotY)}, ${fmt(g.medallionCenterZ)})))`,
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
      `_frame_king_${tag}`,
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
      [`_frame_rafter_sp_${i}`, skirtRafterGrid(x, 1, d)],
      [`_frame_rafter_sn_${i}`, skirtRafterGrid(x, -1, d)],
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
      postLine(off, at, plateTop - ROOF_POST_SEAT, skirtPostTop(at, 1, d)),
      postLine(-off, at, plateTop - ROOF_POST_SEAT, skirtPostTop(at, -1, d)),
    );
  });
  const ridgeHalfLen = d.roofRidgeHalf + ROOF_GABLE_OFFSET + ROOF_RIDGE_BEAM_EXTENSION;
  const ridgeBeamTop = d.roofRidgeZ - ROOF_RIDGE_CAP_HEIGHT;
  const ridgeBeamZ = ridgeBeamTop - ROOF_RIDGE_BEAM_HEIGHT / 2;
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
    "",
    "# Wall plates on the beam heads carrying the rafters.",
    "_frame_plates = [",
    `  box(${fmt(span)}, ${fmt(ROOF_PLATE_WIDTH)}, ${fmt(ROOF_PLATE_HEIGHT)}, at=(0, ${fmt(off)}, ${fmt(plateZ)})),`,
    `  box(${fmt(span)}, ${fmt(ROOF_PLATE_WIDTH)}, ${fmt(ROOF_PLATE_HEIGHT)}, at=(0, ${fmt(-off)}, ${fmt(plateZ)})),`,
    `  box(${fmt(ROOF_PLATE_WIDTH)}, ${fmt(span)}, ${fmt(ROOF_PLATE_HEIGHT)}, at=(${fmt(off)}, 0, ${fmt(plateZ)})),`,
    `  box(${fmt(ROOF_PLATE_WIDTH)}, ${fmt(span)}, ${fmt(ROOF_PLATE_HEIGHT)}, at=(${fmt(-off)}, 0, ${fmt(plateZ)}))`,
    "]",
    "",
    "# Curved rafters on the four slopes, resting on short posts on the plates.",
    ...rafters,
    "_frame_posts = [",
    ...posts.map((line) => `${line},`),
    "]",
    "",
    "# Ridge beam under the ridge cap.",
    `_frame_ridge = box(${fmt(2 * ridgeHalfLen)}, ${fmt(ROOF_RIDGE_BEAM_WIDTH)}, ${fmt(ROOF_RIDGE_BEAM_HEIGHT)}, at=(0, 0, ${fmt(ridgeBeamZ)}))`,
    "",
    "# Two open gable frames with bargeboards, king post and carved medallion.",
    ...gableLinesAll,
  ];
  wood.unshift("_frame_plates", "_frame_posts", "_frame_ridge");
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
    `  | add([${parts.gableNames.join(", ")}])`,
    "  | unwrap()",
    materialOp(WOOD_MID),
    "",
  ].join("\n");
}

/**
 * Semantic export source: the rafters, plates, posts, ridge beam and carved
 * gable boards are lim wood, while the triangular bargeboard trim is lime
 * plaster. The union of the sub-meshes is the same solid as
 * {@link roofFrameScript}.
 */
export function roofFrameSemanticScript(data: BuildingData): string {
  const parts = roofFrameParts(data);
  const rafterNames = parts.wood.filter((name) => name.startsWith("_frame_rafter_"));
  const woodBoards = parts.wood.filter((name) => name.startsWith("_frame_gable_") || name.startsWith("_frame_king_") || name.startsWith("_frame_medallion_"));
  return [
    ...parts.header,
    "",
    "roofFrame__lim_wood = _frame_plates",
    "  | add(_frame_posts)",
    `  | add([${rafterNames.join(", ")}])`,
    "  | add(_frame_ridge)",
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
