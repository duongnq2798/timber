import {
  BASE_PLINTH_MARGIN,
  BASE_PLINTH_THICKNESS,
  POND_COPING_HEIGHT,
  POND_COPING_OVERHANG,
  POND_RAILING_HEIGHT,
  POND_WALL_THICKNESS,
  WOOD_LIGHT,
  fmt,
  materialOp,
  modelDimensions,
  type BuildingData,
} from "../load-data";
import { semanticMaterialOp } from "../semantic";

export const POND_POST_SPACING = 1.5;
export const POND_POST_SIZE = 0.12;
export const POND_RAIL_WIDTH = 0.1;
export const POND_RAIL_THICKNESS = 0.08;

type Run = { from: [number, number]; to: [number, number] };

/** Wall-centreline runs around the pond, split at the -y stair opening. */
function railingRuns(centre: number, gapHalf: number): Run[] {
  return [
    { from: [-centre, centre], to: [centre, centre] },
    { from: [-centre, -centre], to: [-gapHalf, -centre] },
    { from: [gapHalf, -centre], to: [centre, -centre] },
    { from: [-centre, -centre], to: [-centre, centre] },
    { from: [centre, -centre], to: [centre, centre] },
  ];
}

/** Evenly spaced post centres along each run, deduplicated at the corners. */
function postPositions(runs: Run[]): [number, number][] {
  const seen = new Set<string>();
  const positions: [number, number][] = [];
  for (const run of runs) {
    const dx = run.to[0] - run.from[0];
    const dy = run.to[1] - run.from[1];
    const length = Math.hypot(dx, dy);
    const bays = Math.max(1, Math.round(length / POND_POST_SPACING));
    for (let index = 0; index <= bays; index += 1) {
      const t = index / bays;
      const x = Math.round((run.from[0] + dx * t) * 1e4) / 1e4;
      const y = Math.round((run.from[1] + dy * t) * 1e4) / 1e4;
      const key = `${x},${y}`;
      if (!seen.has(key)) {
        seen.add(key);
        positions.push([x, y]);
      }
    }
  }
  return positions;
}

/** Thickness of the pond water slab split out of the plinth top (metres). */
export const POND_WATER_SLAB_THICKNESS = 0.02;

type PondLayout = {
  side: number;
  half: number;
  bank: number;
  wall: number;
  centre: number;
  gap: number;
  gapHalf: number;
  margin: number;
  baseT: number;
  copingH: number;
  copingOver: number;
  copingW: number;
  railH: number;
  railW: number;
  railT: number;
  postS: number;
  postBaseZ: number;
  railZ: number;
  posts: [number, number][];
  runs: Run[];
  copingYLeft: number;
  copingSeg: number;
  copingZ: number;
};

function pondLayout(data: BuildingData): PondLayout {
  const d = modelDimensions(data);
  const half = d.pondHalf;
  const bank = d.bankHeight;
  const wall = POND_WALL_THICKNESS;
  const gap = d.stepsGapWidth;
  const gapHalf = gap / 2;
  const copingH = POND_COPING_HEIGHT;
  const copingOver = POND_COPING_OVERHANG;
  const railH = POND_RAILING_HEIGHT;
  const postBaseZ = bank + copingH;
  const runs = railingRuns(half - wall / 2, gapHalf);
  return {
    side: d.pondSide,
    half,
    bank,
    wall,
    centre: half - wall / 2,
    gap,
    gapHalf,
    margin: BASE_PLINTH_MARGIN,
    baseT: BASE_PLINTH_THICKNESS,
    copingH,
    copingOver,
    copingW: wall + 2 * copingOver,
    railH,
    railW: POND_RAIL_WIDTH,
    railT: POND_RAIL_THICKNESS,
    postS: POND_POST_SIZE,
    postBaseZ,
    railZ: postBaseZ + railH - POND_RAIL_THICKNESS / 2,
    posts: postPositions(runs),
    runs,
    copingYLeft: -(half + copingOver + gapHalf) / 2,
    copingSeg: half + copingOver - gapHalf,
    copingZ: bank + copingH / 2,
  };
}

function pondScalarLines(l: PondLayout): string[] {
  return [
    'units("m")',
    `pond_side = ${fmt(l.side)}`,
    `pond_bank = ${fmt(l.bank)}`,
    `pond_wall = ${fmt(l.wall)}`,
    `pond_centre = ${fmt(l.centre)}`,
    `pond_gap = ${fmt(l.gap)}`,
    `pond_margin = ${fmt(l.margin)}`,
    `pond_base_t = ${fmt(l.baseT)}`,
    `pond_coping_h = ${fmt(l.copingH)}`,
    `pond_coping_w = ${fmt(l.copingW)}`,
    `pond_coping_over = ${fmt(l.copingOver)}`,
    `pond_rail_h = ${fmt(l.railH)}`,
    `pond_rail_w = ${fmt(l.railW)}`,
    `pond_rail_t = ${fmt(l.railT)}`,
    `pond_post = ${fmt(l.postS)}`,
    `pond_post_base = ${fmt(l.postBaseZ)}`,
    `pond_rail_z = ${fmt(l.railZ)}`,
  ];
}

function pondRingLines(l: PondLayout): string[] {
  return [
    "# Pond bank ring recessed to the plinth top, with the -y stair opening.",
    `_pond_ring = box(pond_side, pond_side, pond_bank + 0.01, z0=-0.01)`,
    `  | cut(box(pond_side - 2 * pond_wall, pond_side - 2 * pond_wall, pond_bank + 0.2, z0=-0.02))`,
    `  | cut(box(pond_gap, pond_wall + 0.8, pond_bank + 1, at=(0, -pond_centre, pond_bank / 2)))`,
    "  | bevel(vertical, 0.02)",
  ];
}

