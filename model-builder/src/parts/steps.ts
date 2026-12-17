import {
  STEP_WALL_HEIGHT,
  STEP_WALL_THICKNESS,
  fmt,
  modelDimensions,
  type BuildingData,
} from "../load-data";

/** Square newel posts at the stair foot and head (metres). */
export const STEP_POST_SIZE = 0.16;
/** How far the foot and head posts rise above the side wall (metres). */
export const STEP_FOOT_POST_RISE = 0.35;
export const STEP_HEAD_POST_RISE = 0.25;
/** Turned lotus-bud finial profile: radius, height (metres). */
export const STEP_BUD_PROFILE: [number, number][] = [
  [0.0, 0.0],
  [0.055, 0.0],
  [0.085, 0.03],
  [0.09, 0.07],
  [0.06, 0.12],
  [0.025, 0.16],
  [0.0, 0.18],
];
export const STEP_BUD_SEGMENTS = 16;
export const STEP_POST_BEVEL = 0.012;

/** Light warm wood tone (#D8B98E) as display sRGB. */
export const STEPS_WOOD_COLOR: [number, number, number] = [0.847, 0.725, 0.557];

function budLine(name: string, x: number, y: number, z: number): string {
  const profile = STEP_BUD_PROFILE.map(
    ([r, h]) => `(${fmt(r)}, ${fmt(h)})`,
  ).join(", ");
  return `_steps_${name} = revolve([${profile}], segs=${STEP_BUD_SEGMENTS}) | move(${fmt(x)}, ${fmt(y)}, ${fmt(z)})`;
}

/** Sculta-Pipe source for the solid stepped stair mass and its side walls. */
export function stepsScript(data: BuildingData): string {
  const d = modelDimensions(data);
  const count = d.stepsCount;
  const width = d.stepsWidth;
  const wall = STEP_WALL_THICKNESS;
  const wallH = STEP_WALL_HEIGHT;
  const bank = d.bankHeight;
  const floorTop = d.floorTopY;
  const startY = d.stairStartY;
  const endY = d.stairEndY;
  const riser = d.stairRiser;
  const tread = d.stairTread;
  const postS = STEP_POST_SIZE;
  const sideX = width / 2 + wall / 2;
  const footPostY = startY + postS / 2;
  const headPostY = endY - postS / 2;
  const footTop = bank + riser + wallH + STEP_FOOT_POST_RISE;
  const headTop = floorTop + wallH + STEP_HEAD_POST_RISE;

  const footBud = footTop - 0.005;
  const headBud = headTop - 0.005;
  const budLines = [
    budLine("bud_foot_l", -sideX, footPostY, footBud),
    budLine("bud_foot_r", sideX, footPostY, footBud),
    budLine("bud_head_l", -sideX, headPostY, headBud),
    budLine("bud_head_r", sideX, headPostY, headBud),
  ];

  return [
    'units("m")',
    `steps_count = ${count}`,
    `steps_width = ${fmt(width)}`,
    `steps_wall = ${fmt(wall)}`,
    `steps_wall_h = ${fmt(wallH)}`,
    `steps_bank = ${fmt(bank)}`,
    `steps_floor_top = ${fmt(floorTop)}`,
    `steps_start_y = ${fmt(startY)}`,
    `steps_end_y = ${fmt(endY)}`,
    `steps_riser = ${fmt(riser)}`,
    `steps_tread = ${fmt(tread)}`,
    `steps_side_x = ${fmt(sideX)}`,
    `steps_post = ${fmt(postS)}`,
    `steps_foot_post_y = ${fmt(footPostY)}`,
    `steps_head_post_y = ${fmt(headPostY)}`,
    `steps_foot_top = ${fmt(footTop)}`,
    `steps_head_top = ${fmt(headTop)}`,
    "",
    "# Solid stepped mass standing from the pond floor (z = 0) up to the floor.",
    "_steps_mass = [box(steps_width, steps_tread, steps_bank + (i + 1) * steps_riser, z0=0, at=(0, steps_start_y + (i + 0.5) * steps_tread, 0)) for i in range(steps_count)]",
    "# Stepped side walls on both sides, one riser-plus-wall tall per tread.",
    "_steps_wall_l = [box(steps_wall, steps_tread, steps_bank + (i + 1) * steps_riser + steps_wall_h, z0=0, at=(-steps_side_x, steps_start_y + (i + 0.5) * steps_tread, 0)) for i in range(steps_count)]",
    "_steps_wall_r = [box(steps_wall, steps_tread, steps_bank + (i + 1) * steps_riser + steps_wall_h, z0=0, at=(steps_side_x, steps_start_y + (i + 0.5) * steps_tread, 0)) for i in range(steps_count)]",
    "",
    "# Square newel posts at the stair foot and head, with lotus-bud finials.",
    "_steps_posts = [",
    `  box(steps_post, steps_post, steps_foot_top, z0=0, at=(-steps_side_x, steps_foot_post_y, 0)) | bevel(vertical, ${fmt(STEP_POST_BEVEL)}),`,
    `  box(steps_post, steps_post, steps_foot_top, z0=0, at=(steps_side_x, steps_foot_post_y, 0)) | bevel(vertical, ${fmt(STEP_POST_BEVEL)}),`,
    `  box(steps_post, steps_post, steps_head_top, z0=0, at=(-steps_side_x, steps_head_post_y, 0)) | bevel(vertical, ${fmt(STEP_POST_BEVEL)}),`,
    `  box(steps_post, steps_post, steps_head_top, z0=0, at=(steps_side_x, steps_head_post_y, 0)) | bevel(vertical, ${fmt(STEP_POST_BEVEL)})`,
    "]",
    ...budLines,
    "",
    "steps = _steps_mass",
    "  | add(_steps_wall_l)",
    "  | add(_steps_wall_r)",
    "  | add(_steps_posts)",
    "  | add([_steps_bud_foot_l, _steps_bud_foot_r, _steps_bud_head_l, _steps_bud_head_r])",
    "  | unwrap()",
    `  | mat("wood_light", color=(${STEPS_WOOD_COLOR.join(", ")}), roughness=0.72)`,
    "",
  ].join("\n");
}
