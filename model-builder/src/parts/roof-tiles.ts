import {
  WOOD_DARK,
  assemblyDimensions,
  fmt,
  materialOp,
  type AssemblyDimensions,
  type BuildingData,
} from "../load-data";
import {
  juzheBump,
  mainSlopeAtX,
  mainSlopePoint,
  roofSagLower,
  skirtPoint,
  type Vec3,
} from "../roof-curve";
import { semanticMaterialOp } from "../semantic";

/** Roof tile sheet, ridge cap and trim sizes (metres). */
export const ROOF_TILE_THICKNESS = 0.05;
export const ROOF_TILE_SURFACE_DROP = ROOF_TILE_THICKNESS / 2;
/** Dense grid resolution for silky double-curved tile sheets. */
export const ROOF_MAIN_GRID_U = 14;
/** Main-slope depth rows per half (the ridge-to-gable and gable-to-eave spans). */
export const ROOF_MAIN_GRID_HALF = 7;
export const ROOF_SKIRT_GRID_U = 12;
export const ROOF_SKIRT_GRID_T = 8;
export const ROOF_RIDGE_CAP_WIDTH = 0.18;
export const ROOF_RIDGE_CAP_HEIGHT = 0.12;
export const ROOF_RIDGE_CAP_INSET = 0.02;
export const ROOF_RIDGE_CAP_BEVEL = 0.02;
/** Half-length of the level central ridge cap crest (metres). */
export const ROOF_RIDGE_CAP_CENTER_HALF = 0.35;
/** Gentle camber drop of the ridge cap ends (metres), keeping the crest at the centre. */
export const ROOF_RIDGE_CAP_END_DROP = 0.02;
export const ROOF_HIP_BAND_HALF = 0.06;
export const ROOF_HIP_BAND_RAISE = 0.1;
export const ROOF_HIP_BAND_EDGE_RAISE = 0.03;
export const ROOF_HIP_BAND_THICKNESS = 0.06;
export const ROOF_HIP_BAND_STEPS = 11;
export const ROOF_HIP_BAND_EXTEND = 0;
export const ROOF_RIB_FRACTIONS = [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75];
export const ROOF_RIB_HALF_WIDTH = 0.022;
export const ROOF_RIB_RAISE = 0.02;
export const ROOF_RIB_THICKNESS = 0.04;
export const ROOF_RIB_ROWS = 8;
/** Raised eave drip-edge trim along all four eaves (metres). */
export const ROOF_DRIP_WIDTH = 0.06;
export const ROOF_DRIP_RAISE = 0.03;
export const ROOF_DRIP_THICKNESS = 0.05;
export const ROOF_CORNER_CAP_SIZE = 0.24;
export const ROOF_CORNER_CAP_HEIGHT = 0.08;
export const ROOF_CORNER_CAP_INSET = 0.04;
export const ROOF_CORNER_CAP_RISE = 0.14;
export const ROOF_CORNER_CAP_BEVEL = 0.02;

/** Tile centre surface point: the roof surface dropped half the tile thickness. */
function tilePoint(point: Vec3): Vec3 {
  return [point[0], point[1], point[2] - ROOF_TILE_SURFACE_DROP];
}

function pointLine(points: Vec3[]): string {
  return `[${points.map(([x, y, z]) => `(${fmt(x)}, ${fmt(y)}, ${fmt(z)})`).join(", ")}]`;
}

function gridLiteral(rows: Vec3[][]): string {
  return `[${rows.map(pointLine).join(", ")}]`;
}

/** Grid rows of one main slope sheet (rows along depth, columns along u). */
export function mainSlopeDepths(d: AssemblyDimensions): number[] {
  const r = d.roofRidgeHalf;
  const h = d.roofEaveHalf;
  const depths: number[] = [];
  for (let j = 0; j < ROOF_MAIN_GRID_HALF; j += 1) {
    depths.push((r * j) / ROOF_MAIN_GRID_HALF);
  }
  for (let j = 0; j <= ROOF_MAIN_GRID_HALF; j += 1) {
    depths.push(r + ((h - r) * j) / ROOF_MAIN_GRID_HALF);
  }
  return depths;
}

