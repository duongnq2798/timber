import {
  WOOD_LIGHT,
  fmt,
  materialOp,
  param,
  type BuildingData,
  type WoodTone,
} from "../load-data";

/** Joining groove between the stacked stone blocks (metres). */
export const PILLAR_GROOVE_HEIGHT = 0.03;
export const PILLAR_GROOVE_DEPTH = 0.025;
/** Cylinder tessellation: smooth enough for a wooden model at this scale. */
export const PILLAR_SEGMENTS = 48;

/** Sculta-Pipe source for the central stone pillar: plinth, shaft, capital. */
export function pillarScript(
  data: BuildingData,
  tone: WoodTone = WOOD_LIGHT,
): string {
  const diameter = param(data, "pillar.diameter");
  const radius = diameter / 2;
  const height = param(data, "pillar.height");
  const blocks = Math.round(param(data, "pillar.blocks"));
  const plinthH = param(data, "pillar.plinthHeight");
  const plinthProj = param(data, "pillar.plinthProjection");
  const capitalH = param(data, "pillar.capitalHeight");
  const capitalProj = param(data, "pillar.capitalProjection");
  const joints = Array.from(
    { length: Math.max(0, blocks - 1) },
    (_, index) => (height * (index + 1)) / blocks,
  );
  const grooveCuts = joints.map(
    (joint) =>
      `  | cut(pipe(pillar_r + 0.1, pillar_r - pillar_groove_d, pillar_groove_h, segs=${PILLAR_SEGMENTS}, at=(0, 0, ${fmt(joint)})))`,
  );

  return [
    'units("m")',
    `pillar_dia = ${fmt(diameter)}`,
    `pillar_r = ${fmt(radius)}`,
    `pillar_h = ${fmt(height)}`,
    `pillar_blocks = ${blocks}`,
    `pillar_plinth_h = ${fmt(plinthH)}`,
    `pillar_plinth_proj = ${fmt(plinthProj)}`,
    `pillar_capital_h = ${fmt(capitalH)}`,
    `pillar_capital_proj = ${fmt(capitalProj)}`,
    `pillar_groove_h = ${fmt(PILLAR_GROOVE_HEIGHT)}`,
    `pillar_groove_d = ${fmt(PILLAR_GROOVE_DEPTH)}`,
    "",
    "# Shaft in pillar_blocks stacked blocks with a fine joining groove each.",
    `_pillar_shaft = cyl(pillar_r, pillar_h, segs=${PILLAR_SEGMENTS}, z0=0)`,
    ...grooveCuts,
    "",
    "# Base plinth and capital moulding, both overlapping the shaft.",
    `_pillar_plinth = cyl(pillar_r + pillar_plinth_proj, pillar_plinth_h, segs=${PILLAR_SEGMENTS}, z0=0)`,
    `_pillar_capital = cyl(pillar_r + pillar_capital_proj, pillar_capital_h, segs=${PILLAR_SEGMENTS}, z0=pillar_h - pillar_capital_h)`,
    "",
    "pillar = _pillar_plinth",
    "  | add(_pillar_shaft)",
    "  | add(_pillar_capital)",
    "  | bevel(top_rim, 0.02)",
    "  | unwrap()",
    materialOp(tone),
    "",
  ].join("\n");
}
