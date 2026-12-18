import {
  WOOD_MID,
  assemblyDimensions,
  fmt,
  materialOp,
  type AssemblyDimensions,
  type BuildingData,
  type WoodTone,
} from "../load-data";

/** Column radii and base-block sizes for corner and mid-side columns. */
export const COLUMN_RADIUS_LARGE = 0.11;
export const COLUMN_RADIUS_SECONDARY = 0.08;
export const COLUMN_BASE_SIZE_LARGE = 0.3;
export const COLUMN_BASE_SIZE_SECONDARY = 0.24;
export const COLUMN_BASE_HEIGHT = 0.08;
export const COLUMN_BASE_BEVEL = 0.015;
/** Low timber sill frame tying the eight column bases into one shell. */
export const COLUMN_SILL_WIDTH = 0.12;
export const COLUMN_SILL_HEIGHT = 0.08;
export const COLUMN_SILL_BEVEL = 0.01;
export const COLUMN_SEGMENTS = 24;
/** Two-tier bracket arms under the eave at each column head (metres). */
export const BRACKET_WIDTH = 0.1;
export const BRACKET_TIER_HEIGHT = 0.12;
export const BRACKET_LOWER_LENGTH = 0.55;
export const BRACKET_UPPER_LENGTH = 0.28;
export const BRACKET_LOWER_DROP = 0.24;
export const BRACKET_UPPER_DROP = 0.12;

/** Margin kept between a main column surface and the stair-wide entry corridor. */
export const COLUMN_ENTRY_MARGIN = 0.04;

export type ColumnPlacement = {
  x: number;
  y: number;
  radius: number;
  baseSize: number;
  outwardX: number;
  outwardY: number;
  planAngleDeg: number;
  large: boolean;
};

/**
 * Half-span of the inner square of main columns (cột cái): far enough apart
 * that the stair-wide corridor between them stays clear, never past the outer
 * corner columns.
 */
export function innerColumnHalf(d: AssemblyDimensions): number {
  const clearHalf = d.stepsWidth / 2;
  const inner = clearHalf + COLUMN_RADIUS_LARGE + COLUMN_ENTRY_MARGIN;
  const limit = d.columnHalf - COLUMN_RADIUS_LARGE - COLUMN_RADIUS_SECONDARY;
  if (inner > limit) {
    throw new Error(
      `steps.width ${d.stepsWidth} m leaves no room for the inner columns inside ` +
        `the ${2 * d.columnHalf} m column square; widen pavilion.side or narrow the stair`,
    );
  }
  return inner;
}

function corners(half: number): [number, number][] {
  return [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ];
}

/**
 * The four main columns (cột cái) on the inner square first, then the four
 * secondary columns (cột quân) on the outer corners under the eave
 * (pavilion.columns). No column stands on the -y stair axis.
 */
export function columnPlacements(d: AssemblyDimensions): ColumnPlacement[] {
  const count = Math.max(4, d.columnCount);
  const all: { pos: [number, number]; large: boolean }[] = [
    ...corners(innerColumnHalf(d)).map((pos) => ({ pos, large: true })),
    ...corners(d.columnHalf)
      .slice(0, Math.max(0, count - 4))
      .map((pos) => ({ pos, large: false })),
  ];
  return all.map(({ pos, large }) => {
    const [x, y] = pos;
    const len = Math.hypot(x, y) || 1;
    return {
      x,
      y,
      radius: large ? COLUMN_RADIUS_LARGE : COLUMN_RADIUS_SECONDARY,
      baseSize: large ? COLUMN_BASE_SIZE_LARGE : COLUMN_BASE_SIZE_SECONDARY,
      outwardX: x / len,
      outwardY: y / len,
      planAngleDeg: (Math.atan2(y, x) * 180) / Math.PI,
      large,
    };
  });
}

function bracketLine(
  name: string,
  c: ColumnPlacement,
  length: number,
  z: number,
): string {
  return (
    `_columns_${name} = box(${fmt(length)}, ${fmt(BRACKET_WIDTH)}, ${fmt(BRACKET_TIER_HEIGHT)})` +
    ` | move(${fmt(length / 2)}, 0, 0) | rot(0, 0, ${fmt(c.planAngleDeg)})` +
    ` | move(${fmt(c.x)}, ${fmt(c.y)}, ${fmt(z)})`
  );
}

