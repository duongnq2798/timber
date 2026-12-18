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

export const POND_POST_SPACING = 1.8;
/** Square masonry piers along the pond parapet (metres). */
export const POND_POST_SIZE = 0.28;
/** Solid parapet wall thickness and height above the coping (metres). */
export const POND_PARAPET_THICKNESS = 0.24;
export const POND_PARAPET_RISE = 0.44;
export const POND_CAP_WIDTH = 0.32;
export const POND_CAP_HEIGHT = 0.06;
/** Recessed rectangular gạch hoa chanh lattice bays (metres). */
export const POND_POCKET_DEPTH = 0.018;
export const POND_POCKET_HEIGHT = 0.3;
export const POND_POCKET_MARGIN = 0.09;
/** Green-glazed lattice plate seated in the middle of each open bay. */
export const POND_PANEL_THICKNESS = 0.03;
export const POND_PANEL_LAP = 0.012;
/** Lotus-bud finial profile crowning every pier: radius, height (metres). */
export const POND_BUD_PROFILE: [number, number][] = [
  [0.0, 0.0],
  [0.07, 0.02],
  [0.045, 0.085],
  [0.0, 0.13],
];
export const POND_BUD_SEGMENTS = 8;
export const POND_BUD_BASE_LIFT = 0;
export const POND_RAIL_WIDTH = 0.1;
export const POND_RAIL_THICKNESS = 0.08;

type Run = {
  from: [number, number];
  to: [number, number];
  /** Inset the post line from this run end by half a pier (stair opening). */
  gapStart?: boolean;
  gapEnd?: boolean;
};

/** Wall-centreline runs around the pond, split at the -y stair opening. */
function railingRuns(centre: number, gapHalf: number): Run[] {
  return [
    { from: [-centre, centre], to: [centre, centre] },
    { from: [-centre, -centre], to: [-gapHalf, -centre], gapEnd: true },
    { from: [gapHalf, -centre], to: [centre, -centre], gapStart: true },
    { from: [-centre, -centre], to: [-centre, centre] },
    { from: [centre, -centre], to: [centre, centre] },
  ];
}