function pondCopingAndRailingLines(l: PondLayout): string[] {
  const postAt = l.posts.map(([x, y]) => `(${fmt(x)}, ${fmt(y)}, 0)`).join(", ");
  const railLines = l.runs.map((run) => {
    const dx = run.to[0] - run.from[0];
    const dy = run.to[1] - run.from[1];
    const length = Math.hypot(dx, dy);
    const midX = (run.from[0] + run.to[0]) / 2;
    const midY = (run.from[1] + run.to[1]) / 2;
    const size = Math.abs(dx) >= Math.abs(dy)
      ? `box(${fmt(length)}, ${fmt(l.railW)}, ${fmt(l.railT)}`
      : `box(${fmt(l.railW)}, ${fmt(length)}, ${fmt(l.railT)}`;
    return `  ${size}, at=(${fmt(midX)}, ${fmt(midY)}, ${fmt(l.railZ)}))`;
  });
  return [
    "",
    "# Stone coping frame around the bank top, split at the stair opening.",
    `_pond_coping = [`,
    `  box(pond_side + 2 * pond_coping_over, pond_coping_w, pond_coping_h, at=(0, pond_centre, ${fmt(l.copingZ)})),`,
    `  box(${fmt(l.copingSeg)}, pond_coping_w, pond_coping_h, at=(${fmt(l.copingYLeft)}, -pond_centre, ${fmt(l.copingZ)})),`,
    `  box(${fmt(l.copingSeg)}, pond_coping_w, pond_coping_h, at=(${fmt(-l.copingYLeft)}, -pond_centre, ${fmt(l.copingZ)})),`,
    `  box(pond_coping_w, pond_side + 2 * pond_coping_over, pond_coping_h, at=(-pond_centre, 0, ${fmt(l.copingZ)})),`,
    `  box(pond_coping_w, pond_side + 2 * pond_coping_over, pond_coping_h, at=(pond_centre, 0, ${fmt(l.copingZ)}))`,
    "]",
    "",
    "# Railing posts on the coping with open bays between them.",
    `_pond_posts = box(pond_post, pond_post, pond_rail_h, z0=pond_post_base, at=[${postAt}])`,
    `_pond_rails = [`,
    ...railLines.map((line) => `${line},`),
    "]",
  ];
}

/** Sculta-Pipe source for the wooden maquette plinth and Linh Chieu pond. */
export function pondScript(data: BuildingData): string {
  const l = pondLayout(data);
  return [
    ...pondScalarLines(l),
    "",
    "# Wooden maquette base plinth, bevelled on its vertical corners.",
    `_pond_plinth = box(pond_side + 2 * pond_margin, pond_side + 2 * pond_margin, pond_base_t, z0=-pond_base_t)`,
    "  | bevel(vertical, 0.03)",
    "",
    ...pondRingLines(l),
    ...pondCopingAndRailingLines(l),
    "",
    "pond = _pond_plinth",
    "  | add(_pond_ring)",
    "  | add(_pond_coping)",
    "  | add(_pond_posts)",
    "  | add(_pond_rails)",
    "  | unwrap()",
    materialOp(WOOD_LIGHT),
    "",
  ].join("\n");
}

/**
 * Semantic export source: splits the pond into its lime plaster masonry and
 * balustrade posts, the green glazed railing bars and the water slab that
 * fills the pond interior at water level. The union of the sub-meshes is the
 * same solid as {@link pondScript}.
 */
export function pondSemanticScript(data: BuildingData): string {
  const l = pondLayout(data);
  const waterT = POND_WATER_SLAB_THICKNESS;
  const pondInner = l.side - 2 * l.wall;
  return [
    ...pondScalarLines(l),
    `pond_water_t = ${fmt(waterT)}`,
    `pond_inner = ${fmt(pondInner)}`,
    "",
    "# Plinth body below the water slab and its beveled rim around the pond.",
    `_pond_plinth_body = box(pond_side + 2 * pond_margin, pond_side + 2 * pond_margin, ${fmt(l.baseT - waterT)}, z0=-pond_base_t)`,
    "  | bevel(vertical, 0.03)",
    `_pond_plinth_rim = box(pond_side + 2 * pond_margin, pond_side + 2 * pond_margin, pond_water_t, z0=-pond_water_t)`,
    "  | bevel(vertical, 0.03)",
    `  | cut(box(pond_inner, pond_inner, pond_water_t + 0.02, z0=-pond_water_t - 0.01))`,
    `_pond_water = box(pond_inner, pond_inner, pond_water_t, z0=-pond_water_t)`,
    "",
    ...pondRingLines(l),
    ...pondCopingAndRailingLines(l),
    "",
    "pond__lime_plaster = _pond_plinth_body",
    "  | add(_pond_plinth_rim)",
    "  | add(_pond_ring)",
    "  | add(_pond_coping)",
    "  | add(_pond_posts)",
    "  | unwrap()",
    semanticMaterialOp("lime_plaster"),
    "",
    "pond__glazed_green = _pond_rails",
    "  | unwrap()",
    semanticMaterialOp("glazed_green"),
    "",
    "pond__pond_water = _pond_water",
    "  | unwrap()",
    semanticMaterialOp("pond_water"),
    "",
  ].join("\n");
}