/** Outer sill on the +y, +x and -x sides and the four diagonal corner sills. */
function sillLines(d: AssemblyDimensions): string[] {
  const h = d.columnHalf;
  const span = 2 * h;
  const z = d.floorTopY + COLUMN_SILL_HEIGHT / 2;
  const w = COLUMN_SILL_WIDTH;
  const bevel = `bevel(vertical, ${fmt(COLUMN_SILL_BEVEL)})`;
  const sill = (sx: number, sy: number, x: number, y: number): string =>
    `  box(${fmt(sx)}, ${fmt(sy)}, ${fmt(COLUMN_SILL_HEIGHT)},` +
    ` at=(${fmt(x)}, ${fmt(y)}, ${fmt(z)})) | ${bevel}`;
  const inner = innerColumnHalf(d);
  const diagonal = Math.SQRT2 * (h - inner);
  const mid = (h + inner) / 2;
  const diagonals = corners(1).map(
    ([sx, sy]) =>
      `  box(${fmt(diagonal)}, ${fmt(w)}, ${fmt(COLUMN_SILL_HEIGHT)}) | ${bevel}` +
      ` | rot(0, 0, ${fmt((Math.atan2(sy, sx) * 180) / Math.PI)})` +
      ` | move(${fmt(sx * mid)}, ${fmt(sy * mid)}, ${fmt(z)})`,
  );
  return [
    sill(span, w, 0, h),
    sill(w, span, h, 0),
    sill(w, span, -h, 0),
    ...diagonals,
  ];
}

/** Sculta-Pipe source for the eight columns, base blocks and eave brackets. */
export function columnsScript(
  data: BuildingData,
  tone: WoodTone = WOOD_MID,
): string {
  const d = assemblyDimensions(data);
  const cols = columnPlacements(d);
  const shafts: string[] = [];
  const bases: string[] = [];
  const brackets: string[] = [];
  cols.forEach((c, i) => {
    shafts.push(
      `  cyl(${fmt(c.radius)}, ${fmt(d.floorToEave)}, segs=${COLUMN_SEGMENTS}, z0=0) | move(${fmt(c.x)}, ${fmt(c.y)}, ${fmt(d.floorTopY)}),`,
    );
    bases.push(
      `  box(${fmt(c.baseSize)}, ${fmt(c.baseSize)}, ${fmt(COLUMN_BASE_HEIGHT)}, at=(${fmt(c.x)}, ${fmt(c.y)}, ${fmt(d.floorTopY + COLUMN_BASE_HEIGHT / 2)})) | bevel(vertical, ${fmt(COLUMN_BASE_BEVEL)}),`,
    );
    brackets.push(
      bracketLine(`br_l_${i}`, c, c.radius + BRACKET_LOWER_LENGTH, d.eaveZ - BRACKET_LOWER_DROP),
    );
    brackets.push(
      bracketLine(`br_u_${i}`, c, c.radius + BRACKET_UPPER_LENGTH, d.eaveZ - BRACKET_UPPER_DROP),
    );
  });
  return [
    'units("m")',
    `column_h = ${fmt(d.floorToEave)}`,
    `column_base_z = ${fmt(d.floorTopY)}`,
    "",
    "# Four main columns on the inner square and four corner columns, floor to eave.",
    "_columns_shafts = [",
    ...shafts,
    "]",
    "",
    "# Square wooden base blocks on the deck under each column.",
    "_columns_bases = [",
    ...bases,
    "]",
    "",
    "# Sill on the deck: three sides of the outer square (the -y stair side stays",
    "# open) plus diagonal sills tying each main column base to its corner column.",
    `_columns_sill = [\n${sillLines(d).join(",\n")}\n]`,
    "",
    "# Two-tier bẩy/kẻ brackets at every column head, reaching out under the eave.",
    ...brackets,
    `_columns_brackets = [${cols.flatMap((_, i) => [`_columns_br_l_${i}`, `_columns_br_u_${i}`]).join(", ")}]`,
    "",
    "columns = _columns_bases",
    "  | add(_columns_sill)",
    "  | add(_columns_shafts)",
    "  | add(_columns_brackets)",
    "  | unwrap()",
    materialOp(tone),
    "",
  ].join("\n");
}
