import { WOOD_MID, fmt } from "../../load-data";
import type { KvcDimensions } from "../data";
import { CORNER_SIGNS, pt, slab, type KvcPart } from "../script";
import { WELD } from "./base";

/** Railing members around the gallery edge (metres). */
export const RAIL_INSET = 0.06;
export const RAIL_WIDTH = 0.08;
export const RAIL_HEIGHT = 0.08;
export const RAIL_POST_SIZE = 0.12;
export const RAIL_POST_RISE = 0.08;
/** Upper timber walls: board thickness and corner post size. */
export const WALL_THICKNESS = 0.08;
export const WALL_POST_SIZE = 0.2;
/** Sun window: frame width, ring band width and ray section. */
export const WINDOW_FRAME = 0.08;
export const WINDOW_RING_BAND = 0.08;
export const WINDOW_RAY_SECTION = 0.05;

/**
 * Balustrade rails and corner posts running round all four sides. The 96
 * turned con tiện spindles between the rails are not baked here: the viewer
 * draws them as one GPU InstancedMesh (`src/geometry/kvcBalusters.ts`).
 */
export function balustradePart(d: KvcDimensions): KvcPart {
  const r = d.galleryHalf - RAIL_INSET;
  const z0 = d.galleryTop;
  const top = z0 + d.railingHeight;
  const len = 2 * r;
  const rails = [z0, top - RAIL_HEIGHT].flatMap((zb) => [
    slab(len, RAIL_WIDTH, 0, -r, zb, zb + RAIL_HEIGHT),
    slab(len, RAIL_WIDTH, 0, r, zb, zb + RAIL_HEIGHT),
    slab(RAIL_WIDTH, len, -r, 0, zb, zb + RAIL_HEIGHT),
    slab(RAIL_WIDTH, len, r, 0, zb, zb + RAIL_HEIGHT),
  ]);
  const posts = CORNER_SIGNS.map(([sx, sy]) =>
    slab(RAIL_POST_SIZE, RAIL_POST_SIZE, sx * r, sy * r, z0, top + RAIL_POST_RISE),
  );
  return {
    name: "balustrade",
    tone: WOOD_MID,
    pieces: [
      {
        material: "lacquer_red",
        comment: "Red-lacquered top and bottom rails with the four corner posts.",
        members: [...rails, ...posts],
      },
    ],
  };
}

/** Square openings of the four walls, one per face, holding the sun windows. */
function openingCutters(d: KvcDimensions): string[] {
  const s = d.windowOpening;
  const h = d.wallHalf - WALL_THICKNESS / 2;
  const z0 = d.windowCentreZ - s / 2;
  const z1 = d.windowCentreZ + s / 2;
  const deep = 4 * WALL_THICKNESS;
  return [
    slab(s, deep, 0, -h, z0, z1),
    slab(s, deep, 0, h, z0, z1),
    slab(deep, s, -h, 0, z0, z1),
    slab(deep, s, h, 0, z0, z1),
  ];
}

/** Four red timber walls with corner posts, each pierced by a square opening. */
export function upperWallsPart(d: KvcDimensions): KvcPart {
  const side = 2 * d.wallHalf;
  const inner = side - 2 * WALL_THICKNESS;
  const z0 = d.galleryTop;
  const z1 = d.lowerEaveZ;
  const post = d.wallHalf - WALL_POST_SIZE / 2;
  const shell =
    `${slab(side, side, 0, 0, z0, z1)} | cut(${slab(inner, inner, 0, 0, z0 - 1, z1 + 1)})` +
    openingCutters(d).map((cutter) => ` | cut(${cutter})`).join("");
  return {
    name: "upperWalls",
    tone: WOOD_MID,
    pieces: [
      {
        material: "lacquer_red",
        comment: "Board walls of the upper storey with corner posts and the four window openings.",
        members: [
          shell,
          ...CORNER_SIGNS.map(([sx, sy]) =>
            slab(WALL_POST_SIZE, WALL_POST_SIZE, sx * post, sy * post, z0, z1),
          ),
        ],
      },
    ],
  };
}

/**
 * One sun window in the XZ plane at the origin: square frame flush with the
 * wall opening, an open ring and rays from the ring to the frame.
 */
function sunWindowLines(d: KvcDimensions): string[] {
  const s = d.windowOpening;
  const t = WALL_THICKNESS;
  const innerHalf = s / 2 - WINDOW_FRAME;
  const ro = d.windowRingRadius;
  const ri = ro - WINDOW_RING_BAND;
  const rays = Array.from({ length: d.windowSpokes }, (_, i) => {
    const angle = (360 * i) / d.windowSpokes;
    const rad = (angle * Math.PI) / 180;
    const reach = innerHalf / Math.max(Math.abs(Math.cos(rad)), Math.abs(Math.sin(rad)));
    const start = ro - WELD * 3;
    const end = reach + WELD * 2;
    const length = end - start;
    return (
      `box(${fmt(length)}, ${fmt(WINDOW_RAY_SECTION)}, ${fmt(WINDOW_RAY_SECTION)})` +
      ` | move(${fmt(start + length / 2)}, 0, 0) | rot(0, ${fmt(-angle)}, 0)`
    );
  });
  return [
    `_sunWindows_one = box(${fmt(s)}, ${fmt(t)}, ${fmt(s)})` +
      ` | cut(box(${fmt(2 * innerHalf)}, ${fmt(4 * t)}, ${fmt(2 * innerHalf)}))`,
    `  | add(pipe(${fmt(ro)}, ${fmt(ri)}, ${fmt(t)}, segs=48) | rot(90, 0, 0))`,
    `  | add([${rays.join(", ")}])`,
    "  | unwrap()",
  ];
}

/** The four round "sun" windows (cửa tròn tia mặt trời), one in each wall. */
export function sunWindowsPart(d: KvcDimensions): KvcPart {
  const h = d.wallHalf - WALL_THICKNESS / 2;
  const z = d.windowCentreZ;
  const faces: [number, string][] = [
    [0, pt([0, -h, z])],
    [90, pt([h, 0, z])],
    [180, pt([0, h, z])],
    [270, pt([-h, 0, z])],
  ];
  return {
    name: "sunWindows",
    tone: WOOD_MID,
    prelude: sunWindowLines(d),
    pieces: [
      {
        material: "lacquer_red",
        comment: `Ring, ${d.windowSpokes} rays and frame of each round window in its opening.`,
        members: faces.map(
          ([angle, at]) => `_sunWindows_one | rot(0, 0, ${angle}) | move${at}`,
        ),
      },
    ],
  };
}
