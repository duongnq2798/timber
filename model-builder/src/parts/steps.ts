import {
  STEP_WALL_HEIGHT,
  STEP_WALL_THICKNESS,
  WOOD_LIGHT,
  fmt,
  materialOp,
  modelDimensions,
  type BuildingData,
} from "../load-data";
import { semanticMaterialOp } from "../semantic";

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

function budLine(name: string, x: number, y: number, z: number): string {
  const profile = STEP_BUD_PROFILE.map(
    ([r, h]) => `(${fmt(r)}, ${fmt(h)})`,
  ).join(", ");
  return `_steps_${name} = revolve([${profile}], segs=${STEP_BUD_SEGMENTS}) | move(${fmt(x)}, ${fmt(y)}, ${fmt(z)})`;
}

/** Thickness of the brick tread slab split off the top of each step (metres). */
export const BRICK_TREAD_THICKNESS = 0.03;
/** Stepped plinth molding along both cheek walls (metres). */
export const STEP_PLINTH_LOWER_WIDTH = 0.07;
export const STEP_PLINTH_LOWER_HEIGHT = 0.14;
export const STEP_PLINTH_UPPER_WIDTH = 0.05;
export const STEP_PLINTH_UPPER_HEIGHT = 0.06;
export const STEP_PLINTH_LOWER_PROUD = 0.01;
export const STEP_PLINTH_UPPER_PROUD = 0.002;
/** Recessed rectangular relief pocket on the upper landing cheek wall. */
export const STEP_CHEEK_POCKET_DEPTH = 0.012;
export const STEP_CHEEK_POCKET_Y0 = -2.3;
export const STEP_CHEEK_POCKET_Y1 = -1.72;
export const STEP_CHEEK_POCKET_Z0 = 3.15;
export const STEP_CHEEK_POCKET_Z1 = 3.85;

type StepsLayout = {
  count: number;
  width: number;
  wall: number;
  wallH: number;
  bank: number;
  floorTop: number;
  startY: number;
  endY: number;
  riser: number;
  tread: number;
  postS: number;
  sideX: number;
  footPostY: number;
  headPostY: number;
  footTop: number;
  headTop: number;
  footBud: number;
  headBud: number;
};

function stepsLayout(data: BuildingData): StepsLayout {
  const d = modelDimensions(data);
  const postS = STEP_POST_SIZE;
  const footTop = d.bankHeight + d.stairRiser + STEP_WALL_HEIGHT + STEP_FOOT_POST_RISE;
  const headTop = d.floorTopY + STEP_WALL_HEIGHT + STEP_HEAD_POST_RISE;
  return {
    count: d.stepsCount,
    width: d.stepsWidth,
    wall: STEP_WALL_THICKNESS,
    wallH: STEP_WALL_HEIGHT,
    bank: d.bankHeight,
    floorTop: d.floorTopY,
    startY: d.stairStartY,
    endY: d.stairEndY,
    riser: d.stairRiser,
    tread: d.stairTread,
    postS,
    sideX: d.stepsWidth / 2 + STEP_WALL_THICKNESS / 2,
    footPostY: d.stairStartY + postS / 2,
    headPostY: d.stairEndY - postS / 2,
    footTop,
    headTop,
    footBud: footTop - 0.005,
    headBud: headTop - 0.005,
  };
}

function stepsScalarLines(l: StepsLayout): string[] {
  return [
    'units("m")',
    `steps_count = ${l.count}`,
    `steps_width = ${fmt(l.width)}`,
    `steps_wall = ${fmt(l.wall)}`,
    `steps_wall_h = ${fmt(l.wallH)}`,
    `steps_bank = ${fmt(l.bank)}`,
    `steps_floor_top = ${fmt(l.floorTop)}`,
    `steps_start_y = ${fmt(l.startY)}`,
    `steps_end_y = ${fmt(l.endY)}`,
    `steps_riser = ${fmt(l.riser)}`,
    `steps_tread = ${fmt(l.tread)}`,
    `steps_side_x = ${fmt(l.sideX)}`,
    `steps_post = ${fmt(l.postS)}`,
    `steps_foot_post_y = ${fmt(l.footPostY)}`,
    `steps_head_post_y = ${fmt(l.headPostY)}`,
    `steps_foot_top = ${fmt(l.footTop)}`,
    `steps_head_top = ${fmt(l.headTop)}`,
  ];
}

