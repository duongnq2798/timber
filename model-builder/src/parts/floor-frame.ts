import {
  WOOD_MID,
  assemblyDimensions,
  fmt,
  materialOp,
  type BuildingData,
  type WoodTone,
} from "../load-data";

/** Deck board grooves cut into the floor top (metres). */
export const FLOOR_GROOVE_WIDTH = 0.012;
export const FLOOR_GROOVE_DEPTH = 0.02;
/** Number of grooves across the deck (x = -0.8..0.8 of the floor half). */
export const FLOOR_GROOVE_FRACTIONS = [-0.8, -0.4, 0, 0.4, 0.8];
export const FLOOR_DECK_BEVEL = 0.02;
export const FLOOR_BEAM_BEVEL = 0.01;

/** Sculta-Pipe source for the # floor frame, pillar notch and plank deck. */
export function floorFrameScript(
  data: BuildingData,
  tone: WoodTone = WOOD_MID,
): string {
  const d = assemblyDimensions(data);
  const side = d.pavilionSide;
  const half = d.floorHalf;
  const w = d.floorBeamWidth;
  const h = d.floorBeamHeight;
  const beamZ = d.floorBeamBottomZ + h / 2;
  const off = half - w / 2;
  const deckZ = d.floorUndersideZ + d.floorDeckThickness / 2;
  const gridLen = 2 * (half - w);
  const grooveZ = d.floorTopY - FLOOR_GROOVE_DEPTH + (FLOOR_GROOVE_DEPTH + 0.04) / 2;
  const grooveLines = FLOOR_GROOVE_FRACTIONS.map(
    (fraction) =>
      `  box(${fmt(FLOOR_GROOVE_WIDTH)}, ${fmt(side + 0.2)}, 0.06, at=(${fmt(fraction * half)}, 0, ${fmt(grooveZ)}))`,
  ).join(",\n");
  const shaftH = d.pillarHeight - d.pillarCapitalHeight;
  const pillar =
    `cyl(${fmt(d.pillarRadius)}, ${fmt(shaftH)}, segs=48, z0=0)` +
    ` | add(cyl(${fmt(d.pillarRadius + d.pillarCapitalProjection)}, ` +
    `${fmt(d.pillarCapitalHeight)}, segs=48, z0=${fmt(shaftH)}))`;
  const beam = (sx: number, sy: number, x: number, y: number): string =>
    `  box(${fmt(sx)}, ${fmt(sy)}, ${fmt(h)}, at=(${fmt(x)}, ${fmt(y)}, ${fmt(beamZ)})) | bevel(vertical, ${fmt(FLOOR_BEAM_BEVEL)})`;
  return [
    'units("m")',
    `floor_side = ${fmt(side)}`,
    `floor_deck_z = ${fmt(deckZ)}`,
    `floor_deck_t = ${fmt(d.floorDeckThickness)}`,
    `floor_beam_w = ${fmt(w)}`,
    `floor_beam_h = ${fmt(h)}`,
    `floor_beam_z = ${fmt(beamZ)}`,
    `floor_grid_len = ${fmt(gridLen)}`,
    `floor_grid_off = ${fmt(d.floorGridOffset)}`,
    "",
    "# Plank deck at the floor top, bevelled and grooved between the boards.",
    `_floor_deck = box(floor_side, floor_side, floor_deck_t, at=(0, 0, floor_deck_z)) | bevel(vertical, ${fmt(FLOOR_DECK_BEVEL)})`,
    `  | cut([\n${grooveLines}\n  ])`,
    "",
    "# Perimeter ring beams under the deck edges.",
    `_floor_ring = [\n${[
      beam(side, w, 0, off),
      beam(side, w, 0, -off),
      beam(w, side, off, 0),
      beam(w, side, -off, 0),
    ].join(",\n")}\n]`,
    "",
    "# Interior # grid beams, notched around the pillar head and capital.",
    `_floor_pillar = ${pillar}`,
    "_floor_grid = [",
    `  box(floor_grid_len, floor_beam_w, floor_beam_h, at=(0, floor_grid_off, floor_beam_z)) | cut(_floor_pillar),`,
    `  box(floor_grid_len, floor_beam_w, floor_beam_h, at=(0, -floor_grid_off, floor_beam_z)) | cut(_floor_pillar),`,
    `  box(floor_beam_w, floor_grid_len, floor_beam_h, at=(floor_grid_off, 0, floor_beam_z)) | cut(_floor_pillar),`,
    `  box(floor_beam_w, floor_grid_len, floor_beam_h, at=(-floor_grid_off, 0, floor_beam_z)) | cut(_floor_pillar)`,
    "]",
    "",
    "floorFrame = _floor_deck",
    "  | add(_floor_ring)",
    "  | add(_floor_grid)",
    "  | unwrap()",
    materialOp(tone),
    "",
  ].join("\n");
}
