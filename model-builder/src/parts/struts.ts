import {
  WOOD_MID,
  assemblyDimensions,
  fmt,
  materialOp,
  type AssemblyDimensions,
  type BuildingData,
  type WoodTone,
} from "../load-data";

/** Wooden collar ring clamping the struts around the pillar shaft (metres). */
export const STRUT_COLLAR_THICKNESS = 0.06;
export const STRUT_COLLAR_HEIGHT = 0.2;
/** Depth of the horizontal tie beams and how far they sit below the floor. */
export const STRUT_TIE_HEIGHT = 0.2;
export const STRUT_CARDINAL_TIE_DROP = 0.18;
export const STRUT_DIAGONAL_TIE_DROP = 0.34;
/** Extra length past the pillar surface and the floor edge, trimmed by cuts. */
export const STRUT_ROOT_OVERLAP = 0.3;
export const STRUT_TIP_OVERLAP = 0.25;
/** Crossing tie-beam collar around the shaft at the cardinal tie level. */
export const STRUT_CROSS_TIE_WIDTH = 0.16;
/** Short angled con sơn knee braces under the beam ring (metres). */
export const STRUT_CONS_SECTION = 0.12;
export const STRUT_CONS_REACH = 0.45;
/** Outer hanging trụ lửng posts dropping from the floor beams (metres). */
export const STRUT_HANGING_POST_SIZE = 0.12;
export const STRUT_HANGING_POST_DROP = 0.42;

export type StrutDirection = {
  ux: number;
  uy: number;
  diagonal: boolean;
  planAngleDeg: number;
};

/** The 4 corner and 4 mid-side directions (struts.count = 8). */
export function strutDirections(d: AssemblyDimensions): StrutDirection[] {
  const root = Math.SQRT1_2;
  const dirs: [number, number, boolean][] = [
    [1, 0, false],
    [0, 1, false],
    [-1, 0, false],
    [0, -1, false],
    [root, root, true],
    [-root, root, true],
    [-root, -root, true],
    [root, -root, true],
  ];
  const count = Math.max(1, d.strutCount);
  return dirs.slice(0, count).map(([ux, uy, diagonal]) => ({
    ux,
    uy,
    diagonal,
    planAngleDeg: (Math.atan2(uy, ux) * 180) / Math.PI,
  }));
}

/** The pillar volume the strut roots and ties are notched against. */
function pillarCutter(d: AssemblyDimensions): string {
  const shaftH = d.pillarHeight - d.pillarCapitalHeight;
  return (
    `cyl(${fmt(d.pillarRadius)}, ${fmt(shaftH)}, segs=48, z0=0)` +
    ` | add(cyl(${fmt(d.pillarRadius + d.pillarCapitalProjection)}, ` +
    `${fmt(d.pillarCapitalHeight)}, segs=48, z0=${fmt(shaftH)}))`
  );
}

/** The four perimeter beams the tie ends are notched against. */
function beamCutters(d: AssemblyDimensions): string[] {
  const w = d.floorBeamWidth;
  const h = d.floorBeamHeight;
  const centre = d.floorBeamBottomZ + h / 2;
  const off = d.floorHalf - w / 2;
  const len = d.pavilionSide;
  return [
    `box(${fmt(w)}, ${fmt(len)}, ${fmt(h)}, at=(${fmt(off)}, 0, ${fmt(centre)}))`,
    `box(${fmt(w)}, ${fmt(len)}, ${fmt(h)}, at=(${fmt(-off)}, 0, ${fmt(centre)}))`,
    `box(${fmt(len)}, ${fmt(w)}, ${fmt(h)}, at=(0, ${fmt(off)}, ${fmt(centre)}))`,
    `box(${fmt(len)}, ${fmt(w)}, ${fmt(h)}, at=(0, ${fmt(-off)}, ${fmt(centre)}))`,
  ];
}

/** Outer trimming cuts that keep the strut tips inside the floor footprint. */
function tipCutters(d: AssemblyDimensions): string[] {
  const half = d.floorHalf;
  const z = d.floorBeamBottomZ - 1;
  return [
    `box(10, 40, 4, at=(${fmt(half + 5)}, 0, ${fmt(z)}))`,
    `box(10, 40, 4, at=(${fmt(-half - 5)}, 0, ${fmt(z)}))`,
    `box(40, 10, 4, at=(0, ${fmt(half + 5)}, ${fmt(z)}))`,
    `box(40, 10, 4, at=(0, ${fmt(-half - 5)}, ${fmt(z)}))`,
  ];
}