function stepsSideLines(l: StepsLayout): string[] {
  const outer = l.sideX + l.wall / 2;
  const lowerX = outer + STEP_PLINTH_LOWER_PROUD - STEP_PLINTH_LOWER_WIDTH / 2;
  const upperX = outer + STEP_PLINTH_UPPER_PROUD - STEP_PLINTH_UPPER_WIDTH / 2;
  const pocketLen = STEP_CHEEK_POCKET_Y1 - STEP_CHEEK_POCKET_Y0;
  const pocketH = STEP_CHEEK_POCKET_Z1 - STEP_CHEEK_POCKET_Z0;
  const pocketY = (STEP_CHEEK_POCKET_Y0 + STEP_CHEEK_POCKET_Y1) / 2;
  const pocketZ = (STEP_CHEEK_POCKET_Z0 + STEP_CHEEK_POCKET_Z1) / 2;
  const pocketX = outer - STEP_CHEEK_POCKET_DEPTH + (STEP_CHEEK_POCKET_DEPTH + 0.05) / 2;
  const pocketW = STEP_CHEEK_POCKET_DEPTH + 0.05;
  return [
    "# Stepped side walls on both sides, one riser-plus-wall tall per tread.",
    "_steps_wall_l = [box(steps_wall, steps_tread, steps_bank + (i + 1) * steps_riser + steps_wall_h, z0=0, at=(-steps_side_x, steps_start_y + (i + 0.5) * steps_tread, 0)) for i in range(steps_count)]",
    "_steps_wall_r = [box(steps_wall, steps_tread, steps_bank + (i + 1) * steps_riser + steps_wall_h, z0=0, at=(steps_side_x, steps_start_y + (i + 0.5) * steps_tread, 0)) for i in range(steps_count)]",
    "",
    "# Crisp two-tier stepped plinth molding along the base of both cheek walls.",
    `_steps_plinth_l = [box(${fmt(STEP_PLINTH_LOWER_WIDTH)}, steps_tread, ${fmt(STEP_PLINTH_LOWER_HEIGHT)}, z0=0, at=(${fmt(-lowerX)}, steps_start_y + (i + 0.5) * steps_tread, 0)) for i in range(steps_count)]`,
    `_steps_plinth_r = [box(${fmt(STEP_PLINTH_LOWER_WIDTH)}, steps_tread, ${fmt(STEP_PLINTH_LOWER_HEIGHT)}, z0=0, at=(${fmt(lowerX)}, steps_start_y + (i + 0.5) * steps_tread, 0)) for i in range(steps_count)]`,
    `_steps_plinth_top_l = [box(${fmt(STEP_PLINTH_UPPER_WIDTH)}, steps_tread, ${fmt(STEP_PLINTH_UPPER_HEIGHT)}, z0=${fmt(STEP_PLINTH_LOWER_HEIGHT)}, at=(${fmt(-upperX)}, steps_start_y + (i + 0.5) * steps_tread, 0)) for i in range(steps_count)]`,
    `_steps_plinth_top_r = [box(${fmt(STEP_PLINTH_UPPER_WIDTH)}, steps_tread, ${fmt(STEP_PLINTH_UPPER_HEIGHT)}, z0=${fmt(STEP_PLINTH_LOWER_HEIGHT)}, at=(${fmt(upperX)}, steps_start_y + (i + 0.5) * steps_tread, 0)) for i in range(steps_count)]`,
    "",
    "# Recessed rectangular relief pockets on the upper landing cheek walls.",
    `_steps_pockets = [box(${fmt(pocketW)}, ${fmt(pocketLen)}, ${fmt(pocketH)}, at=(${fmt(-pocketX)}, ${fmt(pocketY)}, ${fmt(pocketZ)})), box(${fmt(pocketW)}, ${fmt(pocketLen)}, ${fmt(pocketH)}, at=(${fmt(pocketX)}, ${fmt(pocketY)}, ${fmt(pocketZ)}))]`,
    "",
    "# Square newel posts at the stair foot and head, with lotus-bud finials.",
    "_steps_posts = [",
    `  box(steps_post, steps_post, steps_foot_top, z0=0, at=(-steps_side_x, steps_foot_post_y, 0)) | bevel(vertical, ${fmt(STEP_POST_BEVEL)}),`,
    `  box(steps_post, steps_post, steps_foot_top, z0=0, at=(steps_side_x, steps_foot_post_y, 0)) | bevel(vertical, ${fmt(STEP_POST_BEVEL)}),`,
    `  box(steps_post, steps_post, steps_head_top, z0=0, at=(-steps_side_x, steps_head_post_y, 0)) | bevel(vertical, ${fmt(STEP_POST_BEVEL)}),`,
    `  box(steps_post, steps_post, steps_head_top, z0=0, at=(steps_side_x, steps_head_post_y, 0)) | bevel(vertical, ${fmt(STEP_POST_BEVEL)})`,
    "]",
    budLine("bud_foot_l", -l.sideX, l.footPostY, l.footBud),
    budLine("bud_foot_r", l.sideX, l.footPostY, l.footBud),
    budLine("bud_head_l", -l.sideX, l.headPostY, l.headBud),
    budLine("bud_head_r", l.sideX, l.headPostY, l.headBud),
  ];
}

