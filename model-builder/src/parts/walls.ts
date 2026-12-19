import {
  WOOD_MID,
  assemblyDimensions,
  fmt,
  materialOp,
  type AssemblyDimensions,
  type BuildingData,
  type WoodTone,
} from "../load-data";
import { columnPlacements } from "./columns";

/** Railing and lattice wall sizes for the pavilion (metres). */
export const WALL_RAILING_INSET = 0.08;
export const WALL_RAIL_WIDTH = 0.08;
export const WALL_RAIL_HEIGHT = 0.08;
export const WALL_POST_SIZE = 0.09;
export const WALL_BALUSTER_SPACING = 0.24;
export const WALL_BALUSTER_INSET = 0.12;
export const WALL_BALUSTER_SEGMENTS = 6;
/** Unit-height turned baluster profile (lan can con tiện), matching the viewer. */
export const WALL_BALUSTER_PROFILE: [number, number][] = [
  [0.03, 0],
  [0.052, 0.04],
  [0.044, 0.13],
  [0.024, 0.3],
  [0.02, 0.46],
  [0.034, 0.62],
  [0.052, 0.78],
  [0.055, 1],
];
/** Square entrance jamb posts framing the open -y stair walkway. */
export const WALL_JAMB_POST_SIZE = 0.09;
export const WALL_PANEL_DEPTH = 0.07;
export const WALL_PANEL_RAIL = 0.06;
export const WALL_PANEL_SLAT = 0.035;
export const WALL_PANEL_HEIGHT = 0.93;
export const WALL_PANEL_SLAT_FRACTIONS = [0.3, 0.6, 0.9];
export const WALL_LEDGE_WIDTH = 0.26;
export const WALL_LEDGE_HEIGHT = 0.08;

type Run = { from: [number, number]; to: [number, number] };

type WallLayout = {
  railingHalf: number;
  gapHalf: number;
  runs: Run[];
  cornerPosts: [number, number][];
  jambPosts: [number, number][];
  balusters: [number, number][];
  panelSides: ("+y" | "+x" | "-x")[];
  ledgeCenter: number;
};

function balusterPositions(runs: Run[]): [number, number][] {
  const positions: [number, number][] = [];
  for (const run of runs) {
    const dx = run.to[0] - run.from[0];
    const dy = run.to[1] - run.from[1];
    const length = Math.hypot(dx, dy);
    const usable = length - 2 * WALL_BALUSTER_INSET;
    if (usable <= 0) {
      continue;
    }
    const count = Math.max(1, Math.round(usable / WALL_BALUSTER_SPACING));
    for (let i = 0; i < count; i += 1) {
      const along = WALL_BALUSTER_INSET + ((i + 0.5) * usable) / count;
      const t = along / length;
      positions.push([
        run.from[0] + dx * t,
        run.from[1] + dy * t,
      ]);
    }
  }
  return positions;
}

/** Pure layout of the perimeter railing, corner posts and three wall panels. */
export function wallLayout(data: BuildingData): WallLayout {
  const d = assemblyDimensions(data);
  const railingHalf = d.floorHalf - WALL_RAILING_INSET;
  const gapHalf = d.stepsGapWidth / 2;
  const runs: Run[] = [
    { from: [-railingHalf, railingHalf], to: [railingHalf, railingHalf] },
    { from: [railingHalf, -railingHalf], to: [railingHalf, railingHalf] },
    { from: [-railingHalf, railingHalf], to: [-railingHalf, -railingHalf] },
    { from: [gapHalf, -railingHalf], to: [railingHalf, -railingHalf] },
    { from: [-railingHalf, -railingHalf], to: [-gapHalf, -railingHalf] },
  ];
  return {
    railingHalf,
    gapHalf,
    runs,
    cornerPosts: [
      [-railingHalf, -railingHalf],
      [railingHalf, -railingHalf],
      [railingHalf, railingHalf],
      [-railingHalf, railingHalf],
    ],
    jambPosts: [
      [-gapHalf, -railingHalf],
      [gapHalf, -railingHalf],
    ],
    balusters: balusterPositions(runs),
    panelSides: ["+y", "+x", "-x"],
    ledgeCenter: (d.columnHalf + railingHalf + WALL_RAIL_WIDTH / 2) / 2,
  };
}

function railLines(layout: WallLayout, z: number): string[] {
  const w = WALL_RAIL_WIDTH;
  const h = WALL_RAIL_HEIGHT;
  const lines: string[] = [];
  for (const run of layout.runs) {
    const dx = run.to[0] - run.from[0];
    const dy = run.to[1] - run.from[1];
    const length = Math.hypot(dx, dy);
    const midX = (run.from[0] + run.to[0]) / 2;
    const midY = (run.from[1] + run.to[1]) / 2;
    const alongX = Math.abs(dx) >= Math.abs(dy);
    const sx = alongX ? length : w;
    const sy = alongX ? w : length;
    lines.push(
      `  box(${fmt(sx)}, ${fmt(sy)}, ${fmt(h)}, at=(${fmt(midX)}, ${fmt(midY)}, ${fmt(z)})) | bevel(vertical, 0.01),`,
    );
  }
  return lines;
}