export function mainSlopeGrid(
  signY: 1 | -1,
  d: AssemblyDimensions,
): Vec3[][] {
  const rows: Vec3[][] = [];
  for (const depth of mainSlopeDepths(d)) {
    const row: Vec3[] = [];
    for (let i = 0; i <= ROOF_MAIN_GRID_U; i += 1) {
      const u = -1 + (2 * i) / ROOF_MAIN_GRID_U;
      row.push(tilePoint(mainSlopePoint(u, depth, signY, d)));
    }
    rows.push(row);
  }
  return rows;
}

/** Grid rows of one end skirt sheet (rows along t, columns along u). */
export function skirtGrid(signX: 1 | -1, d: AssemblyDimensions): Vec3[][] {
  const rows: Vec3[][] = [];
  for (let j = 0; j <= ROOF_SKIRT_GRID_T; j += 1) {
    const t = j / ROOF_SKIRT_GRID_T;
    const row: Vec3[] = [];
    for (let i = 0; i <= ROOF_SKIRT_GRID_U; i += 1) {
      const u = -1 + (2 * i) / ROOF_SKIRT_GRID_U;
      row.push(tilePoint(skirtPoint(u, t, signX, d)));
    }
    rows.push(row);
  }
  return rows;
}

/**
 * Raised drip-edge strip along one main eave: two depth rows at the eave edge
 * following the smooth qǐqiào eave curve, thickened into a crisp lip.
 */
function mainDripGrid(signY: 1 | -1, d: AssemblyDimensions): Vec3[][] {
  const h = d.roofEaveHalf;
  const rows: Vec3[][] = [];
  for (const depth of [h - ROOF_DRIP_WIDTH, h]) {
    const row: Vec3[] = [];
    for (let i = 0; i <= ROOF_MAIN_GRID_U; i += 1) {
      const u = -1 + (2 * i) / ROOF_MAIN_GRID_U;
      const p = mainSlopePoint(u, depth, signY, d);
      row.push([p[0], p[1], p[2] - ROOF_TILE_SURFACE_DROP + ROOF_DRIP_RAISE]);
    }
    rows.push(row);
  }
  return rows;
}

/** Raised drip-edge strip along one skirt eave (facing signX * X). */
function skirtDripGrid(signX: 1 | -1, d: AssemblyDimensions): Vec3[][] {
  const h = d.roofEaveHalf;
  const r = d.roofRidgeHalf;
  const tMax = ROOF_DRIP_WIDTH / (h - r);
  const rows: Vec3[][] = [];
  for (const t of [0, tMax]) {
    const row: Vec3[] = [];
    for (let i = 0; i <= ROOF_SKIRT_GRID_U; i += 1) {
      const u = -1 + (2 * i) / ROOF_SKIRT_GRID_U;
      const p = skirtPoint(u, t, signX, d);
      row.push([p[0], p[1], p[2] - ROOF_TILE_SURFACE_DROP + ROOF_DRIP_RAISE]);
    }
    rows.push(row);
  }
  return rows;
}