/** Sculta-Pipe source for the solid stepped stair mass and its side walls. */
export function stepsScript(data: BuildingData): string {
  const l = stepsLayout(data);
  return [
    ...stepsScalarLines(l),
    "",
    "# Solid stepped mass standing from the pond floor (z = 0) up to the floor.",
    "_steps_mass = [box(steps_width, steps_tread, steps_bank + (i + 1) * steps_riser, z0=0, at=(0, steps_start_y + (i + 0.5) * steps_tread, 0)) for i in range(steps_count)]",
    ...stepsSideLines(l),
    "",
    "steps = _steps_mass",
    "  | add(_steps_wall_l)",
    "  | add(_steps_wall_r)",
    "  | add(_steps_plinth_l)",
    "  | add(_steps_plinth_r)",
    "  | add(_steps_plinth_top_l)",
    "  | add(_steps_plinth_top_r)",
    "  | add(_steps_posts)",
    "  | add([_steps_bud_foot_l, _steps_bud_foot_r, _steps_bud_head_l, _steps_bud_head_r])",
    "  | cut(_steps_pockets)",
    "  | unwrap()",
    materialOp(WOOD_LIGHT),
    "",
  ].join("\n");
}

/**
 * Semantic export source: the masonry stair body, side walls, posts and buds
 * carry lime plaster, while the 13 brick tread slabs split off the top of
 * each step. The union of the sub-meshes is the same solid as
 * {@link stepsScript}.
 */
export function stepsSemanticScript(data: BuildingData): string {
  const l = stepsLayout(data);
  return [
    ...stepsScalarLines(l),
    `steps_tread_t = ${fmt(BRICK_TREAD_THICKNESS)}`,
    "",
    "# Masonry step bodies with the brick tread slabs split off their tops.",
    "_steps_body = [box(steps_width, steps_tread, steps_bank + (i + 1) * steps_riser - steps_tread_t, z0=0, at=(0, steps_start_y + (i + 0.5) * steps_tread, 0)) for i in range(steps_count)]",
    "_steps_tread_slabs = [box(steps_width, steps_tread, steps_tread_t, z0=steps_bank + (i + 1) * steps_riser - steps_tread_t, at=(0, steps_start_y + (i + 0.5) * steps_tread, 0)) for i in range(steps_count)]",
    ...stepsSideLines(l),
    "",
    "steps__lime_plaster = _steps_body",
    "  | add(_steps_wall_l)",
    "  | add(_steps_wall_r)",
    "  | add(_steps_plinth_l)",
    "  | add(_steps_plinth_r)",
    "  | add(_steps_plinth_top_l)",
    "  | add(_steps_plinth_top_r)",
    "  | add(_steps_posts)",
    "  | add([_steps_bud_foot_l, _steps_bud_foot_r, _steps_bud_head_l, _steps_bud_head_r])",
    "  | cut(_steps_pockets)",
    "  | unwrap()",
    semanticMaterialOp("lime_plaster"),
    "",
    "steps__brick_tread = _steps_tread_slabs",
    "  | unwrap()",
    semanticMaterialOp("brick_tread"),
    "",
  ].join("\n");
}
