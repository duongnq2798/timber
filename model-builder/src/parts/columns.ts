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

export type ColumnPlacement = {
  x: number;
  y: number;
  radius: number;
  baseSize: number;
  outwardX: number;
  outwardY: number;
  planAngleDeg: number;
};

/** The corner columns first, then the mid-side columns (pavilion.columns). */
export function columnPlacements(d: AssemblyDimensions): ColumnPlacement[] {
  const h = d.columnHalf;
  const corners: [number, number][] = [
    [-h, -h],
    [h, -h],
    [h, h],
    [-h, h],
  ];
  const mids: [number, number][] = [
    [-h, 0],
    [h, 0],
    [0, -h],
    [0, h],
  ];
  const count = Math.max(4, d.columnCount);
  const all: { pos: [number, number]; large: boolean }[] = [
    ...corners.map((pos) => ({ pos, large: true })),
    ...mids.slice(0, Math.max(0, count - corners.length)).map((pos) => ({
      pos,
      large: false,
    })),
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

/** Sculta-Pipe source for the eight columns, base blocks and eave brackets. */
export function columnsScript(
  data: BuildingData,
  tone: WoodTone = WOOD_MID,
): string {
  const d = assemblyDimensions(data);
  const cols = columnPlacements(d);
  const h = d.columnHalf;
  const span = 2 * h;
  const sillZ = d.floorTopY + COLUMN_SILL_HEIGHT / 2;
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
    "# Eight columns standing on the floor deck up to the eave line.",
    "_columns_shafts = [",
    ...shafts,
    "]",
    "",
    "# Square wooden base blocks on the deck under each column.",
    "_columns_bases = [",
    ...bases,
    "]",
    "",
    "# Sill frame on the deck linking the column bases into one timber shell.",
    `_columns_sill = [\n${[
      `  box(${fmt(span)}, ${fmt(COLUMN_SILL_WIDTH)}, ${fmt(COLUMN_SILL_HEIGHT)}, at=(0, ${fmt(h)}, ${fmt(sillZ)})) | bevel(vertical, ${fmt(COLUMN_SILL_BEVEL)})`,
      `  box(${fmt(span)}, ${fmt(COLUMN_SILL_WIDTH)}, ${fmt(COLUMN_SILL_HEIGHT)}, at=(0, ${fmt(-h)}, ${fmt(sillZ)})) | bevel(vertical, ${fmt(COLUMN_SILL_BEVEL)})`,
      `  box(${fmt(COLUMN_SILL_WIDTH)}, ${fmt(span)}, ${fmt(COLUMN_SILL_HEIGHT)}, at=(${fmt(h)}, 0, ${fmt(sillZ)})) | bevel(vertical, ${fmt(COLUMN_SILL_BEVEL)})`,
      `  box(${fmt(COLUMN_SILL_WIDTH)}, ${fmt(span)}, ${fmt(COLUMN_SILL_HEIGHT)}, at=(${fmt(-h)}, 0, ${fmt(sillZ)})) | bevel(vertical, ${fmt(COLUMN_SILL_BEVEL)})`,
    ].join(",\n")}\n]`,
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