/** Three-column peaked hip band running from the gable base to the eave corner. */
export function hipBandGrid(
  sx: 1 | -1,
  sy: 1 | -1,
  d: AssemblyDimensions,
): Vec3[][] {
  const r = d.roofRidgeHalf;
  const h = d.roofEaveHalf;
  const a: Vec3 = [sx * r, sy * r, d.roofGableBaseZ];
  const b: Vec3 = [sx * h, sy * h, d.eaveZ + d.roofCornerLift];
  const sag = roofSagLower(d);
  const perp: [number, number] = [(-sy * Math.SQRT1_2), sx * Math.SQRT1_2];
  const left: Vec3[] = [];
  const centre: Vec3[] = [];
  const right: Vec3[] = [];
  for (let i = 0; i < ROOF_HIP_BAND_STEPS; i += 1) {
    const t =
      -ROOF_HIP_BAND_EXTEND +
      ((1 + 2 * ROOF_HIP_BAND_EXTEND) * i) / (ROOF_HIP_BAND_STEPS - 1);
    const cx = a[0] + (b[0] - a[0]) * t;
    const cy = a[1] + (b[1] - a[1]) * t;
    const cz =
      a[2] +
      (b[2] - a[2]) * t -
      sag * juzheBump(t) -
      ROOF_TILE_SURFACE_DROP;
    const ox = perp[0] * ROOF_HIP_BAND_HALF;
    const oy = perp[1] * ROOF_HIP_BAND_HALF;
    left.push([cx + ox, cy + oy, cz + ROOF_HIP_BAND_EDGE_RAISE]);
    centre.push([cx, cy, cz + ROOF_HIP_BAND_RAISE]);
    right.push([cx - ox, cy - oy, cz + ROOF_HIP_BAND_EDGE_RAISE]);
  }
  return [left, centre, right];
}

/** Two-column rib strip following the surface from ridge (or gable) to eave. */
function mainRibGrid(
  x: number,
  signY: 1 | -1,
  d: AssemblyDimensions,
): Vec3[][] {
  const left: Vec3[] = [];
  const right: Vec3[] = [];
  const start = ROOF_RIDGE_CAP_WIDTH / 2 + 0.03;
  for (let j = 0; j < ROOF_RIB_ROWS; j += 1) {
    const depth = start + ((d.roofEaveHalf - start) * j) / (ROOF_RIB_ROWS - 1);
    for (const [target, xOff] of [
      [left, -ROOF_RIB_HALF_WIDTH],
      [right, ROOF_RIB_HALF_WIDTH],
    ] as [Vec3[], number][]) {
      const p = mainSlopeAtX(x + xOff, depth, signY, d);
      target.push([
        p[0],
        p[1],
        p[2] - ROOF_TILE_SURFACE_DROP + ROOF_RIB_RAISE,
      ]);
    }
  }
  return [left, right];
}

function skirtRibGrid(
  y: number,
  signX: 1 | -1,
  d: AssemblyDimensions,
): Vec3[][] {
  const left: Vec3[] = [];
  const right: Vec3[] = [];
  const h = d.roofEaveHalf;
  const r = d.roofRidgeHalf;
  for (let j = 0; j < ROOF_RIB_ROWS; j += 1) {
    const t = 1 - j / (ROOF_RIB_ROWS - 1);
    const width = h + (r - h) * t;
    for (const [target, yOff] of [
      [left, -ROOF_RIB_HALF_WIDTH],
      [right, ROOF_RIB_HALF_WIDTH],
    ] as [Vec3[], number][]) {
      const p = skirtPoint((y + yOff) / width, t, signX, d);
      target.push([
        p[0],
        p[1],
        p[2] - ROOF_TILE_SURFACE_DROP + ROOF_RIB_RAISE,
      ]);
    }
  }
  return [left, right];
}

type RoofTilesParts = {
  header: string[];
  terracotta: string[];
  plaster: string[];
};

const CORNERS: [1 | -1, 1 | -1][] = [
  [1, 1],
  [1, -1],
  [-1, -1],
  [-1, 1],
];

