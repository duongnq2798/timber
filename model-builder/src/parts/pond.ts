import {
  BASE_PLINTH_MARGIN,
  BASE_PLINTH_THICKNESS,
  POND_COPING_HEIGHT,
  POND_COPING_OVERHANG,
  POND_RAILING_HEIGHT,
  POND_WALL_THICKNESS,
  fmt,
  modelDimensions,
  type BuildingData,
} from "../load-data";

export const POND_POST_SPACING = 1.5;
export const POND_POST_SIZE = 0.12;
export const POND_RAIL_WIDTH = 0.1;
export const POND_RAIL_THICKNESS = 0.08;

/** Wooden maquette base tone (#C69C6D) as display sRGB. */
export const POND_WOOD_COLOR: [number, number, number] = [0.776, 0.612, 0.427];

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

/** Sculta-Pipe source for the wooden maquette plinth and Linh Chieu pond. */
export function pondScript(data: BuildingData): string {
  const d = modelDimensions(data);
  const side = d.pondSide;
  const half = d.pondHalf;
  const bank = d.bankHeight;
  const wall = POND_WALL_THICKNESS;
  const centre = half - wall / 2;
  const gap = d.stepsGapWidth;
  const gapHalf = gap / 2;
  const margin = BASE_PLINTH_MARGIN;
  const baseT = BASE_PLINTH_THICKNESS;
  const copingH = POND_COPING_HEIGHT;
  const copingOver = POND_COPING_OVERHANG;
  const copingW = wall + 2 * copingOver;
  const railH = POND_RAILING_HEIGHT;
  const railW = POND_RAIL_WIDTH;
  const railT = POND_RAIL_THICKNESS;
  const postS = POND_POST_SIZE;
  const postBaseZ = bank + copingH;
  const railZ = postBaseZ + railH - railT / 2;
  const runs = railingRuns(centre, gapHalf);
  const posts = postPositions(runs);
  const postAt = posts
    .map(([x, y]) => `(${fmt(x)}, ${fmt(y)}, 0)`)
    .join(", ");
  const railLines = runs.map((run) => {
    const dx = run.to[0] - run.from[0];
    const dy = run.to[1] - run.from[1];
    const length = Math.hypot(dx, dy);
    const midX = (run.from[0] + run.to[0]) / 2;
    const midY = (run.from[1] + run.to[1]) / 2;
    const size = Math.abs(dx) >= Math.abs(dy)
      ? `box(${fmt(length)}, ${fmt(railW)}, ${fmt(railT)}`
      : `box(${fmt(railW)}, ${fmt(length)}, ${fmt(railT)}`;
    return `  ${size}, at=(${fmt(midX)}, ${fmt(midY)}, ${fmt(railZ)}))`;
  });
  const copingYLeft = -(half + copingOver + gapHalf) / 2;
  const copingSeg = half + copingOver - gapHalf;
  const copingZ = bank + copingH / 2;

  return [
    'units("m")',
    `pond_side = ${fmt(side)}`,
    `pond_bank = ${fmt(bank)}`,
    `pond_wall = ${fmt(wall)}`,
    `pond_centre = ${fmt(centre)}`,
    `pond_gap = ${fmt(gap)}`,
    `pond_margin = ${fmt(margin)}`,
    `pond_base_t = ${fmt(baseT)}`,
    `pond_coping_h = ${fmt(copingH)}`,
    `pond_coping_w = ${fmt(copingW)}`,
    `pond_coping_over = ${fmt(copingOver)}`,
    `pond_rail_h = ${fmt(railH)}`,
    `pond_rail_w = ${fmt(railW)}`,
    `pond_rail_t = ${fmt(railT)}`,
    `pond_post = ${fmt(postS)}`,
    `pond_post_base = ${fmt(postBaseZ)}`,
    `pond_rail_z = ${fmt(railZ)}`,
    "",
    "# Wooden maquette base plinth, bevelled on its vertical corners.",
    `_pond_plinth = box(pond_side + 2 * pond_margin, pond_side + 2 * pond_margin, pond_base_t, z0=-pond_base_t)`,
    "  | bevel(vertical, 0.03)",
    "",
    "# Pond bank ring recessed to the plinth top, with the -y stair opening.",
    `_pond_ring = box(pond_side, pond_side, pond_bank + 0.01, z0=-0.01)`,
    `  | cut(box(pond_side - 2 * pond_wall, pond_side - 2 * pond_wall, pond_bank + 0.2, z0=-0.02))`,
    `  | cut(box(pond_gap, pond_wall + 0.8, pond_bank + 1, at=(0, -pond_centre, pond_bank / 2)))`,
    "  | bevel(vertical, 0.02)",
    "",
    "# Stone coping frame around the bank top, split at the stair opening.",
    `_pond_coping = [`,
    `  box(pond_side + 2 * pond_coping_over, pond_coping_w, pond_coping_h, at=(0, pond_centre, ${fmt(copingZ)})),`,
    `  box(${fmt(copingSeg)}, pond_coping_w, pond_coping_h, at=(${fmt(copingYLeft)}, -pond_centre, ${fmt(copingZ)})),`,
    `  box(${fmt(copingSeg)}, pond_coping_w, pond_coping_h, at=(${fmt(-copingYLeft)}, -pond_centre, ${fmt(copingZ)})),`,
    `  box(pond_coping_w, pond_side + 2 * pond_coping_over, pond_coping_h, at=(-pond_centre, 0, ${fmt(copingZ)})),`,
    `  box(pond_coping_w, pond_side + 2 * pond_coping_over, pond_coping_h, at=(pond_centre, 0, ${fmt(copingZ)}))`,
    "]",
    "",
    "# Railing posts on the coping with open bays between them.",
    `_pond_posts = box(pond_post, pond_post, pond_rail_h, z0=pond_post_base, at=[${postAt}])`,
    `_pond_rails = [`,
    ...railLines.map((line) => `${line},`),
    "]",
    "",
    "pond = _pond_plinth",
    "  | add(_pond_ring)",
    "  | add(_pond_coping)",
    "  | add(_pond_posts)",
    "  | add(_pond_rails)",
    "  | unwrap()",
    `  | mat("wood_base", color=(${POND_WOOD_COLOR.join(", ")}), roughness=0.72)`,
    "",
  ].join("\n");
}
