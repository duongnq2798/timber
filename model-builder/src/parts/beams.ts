import {
  WOOD_MID,
  assemblyDimensions,
  fmt,
  materialOp,
  type BuildingData,
  type WoodTone,
} from "../load-data";

/** Section of the pavilion beams, matching the viewer (metres). */
export const BEAM_HEIGHT = 0.16;
export const BEAM_DEPTH = 0.12;
export const BEAM_BEVEL = 0.012;

/** Sculta-Pipe source for the four perimeter beams and two cross beams. */
export function beamsScript(
  data: BuildingData,
  tone: WoodTone = WOOD_MID,
): string {
  const d = assemblyDimensions(data);
  const span = 2 * d.columnHalf;
  const z = d.eaveZ + BEAM_HEIGHT / 2;
  const off = d.columnHalf;
  const beam = (sx: number, sy: number, x: number, y: number): string =>
    `  box(${fmt(sx)}, ${fmt(sy)}, ${fmt(BEAM_HEIGHT)}, at=(${fmt(x)}, ${fmt(y)}, ${fmt(z)})) | bevel(vertical, ${fmt(BEAM_BEVEL)})`;
  return [
    'units("m")',
    `beam_span = ${fmt(span)}`,
    `beam_depth = ${fmt(BEAM_DEPTH)}`,
    `beam_h = ${fmt(BEAM_HEIGHT)}`,
    `beam_z = ${fmt(z)}`,
    "",
    "# Perimeter ring beams on the column heads.",
    `_beams_ring = [\n${[
      beam(span, BEAM_DEPTH, 0, off),
      beam(span, BEAM_DEPTH, 0, -off),
      beam(BEAM_DEPTH, span, off, 0),
      beam(BEAM_DEPTH, span, -off, 0),
    ].join(",\n")}\n]`,
    "",
    "# Two interior cross beams (quá giang) tying the mid-side columns.",
    `_beams_cross = [\n${[
      beam(span, BEAM_DEPTH, 0, 0),
      beam(BEAM_DEPTH, span, 0, 0),
    ].join(",\n")}\n]`,
    "",
    "beams = _beams_ring",
    "  | add(_beams_cross)",
    "  | unwrap()",
    materialOp(tone),
    "",
  ].join("\n");
}