/** Geometry definitions for the roof tiles, grouped by semantic material. */
function roofTilesParts(data: BuildingData): RoofTilesParts {
  const d = assemblyDimensions(data);
  const t = ROOF_TILE_THICKNESS;
  const header: string[] = [
    'units("m")',
    `roof_tile_t = ${fmt(t)}`,
    "",
    "# Two long main slopes facing +y and -y, thickened curved sheets.",
    `_tiles_main_p = sheet(${gridLiteral(mainSlopeGrid(1, d))}, t=roof_tile_t)`,
    `_tiles_main_n = sheet(${gridLiteral(mainSlopeGrid(-1, d))}, t=roof_tile_t)`,
    "",
    "# Two lower hip skirts facing +x and -x, closing the gable ends.",
    `_tiles_skirt_p = sheet(${gridLiteral(skirtGrid(1, d))}, t=roof_tile_t)`,
    `_tiles_skirt_n = sheet(${gridLiteral(skirtGrid(-1, d))}, t=roof_tile_t)`,
  ];
  const terracotta = ["_tiles_main_p", "_tiles_main_n", "_tiles_skirt_p", "_tiles_skirt_n"];
  const plaster: string[] = [];
  const hipLines = ["", "# Four peaked hip bands (bờ chảy) along the corner lines."];
  CORNERS.forEach(([sx, sy], i) => {
    hipLines.push(
      `_tiles_hip_${i} = sheet(${gridLiteral(hipBandGrid(sx, sy, d))}, t=${fmt(ROOF_HIP_BAND_THICKNESS)})`,
    );
    plaster.push(`_tiles_hip_${i}`);
  });
  const ribLines = ["", "# Thin ribs running down each slope from the ridge to the eave."];
  ROOF_RIB_FRACTIONS.forEach((fraction, i) => {
    const x = fraction * d.roofRidgeHalf;
    const ribs: [string, Vec3[][]][] = [
      [`_tiles_rib_m_${i}`, mainRibGrid(x, 1, d)],
      [`_tiles_rib_n_${i}`, mainRibGrid(x, -1, d)],
      [`_tiles_srib_${i}`, skirtRibGrid(x, 1, d)],
      [`_tiles_srib_n_${i}`, skirtRibGrid(x, -1, d)],
    ];
    for (const [name, grid] of ribs) {
      ribLines.push(`${name} = sheet(${gridLiteral(grid)}, t=${fmt(ROOF_RIB_THICKNESS)})`);
      terracotta.push(name);
    }
  });
  const dripLines = [
    "",
    "# Raised eave drip-edge trim following all four upturned eaves.",
    `_tiles_drip_mp = sheet(${gridLiteral(mainDripGrid(1, d))}, t=${fmt(ROOF_DRIP_THICKNESS)})`,
    `_tiles_drip_mn = sheet(${gridLiteral(mainDripGrid(-1, d))}, t=${fmt(ROOF_DRIP_THICKNESS)})`,
    `_tiles_drip_sp = sheet(${gridLiteral(skirtDripGrid(1, d))}, t=${fmt(ROOF_DRIP_THICKNESS)})`,
    `_tiles_drip_sn = sheet(${gridLiteral(skirtDripGrid(-1, d))}, t=${fmt(ROOF_DRIP_THICKNESS)})`,
  ];
  terracotta.push(
    "_tiles_drip_mp",
    "_tiles_drip_mn",
    "_tiles_drip_sp",
    "_tiles_drip_sn",
  );
  const capHalf = d.roofRidgeHalf - ROOF_RIDGE_CAP_INSET;
  const capLen = 2 * capHalf;
  const capZ = d.roofRidgeZ - ROOF_RIDGE_CAP_HEIGHT / 2;
  const sideStart = ROOF_RIDGE_CAP_CENTER_HALF - 0.02;
  const sideLen = capHalf - sideStart;
  const sideAngle = (Math.atan2(ROOF_RIDGE_CAP_END_DROP, sideLen) * 180) / Math.PI;
  const sideMidX = (sideStart + capHalf) / 2;
  const sideMidZ = capZ - ROOF_RIDGE_CAP_END_DROP / 2;
  const cornerCapZ = d.eaveZ + d.roofCornerLift + ROOF_CORNER_CAP_RISE - ROOF_CORNER_CAP_HEIGHT / 2;
  const cornerX = d.roofEaveHalf - ROOF_CORNER_CAP_INSET;
  const trimLines = [
    "",
    "# Beveled ridge cap closing the ridge seam: a level central crest (top at",
    "# ridgeZ) with gently cambered ends, keeping the ornament contact flat.",
    `_tiles_cap = box(${fmt(2 * ROOF_RIDGE_CAP_CENTER_HALF)}, ${fmt(ROOF_RIDGE_CAP_WIDTH)}, ${fmt(ROOF_RIDGE_CAP_HEIGHT)}, at=(0, 0, ${fmt(capZ)})) | bevel(vertical, ${fmt(ROOF_RIDGE_CAP_BEVEL)})`,
    `  | add(box(${fmt(sideLen)}, ${fmt(ROOF_RIDGE_CAP_WIDTH)}, ${fmt(ROOF_RIDGE_CAP_HEIGHT)}) | bevel(vertical, ${fmt(ROOF_RIDGE_CAP_BEVEL)}) | rot(0, ${fmt(sideAngle)}, 0) | move(${fmt(sideMidX)}, 0, ${fmt(sideMidZ)}))`,
    `  | add(box(${fmt(sideLen)}, ${fmt(ROOF_RIDGE_CAP_WIDTH)}, ${fmt(ROOF_RIDGE_CAP_HEIGHT)}) | bevel(vertical, ${fmt(ROOF_RIDGE_CAP_BEVEL)}) | rot(0, ${fmt(-sideAngle)}, 0) | move(${fmt(-sideMidX)}, 0, ${fmt(sideMidZ)}))`,
    `_tiles_cap_len = ${fmt(capLen)}`,
    "",
    "# Four flat-topped corner blocks where the đầu đao finials seat.",
    "_tiles_corners = [",
    ...CORNERS.map(
      ([sx, sy]) =>
        `  box(${fmt(ROOF_CORNER_CAP_SIZE)}, ${fmt(ROOF_CORNER_CAP_SIZE)}, ${fmt(ROOF_CORNER_CAP_HEIGHT)}, at=(${fmt(sx * cornerX)}, ${fmt(sy * cornerX)}, ${fmt(cornerCapZ)})) | bevel(vertical, ${fmt(ROOF_CORNER_CAP_BEVEL)}),`,
    ),
    "]",
  ];
  plaster.push("_tiles_cap", "_tiles_corners");
  return {
    header: [...header, ...hipLines, ...ribLines, ...dripLines, ...trimLines],
    terracotta,
    plaster,
  };
}