function strutLine(
  index: number,
  dir: StrutDirection,
  d: AssemblyDimensions,
): string {
  const section = 2 * d.strutRadius;
  const rootR = d.pillarRadius;
  const rootX = dir.ux * rootR;
  const rootY = dir.uy * rootR;
  const tipPlan = d.floorHalf - section / 2;
  const tipDist = tipPlan * Math.hypot(dir.ux, dir.uy);
  const run = tipDist - rootR;
  const rise = d.floorBeamBottomZ - d.strutRootZ;
  const tiltDeg = (Math.atan2(rise, run) * 180) / Math.PI;
  const start = -STRUT_ROOT_OVERLAP;
  const end = run + STRUT_TIP_OVERLAP;
  const length = end - start;
  const mid = (start + end) / 2;
  const cuts = [
    `cut(_strut_pillar)`,
    `cut(box(30, 30, 10, at=(0, 0, ${fmt(d.floorBeamBottomZ + 5)})))`,
    ...tipCutters(d).map((box) => `cut(${box})`),
  ];
  return (
    `_strut_${index} = box(${fmt(length)}, ${fmt(section)}, ${fmt(section)})` +
    ` | move(${fmt(mid)}, 0, 0) | rot(0, ${fmt(-tiltDeg)}, 0)` +
    ` | rot(0, 0, ${fmt(dir.planAngleDeg)}) | move(${fmt(rootX)}, ${fmt(rootY)}, ${fmt(d.strutRootZ)})` +
    `\n  | ${cuts.join("\n  | ")}`
  );
}

function tieLine(
  index: number,
  dir: StrutDirection,
  d: AssemblyDimensions,
  beams: string[],
): string {
  const section = 2 * d.strutRadius;
  const drop = dir.diagonal ? STRUT_DIAGONAL_TIE_DROP : STRUT_CARDINAL_TIE_DROP;
  const tieZ = d.floorUndersideZ - drop;
  const edge = d.floorHalf - d.floorBeamWidth;
  const end = edge * Math.hypot(dir.ux, dir.uy) + STRUT_TIP_OVERLAP;
  const start = -STRUT_ROOT_OVERLAP;
  const length = end - start;
  const mid = (start + end) / 2;
  const cuts = [
    `cut(_strut_pillar)`,
    ...beams.map((box) => `cut(${box})`),
    ...tipCutters(d).map((box) => `cut(${box})`),
  ];
  return (
    `_tie_${index} = box(${fmt(length)}, ${fmt(section)}, ${fmt(STRUT_TIE_HEIGHT)})` +
    ` | move(${fmt(mid)}, 0, 0) | rot(0, 0, ${fmt(dir.planAngleDeg)})` +
    ` | move(0, 0, ${fmt(tieZ)})` +
    `\n  | ${cuts.join("\n  | ")}`
  );
}

/** Crossing tie beam on one cardinal axis, notched to shaft, beams and edge. */
function crossTieLine(
  index: number,
  dir: StrutDirection,
  d: AssemblyDimensions,
  beams: string[],
): string {
  const width = STRUT_CROSS_TIE_WIDTH;
  const tieZ = d.floorUndersideZ - STRUT_CARDINAL_TIE_DROP;
  const edge = d.floorHalf - d.floorBeamWidth;
  const end = edge + STRUT_TIP_OVERLAP;
  const length = 2 * end;
  const cuts = [
    `cut(_strut_pillar)`,
    ...beams.map((box) => `cut(${box})`),
    ...tipCutters(d).map((box) => `cut(${box})`),
  ];
  return (
    `_xtie_${index} = box(${fmt(length)}, ${fmt(width)}, ${fmt(STRUT_TIE_HEIGHT)})` +
    ` | rot(0, 0, ${fmt(dir.planAngleDeg)}) | move(0, 0, ${fmt(tieZ)})` +
    `\n  | ${cuts.join("\n  | ")}`
  );
}