function panelLines(d: AssemblyDimensions): string[] {
  const lines: string[] = [];
  const half = d.columnHalf;
  const span = 2 * half;
  const depth = WALL_PANEL_DEPTH;
  const rail = WALL_PANEL_RAIL;
  const bottom = d.floorTopY + d.railingHeight;
  const top = bottom + WALL_PANEL_HEIGHT;
  const railZ = [bottom - 0.01 + rail / 2, (bottom + top) / 2, top - rail / 2];
  const slatBottom = bottom - 0.01 + rail;
  const slatHeight = top - rail - slatBottom;
  const slatZ = slatBottom + slatHeight / 2;
  const sides = [
    { alongY: false, sign: 1 },
    { alongY: true, sign: 1 },
    { alongY: true, sign: -1 },
  ];
  const boxAt = (
    alongY: boolean,
    sign: number,
    along: number,
    across: number,
    height: number,
    z: number,
    alongSize: number,
    acrossSize: number,
  ): string => {
    const sx = alongY ? acrossSize : alongSize;
    const sy = alongY ? alongSize : acrossSize;
    const x = alongY ? sign * across : along;
    const y = alongY ? along : sign * across;
    return `  box(${fmt(sx)}, ${fmt(sy)}, ${fmt(height)}, at=(${fmt(x)}, ${fmt(y)}, ${fmt(z)})),`;
  };
  for (const { alongY, sign } of sides) {
    for (const z of railZ) {
      lines.push(boxAt(alongY, sign, 0, half, rail, z, span, depth));
    }
    for (const fraction of WALL_PANEL_SLAT_FRACTIONS) {
      for (const s of [-1, 1]) {
        lines.push(
          boxAt(alongY, sign, s * fraction * half, half, slatHeight, slatZ, WALL_PANEL_SLAT, depth),
        );
      }
    }
  }
  return lines;
}

function ledgeLines(layout: WallLayout, d: AssemblyDimensions): string[] {
  const span = 2 * d.columnHalf;
  const w = WALL_LEDGE_WIDTH;
  const h = WALL_LEDGE_HEIGHT;
  const z = d.floorTopY + d.railingHeight - h / 2;
  const c = layout.ledgeCenter;
  return [
    `  box(${fmt(span)}, ${fmt(w)}, ${fmt(h)}, at=(0, ${fmt(c)}, ${fmt(z)})),`,
    `  box(${fmt(w)}, ${fmt(span)}, ${fmt(h)}, at=(${fmt(c)}, 0, ${fmt(z)})),`,
    `  box(${fmt(w)}, ${fmt(span)}, ${fmt(h)}, at=(${fmt(-c)}, 0, ${fmt(z)})),`,
  ];
}

/** Sculta-Pipe source for the railing, corner posts and lattice wall panels. */
export function wallsScript(
  data: BuildingData,
  tone: WoodTone = WOOD_MID,
): string {
  const d = assemblyDimensions(data);
  const layout = wallLayout(data);
  const railZ = [
    d.floorTopY + WALL_RAIL_HEIGHT / 2,
    d.floorTopY + d.railingHeight - WALL_RAIL_HEIGHT / 2,
  ];
  const balusterHeight = d.railingHeight - 2 * WALL_RAIL_HEIGHT;
  const balusterBase = d.floorTopY + WALL_RAIL_HEIGHT;
  const profile = WALL_BALUSTER_PROFILE.map(
    ([r, h]) => `(${fmt(r)}, ${fmt(h * balusterHeight)})`,
  ).join(", ");
  const postH = d.railingHeight;
  const postLines = layout.cornerPosts.map(
    ([x, y]) =>
      `  box(${fmt(WALL_POST_SIZE)}, ${fmt(WALL_POST_SIZE)}, ${fmt(postH)}, at=(${fmt(x)}, ${fmt(y)}, ${fmt(d.floorTopY + postH / 2)})) | bevel(vertical, 0.012),`,
  );
  const jambLines = layout.jambPosts.map(
    ([x, y]) =>
      `  box(${fmt(WALL_JAMB_POST_SIZE)}, ${fmt(WALL_JAMB_POST_SIZE)}, ${fmt(postH)}, at=(${fmt(x)}, ${fmt(y)}, ${fmt(d.floorTopY + postH / 2)})) | bevel(vertical, 0.012),`,
  );
  const balusterLines = layout.balusters.map(
    ([x, y]) =>
      `  revolve([${profile}], segs=${WALL_BALUSTER_SEGMENTS}) | move(${fmt(x)}, ${fmt(y)}, ${fmt(balusterBase)}),`,
  );
  const columns = columnPlacements(d).map(
    (c) =>
      `  cyl(${fmt(c.radius)}, ${fmt(d.floorToEave)}, segs=24, z0=0) | move(${fmt(c.x)}, ${fmt(c.y)}, ${fmt(d.floorTopY)}),`,
  );
  return [
    'units("m")',
    `walls_rail_h = ${fmt(d.railingHeight)}`,
    `walls_rail_z0 = ${fmt(railZ[0])}`,
    `walls_rail_z1 = ${fmt(railZ[1])}`,
    "",
    "# Perimeter railing rails on the deck, open at the -y stair entrance.",
    "_walls_rails = [",
    ...railLines(layout, railZ[0]),
    ...railLines(layout, railZ[1]),
    "]",
    "",
    "# Square corner posts and turned balusters between the rails.",
    "_walls_posts = [",
    ...postLines,
    ...jambLines,
    "]",
    "_walls_balusters = [",
    ...balusterLines,
    "]",
    "",
    "# Lattice wall panels on the +y, +x and -x sides, with sill ledges.",
    "_walls_panels = [",
    ...panelLines(d),
    "]",
    "_walls_ledges = [",
    ...ledgeLines(layout, d),
    "]",
    "",
    "# Column outline: every wall member is notched to the column surfaces.",
    "_walls_columns = [",
    ...columns,
    "]",
    "",
    "walls = _walls_rails",
    "  | add(_walls_posts)",
    "  | add(_walls_balusters)",
    "  | add(_walls_panels)",
    "  | add(_walls_ledges)",
    "  | cut(_walls_columns)",
    "  | unwrap()",
    materialOp(tone),
    "",
  ].join("\n");
}