/** Evenly spaced pier centres along each run, deduplicated at the corners. */
function postPositions(runs: Run[], postHalf: number): [number, number][] {
  const seen = new Set<string>();
  const positions: [number, number][] = [];
  for (const run of runs) {
    const dx = run.to[0] - run.from[0];
    const dy = run.to[1] - run.from[1];
    const full = Math.hypot(dx, dy);
    if (full <= 0) continue;
    const ux = dx / full;
    const uy = dy / full;
    const startPad = run.gapStart ? postHalf : 0;
    const endPad = run.gapEnd ? postHalf : 0;
    const startX = run.from[0] + ux * startPad;
    const startY = run.from[1] + uy * startPad;
    const endX = run.to[0] - ux * endPad;
    const endY = run.to[1] - uy * endPad;
    const length = Math.max(0, full - startPad - endPad);
    const bays = Math.max(1, Math.round(length / POND_POST_SPACING));
    for (let index = 0; index <= bays; index += 1) {
      const t = index / bays;
      const x = Math.round((startX + (endX - startX) * t) * 1e4) / 1e4;
      const y = Math.round((startY + (endY - startY) * t) * 1e4) / 1e4;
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

type Bay = {
  alongX: boolean;
  line: number;
  centre: number;
  length: number;
};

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
  wallRuns: Run[];
  bays: Bay[];
  wallBottomZ: number;
  wallTopZ: number;
  capBottomZ: number;
  capTopZ: number;
  pocketZ: number;
  budBaseZ: number;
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
  const centre = half - wall / 2;
  const runs = railingRuns(centre, gapHalf);
  const posts = postPositions(runs, POND_POST_SIZE / 2);
  const wallBottomZ = postBaseZ - 0.02;
  const wallTopZ = postBaseZ + POND_PARAPET_RISE;
  const capBottomZ = wallTopZ - 0.02;
  const capTopZ = wallTopZ + POND_CAP_HEIGHT;
  const pocketZ = wallBottomZ + POND_PARAPET_RISE / 2 + 0.02;
  const bays: Bay[] = [];
  for (const run of runs) {
    const dx = run.to[0] - run.from[0];
    const dy = run.to[1] - run.from[1];
    const alongX = Math.abs(dx) >= Math.abs(dy);
    const line = alongX ? run.from[1] : run.from[0];
    const lo = Math.min(alongX ? run.from[0] : run.from[1], alongX ? run.to[0] : run.to[1]);
    const hi = Math.max(alongX ? run.from[0] : run.from[1], alongX ? run.to[0] : run.to[1]);
    const onRun = posts
      .filter(([x, y]) =>
        alongX ? Math.abs(y - line) < 1e-6 && x >= lo - 1e-6 && x <= hi + 1e-6 : Math.abs(x - line) < 1e-6 && y >= lo - 1e-6 && y <= hi + 1e-6,
      )
      .map(([x, y]) => (alongX ? x : y))
      .sort((a, b) => a - b);
    for (let i = 1; i < onRun.length; i += 1) {
      const a = onRun[i - 1];
      const b = onRun[i];
      if (a === undefined || b === undefined) continue;
      const length = b - a - POND_POST_SIZE - 2 * POND_POCKET_MARGIN;
      if (length <= 0.1) continue;
      bays.push({ alongX, line, centre: (a + b) / 2, length });
    }
  }
  return {
    side: d.pondSide,
    half,
    bank,
    wall,
    centre,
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
    posts,
    runs,
    wallRuns: railingRuns(centre, gapHalf),
    bays,
    wallBottomZ,
    wallTopZ,
    capBottomZ,
    capTopZ,
    pocketZ,
    budBaseZ: postBaseZ + railH - 0.13 - POND_BUD_BASE_LIFT,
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
    `pond_parapet_t = ${fmt(POND_PARAPET_THICKNESS)}`,
    `pond_wall_z0 = ${fmt(l.wallBottomZ)}`,
    `pond_post_h = ${fmt(l.capTopZ - l.wallBottomZ)}`,
    `pond_wall_h = ${fmt(l.wallTopZ - l.wallBottomZ)}`,
    `pond_cap_w = ${fmt(POND_CAP_WIDTH)}`,
    `pond_cap_z = ${fmt((l.capBottomZ + l.capTopZ) / 2)}`,
    `pond_cap_h = ${fmt(l.capTopZ - l.capBottomZ)}`,
    `pond_pocket_d = ${fmt(POND_POCKET_DEPTH)}`,
    `pond_pocket_h = ${fmt(POND_POCKET_HEIGHT)}`,
    `pond_pocket_z = ${fmt(l.pocketZ)}`,
    `pond_panel_t = ${fmt(POND_PANEL_THICKNESS)}`,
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

/** Solid parapet wall boxes with recessed bay pockets on both faces. */
function pondParapetLines(l: PondLayout): string[] {
  const t = POND_PARAPET_THICKNESS;
  const wallBoxes: string[] = [];
  for (const run of l.wallRuns) {
    const dx = run.to[0] - run.from[0];
    const dy = run.to[1] - run.from[1];
    const length = Math.hypot(dx, dy);
    const midX = (run.from[0] + run.to[0]) / 2;
    const midY = (run.from[1] + run.to[1]) / 2;
    const alongX = Math.abs(dx) >= Math.abs(dy);
    const sx = alongX ? length : t;
    const sy = alongX ? t : length;
    wallBoxes.push(
      `  box(${fmt(sx)}, ${fmt(sy)}, pond_wall_h, z0=pond_wall_z0, at=(${fmt(midX)}, ${fmt(midY)}, 0))`,
    );
  }
  const capBoxes: string[] = [];
  for (const run of l.wallRuns) {
    const dx = run.to[0] - run.from[0];
    const dy = run.to[1] - run.from[1];
    const length = Math.hypot(dx, dy);
    const midX = (run.from[0] + run.to[0]) / 2;
    const midY = (run.from[1] + run.to[1]) / 2;
    const alongX = Math.abs(dx) >= Math.abs(dy);
    const sx = alongX ? length : POND_CAP_WIDTH;
    const sy = alongX ? POND_CAP_WIDTH : length;
    capBoxes.push(
      `box(${fmt(sx)}, ${fmt(sy)}, pond_cap_h, at=(${fmt(midX)}, ${fmt(midY)}, pond_cap_z))`,
    );
  }
  const pocketBoxes: string[] = [];
  for (const bay of l.bays) {
    if (bay.alongX) {
      pocketBoxes.push(
        `  box(${fmt(bay.length)}, ${fmt(t + 0.04)}, pond_pocket_h, at=(${fmt(bay.centre)}, ${fmt(bay.line)}, pond_pocket_z))`,
      );
    } else {
      pocketBoxes.push(
        `  box(${fmt(t + 0.04)}, ${fmt(bay.length)}, pond_pocket_h, at=(${fmt(bay.line)}, ${fmt(bay.centre)}, pond_pocket_z))`,
      );
    }
  }
  return [
    "",
    "# Solid masonry parapet walls with recessed rectangular lattice bays on",
    "# both the outer and inner faces.",
    `_pond_walls = ${wallBoxes[0] ?? "box(0.01, 0.01, 0.01)"}`,
    ...wallBoxes.slice(1).map((line) => `  | add(${line.trim()})`),
    pocketBoxes.length > 0 ? `  | cut([\n${pocketBoxes.join(",\n")}\n  ])` : "",
    "",
    "# Coping cap along the top of the parapet walls.",
    `_pond_cap = ${capBoxes[0] ?? "box(0.01, 0.01, 0.01)"}`,
    ...capBoxes.slice(1).map((box) => `  | add(${box})`),
  ];
}

/** Glazed green lattice panel inserts seated in the middle of every open bay. */
function pondPanelLines(l: PondLayout): string[] {
  const panelLen = (bay: Bay): number => bay.length + 2 * POND_PANEL_LAP;
  const panelH = POND_POCKET_HEIGHT + 2 * POND_PANEL_LAP;
  const lines: string[] = [];
  for (const bay of l.bays) {
    if (bay.alongX) {
      lines.push(
        `  box(${fmt(panelLen(bay))}, pond_panel_t, ${fmt(panelH)}, at=(${fmt(bay.centre)}, ${fmt(bay.line)}, pond_pocket_z))`,
      );
    } else {
      lines.push(
        `  box(pond_panel_t, ${fmt(panelLen(bay))}, ${fmt(panelH)}, at=(${fmt(bay.line)}, ${fmt(bay.centre)}, pond_pocket_z))`,
      );
    }
  }
  return lines;
}

function pondCopingAndRailingLines(l: PondLayout): string[] {
  const postAt = l.posts.map(([x, y]) => `(${fmt(x)}, ${fmt(y)}, 0)`).join(", ");
  const budProfile = POND_BUD_PROFILE.map(([r, h]) => `(${fmt(r)}, ${fmt(h)})`).join(", ");
  const budLines = l.posts.map(
    ([x, y], i) =>
      `_pond_bud_${i} = revolve([${budProfile}], segs=${POND_BUD_SEGMENTS}) | move(${fmt(x)}, ${fmt(y)}, ${fmt(l.budBaseZ)})`,
  );
  const panelLines = pondPanelLines(l);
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
    "# Square masonry piers on the coping, each crowned with a lotus bud.",
    `_pond_posts = box(pond_post, pond_post, pond_post_h, z0=pond_wall_z0, at=[${postAt}])`,
    ...budLines,
    "",
    "# Green-glazed lattice panels seated in the recessed bays of both faces.",
    `_pond_rails = [`,
    panelLines.join(",\n"),
    "]",
  ];
}

/** Sculta-Pipe source for the wooden maquette plinth and Linh Chieu pond. */
export function pondScript(data: BuildingData): string {
  const l = pondLayout(data);
  const budNames = l.posts.map((_, i) => `_pond_bud_${i}`);
  return [
    ...pondScalarLines(l),
    "",
    "# Wooden maquette base plinth, bevelled on its vertical corners.",
    `_pond_plinth = box(pond_side + 2 * pond_margin, pond_side + 2 * pond_margin, pond_base_t, z0=-pond_base_t)`,
    "  | bevel(vertical, 0.03)",
    "",
    ...pondRingLines(l),
    ...pondCopingAndRailingLines(l),
    ...pondParapetLines(l),
    "",
    "pond = _pond_plinth",
    "  | add(_pond_ring)",
    "  | add(_pond_coping)",
    "  | add(_pond_walls)",
    "  | add(_pond_cap)",
    "  | add(_pond_posts)",
    `  | add([${budNames.join(", ")}])`,
    "  | add(_pond_rails)",
    "  | unwrap()",
    materialOp(WOOD_LIGHT),
    "",
  ].join("\n");
}

/**
 * Semantic export source: splits the pond into its lime plaster masonry and
 * balustrade posts, the green glazed lattice panels and the water slab that
 * fills the pond interior at water level. The union of the sub-meshes is the
 * same solid as {@link pondScript}.
 */
export function pondSemanticScript(data: BuildingData): string {
  const l = pondLayout(data);
  const waterT = POND_WATER_SLAB_THICKNESS;
  const pondInner = l.side - 2 * l.wall;
  const budNames = l.posts.map((_, i) => `_pond_bud_${i}`);
  return [
    ...pondScalarLines(l),
    `pond_water_t = ${fmt(waterT)}`,
    `pond_inner = ${fmt(pondInner)}`,
    "",
    "# Plinth body below the water slab and its beveled rim around the pond.",
    `_pond_plinth_body = box(pond_side + 2 * pond_margin, pond_side + 2 * pond_margin, ${fmt(l.baseT - waterT)}, z0=-pond_base_t)`,
    "  | bevel(vertical, 0.03)",
    `_pond_plinth_rim = box(pond_side + 2 * pond_margin, pond_side + 2 * pond_margin, ${fmt(waterT)}, z0=-pond_water_t)`,
    "  | bevel(vertical, 0.03)",
    `  | cut(box(pond_inner, pond_inner, pond_water_t + 0.02, z0=-pond_water_t - 0.01))`,
    `_pond_water = box(pond_inner, pond_inner, pond_water_t, z0=-pond_water_t)`,
    "",
    ...pondRingLines(l),
    ...pondCopingAndRailingLines(l),
    ...pondParapetLines(l),
    "",
    "pond__lime_plaster = _pond_plinth_body",
    "  | add(_pond_plinth_rim)",
    "  | add(_pond_ring)",
    "  | add(_pond_coping)",
    "  | add(_pond_walls)",
    "  | add(_pond_cap)",
    "  | add(_pond_posts)",
    `  | add([${budNames.join(", ")}])`,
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