/** Sculta-Pipe source for the four curved roof slopes, ribs and ridges. */
export function roofTilesScript(data: BuildingData): string {
  const parts = roofTilesParts(data);
  return [
    ...parts.header,
    "",
    "roofTiles = _tiles_main_p",
    "  | add(_tiles_main_n)",
    "  | add(_tiles_skirt_p)",
    "  | add(_tiles_skirt_n)",
    `  | add([${parts.plaster.slice(0, 4).join(", ")}])`,
    `  | add([${parts.terracotta.slice(4).join(", ")}])`,
    "  | add(_tiles_cap)",
    "  | add(_tiles_corners)",
    "  | unwrap()",
    materialOp(WOOD_DARK),
    "",
  ].join("\n");
}

/**
 * Semantic export source: the four curved tile slopes, their ribs and the
 * drip-edge trim are terracotta, while the hip bands, ridge cap and corner
 * blocks are lime plaster. The union of the sub-meshes is the same solid as
 * {@link roofTilesScript}.
 */
export function roofTilesSemanticScript(data: BuildingData): string {
  const parts = roofTilesParts(data);
  return [
    ...parts.header,
    "",
    "roofTiles__terracotta_tile = _tiles_main_p",
    "  | add(_tiles_main_n)",
    "  | add(_tiles_skirt_p)",
    "  | add(_tiles_skirt_n)",
    `  | add([${parts.terracotta.slice(4).join(", ")}])`,
    "  | unwrap()",
    semanticMaterialOp("terracotta_tile"),
    "",
    "roofTiles__lime_plaster = _tiles_hip_0",
    "  | add([_tiles_hip_1, _tiles_hip_2, _tiles_hip_3])",
    "  | add(_tiles_cap)",
    "  | add(_tiles_corners)",
    "  | unwrap()",
    semanticMaterialOp("lime_plaster"),
    "",
  ].join("\n");
}