/** Short angled con sơn knee brace from the tie up to the beam ring. */
function conSonLine(
  index: number,
  dir: StrutDirection,
  d: AssemblyDimensions,
  beams: string[],
): string {
  const section = STRUT_CONS_SECTION;
  const rootR = d.pillarRadius;
  const tipPlan = d.floorHalf - section / 2;
  const tipDist = tipPlan * Math.hypot(dir.ux, dir.uy);
  const startDist = Math.max(rootR + 0.05, tipDist - STRUT_CONS_REACH);
  const startZ = d.floorUndersideZ - STRUT_CARDINAL_TIE_DROP + 0.02;
  const rise = d.floorBeamBottomZ - startZ;
  const run = tipDist - startDist;
  const tiltDeg = (Math.atan2(rise, run) * 180) / Math.PI;
  const length = Math.hypot(run, rise) + 0.12;
  const rootX = dir.ux * startDist;
  const rootY = dir.uy * startDist;
  const cuts = [
    `cut(_strut_pillar)`,
    ...beams.map((box) => `cut(${box})`),
    ...tipCutters(d).map((box) => `cut(${box})`),
  ];
  return (
    `_conson_${index} = box(${fmt(length)}, ${fmt(section)}, ${fmt(section)})` +
    ` | move(${fmt(length / 2 - 0.06)}, 0, 0) | rot(0, ${fmt(-tiltDeg)}, 0)` +
    ` | rot(0, 0, ${fmt(dir.planAngleDeg)}) | move(${fmt(rootX)}, ${fmt(rootY)}, ${fmt(startZ)})` +
    `\n  | ${cuts.join("\n  | ")}`
  );
}

/** Outer hanging trụ lửng post from the floor beam underside past the tie. */
function hangingPostLine(
  index: number,
  dir: StrutDirection,
  d: AssemblyDimensions,
): string {
  const section = 2 * d.strutRadius;
  const tipPlan = d.floorHalf - section / 2;
  const reach = tipPlan * Math.hypot(dir.ux, dir.uy);
  const x = dir.ux * reach;
  const y = dir.uy * reach;
  const top = d.floorBeamBottomZ;
  const bottom = top - STRUT_HANGING_POST_DROP;
  const size = STRUT_HANGING_POST_SIZE;
  return `  box(${fmt(size)}, ${fmt(size)}, ${fmt(STRUT_HANGING_POST_DROP)}, at=(${fmt(x)}, ${fmt(y)}, ${fmt((top + bottom) / 2)}))`;
}

/** Sculta-Pipe source for the eight struts, eight ties and the pillar collar. */
export function strutsScript(
  data: BuildingData,
  tone: WoodTone = WOOD_MID,
): string {
  const d = assemblyDimensions(data);
  const dirs = strutDirections(d);
  const beams = beamCutters(d);
  const struts = dirs.map((dir, i) => strutLine(i, dir, d));
  const ties = dirs.map((dir, i) => tieLine(i, dir, d, beams));
  const crossTies = dirs
    .filter((dir) => !dir.diagonal)
    .slice(0, 2)
    .map((dir, i) => crossTieLine(i, dir, d, beams));
  const cons = dirs.map((dir, i) => conSonLine(i, dir, d, beams));
  const hanging = dirs.map((dir, i) => hangingPostLine(i, dir, d));
  return [
    'units("m")',
    `strut_collar_ro = ${fmt(d.pillarRadius + STRUT_COLLAR_THICKNESS)}`,
    `strut_collar_ri = ${fmt(d.pillarRadius)}`,
    `strut_collar_h = ${fmt(STRUT_COLLAR_HEIGHT)}`,
    `strut_root_z = ${fmt(d.strutRootZ)}`,
    "",
    "# Pillar outline used to notch every strut root and tie end to the shaft.",
    `_strut_pillar = ${pillarCutter(d)}`,
    "",
    "# Eight straight diagonal struts rising from the pillar to the floor beams.",
    ...struts,
    "",
    "# Eight horizontal ties forming a timber triangle with each strut.",
    ...ties,
    "",
    "# Crossing tie-beam collar locked across the shaft on both cardinal axes.",
    ...crossTies,
    "",
    "# Angled con sơn knee braces and outer hanging trụ lửng posts.",
    ...cons,
    "_strut_hanging = [",
    ...hanging.map((line) => `${line},`),
    "]",
    "",
    "# Collar ring around the shaft tying all eight struts into one frame.",
    `_strut_collar = pipe(strut_collar_ro, strut_collar_ri, strut_collar_h, segs=48, at=(0, 0, strut_root_z))`,
    "",
    "struts = _strut_collar",
    `  | add([${dirs.map((_, i) => `_strut_${i}`).join(", ")}])`,
    `  | add([${dirs.map((_, i) => `_tie_${i}`).join(", ")}])`,
    "  | add([_xtie_0, _xtie_1])",
    `  | add([${dirs.map((_, i) => `_conson_${i}`).join(", ")}])`,
    "  | add(_strut_hanging)",
    "  | unwrap()",
    materialOp(tone),
    "",
  ].join("\n");
}
