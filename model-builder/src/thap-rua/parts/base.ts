import { WOOD_LIGHT, fmt } from "../../load-data";
import {
  PLINTH_LOWER_STEP,
  WATER_THICKNESS,
  type ThapRuaDimensions,
} from "../data";
import { boxAt, polygonLiteral, slab, type ThapRuaPart } from "../script";

/** Overlap that welds stacked members into one watertight shell (metres). */
export const WELD = 0.01;

/** Segments around each islet bank course (multiple of 4 pins the principal axes). */
const SHORE_SEGMENTS = 96;

/**
 * Shore undulation layers: weights of sin²(2mθ) indentations as a fraction of
 * the half-axis. Every layer vanishes on the ±X and ±Y axes and is even under
 * θ → -θ and θ → π-θ, so each course keeps the exact principal diameters, the
 * exact waterline ring and bilateral mirror symmetry on both axes. Six layers
 * give a visibly irregular, lobed natural shoreline instead of a plain oval.
 */
const SHORE_UNDULATION = [0.03, 0.025, 0.018, 0.012, 0.008, 0.005] as const;

/**
 * Bank profile knots: [height fraction, inset from the principal half-axes,
 * undulation strength]. The waterline course (t = 0) is the widest ring, so the
 * turf bank slopes gently down and flares directly into the lake with no
 * vertical retaining wall; the last metre rounds over onto the level grass top.
 */
const SHORE_COURSES: readonly (readonly [number, number, number])[] = [
  [0.0, 0.0, 1.15],
  [0.08, 0.08, 1.12],
  [0.2, 0.22, 1.08],
  [0.42, 0.5, 1.03],
  [0.58, 0.95, 0.96],
  [0.72, 1.5, 0.86],
  [0.84, 1.9, 0.75],
  [0.94, 2.15, 0.64],
  [1.0, 2.25, 0.58],
];

type ShoreProfileOptions = {
  segments?: number;
  undulation?: readonly number[];
  /** Scales the undulation weights for one bank course (0 = plain ellipse). */
  strength?: number;
};

function ellipseProfile(
  z: number,
  halfX: number,
  halfY: number,
  {
    segments = SHORE_SEGMENTS,
    undulation = SHORE_UNDULATION,
    strength = 1,
  }: ShoreProfileOptions = {},
): string {
  const points = Array.from({ length: segments }, (_, index) => {
    const angle = (2 * Math.PI * index) / segments;
    const indent = undulation.reduce(
      (sum, weight, layer) => sum + weight * Math.sin(2 * (layer + 1) * angle) ** 2,
      0,
    );
    const scale = 1 - strength * indent;
    return `(${fmt(halfX * scale * Math.cos(angle))}, ${fmt(halfY * scale * Math.sin(angle))})`;
  });
  return `(${fmt(z)}, [${points.join(", ")}])`;
}

/** Segments around the oval water basin rim. */
export const LAKE_SEGMENTS = 48;

/** Hoàn Kiếm Lake: a 48-segment concentric oval water sheet around Turtle Islet. */
export function lakeWaterPart(d: ThapRuaDimensions): ThapRuaPart {
  const halfX = d.lakeLength / 2;
  const halfY = d.lakeWidth / 2;
  const bottom = d.waterZ - WATER_THICKNESS;
  const rim = Array.from({ length: LAKE_SEGMENTS }, (_, index) => {
    const angle = (2 * Math.PI * index) / LAKE_SEGMENTS;
    return [halfX * Math.cos(angle), halfY * Math.sin(angle)] as [number, number];
  });
  const sheet = `extrude2d(${polygonLiteral(rim)}, ${fmt(bottom)}, ${fmt(d.waterZ)})`;
  return {
    name: "lakeWater",
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "pond_water",
        comment: "Calm jade-green oval sheet of Hoàn Kiếm Lake framing Turtle Islet.",
        members: [sheet],
      },
    ],
  };
}

/** Gò Rùa: low grassy islet with a gentle rounded bank sloping into the lake. */
export function turtleIsletPart(d: ThapRuaDimensions): ThapRuaPart {
  const a = d.isletLength / 2;
  const b = d.isletWidth / 2;
  const baseZ = d.waterZ;
  const topZ = d.isletTopZ;
  const height = topZ - baseZ;
  // Bank course at fraction t of the rise, inset from the principal half-axes
  // and carrying its own share of the shore undulation.
  const course = (t: number, inset: number, strength: number): string =>
    ellipseProfile(baseZ + height * t, a - inset, b - inset, { strength });
  // Gentle, rounded turf bank: widest at the waterline, curving smoothly in to
  // the level grass top so the islet meets the lake without a vertical wall.
  const loft = `loft([${SHORE_COURSES.map(([t, inset, strength]) =>
    course(t, inset, strength),
  ).join(", ")}])`;
  return {
    name: "turtleIslet",
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "glazed_green",
        comment:
          "Low Gò Rùa islet with a lobed natural shoreline and a gently sloping, rounded " +
          "turf bank flaring into the lake up to the level grass top.",
        members: [loft],
      },
    ],
  };
}

/** Recessed entry stair cut into the -Y plinth margin (metres). */
export const PLINTH_STAIR_WIDTH = 1.4;
export const PLINTH_STAIR_DEPTH = 0.44;
export const PLINTH_STAIR_RISERS = 4;

/** Setback of the lower and upper plinth courses behind the projecting coping (per side). */
const PLINTH_LOWER_SETBACK = 0.03;
const PLINTH_UPPER_SETBACK = 0.05;

/** 0.80 m stepped masonry foundation plinth with a moulded coping and recessed entry stair. */
export function basePlinthPart(d: ThapRuaDimensions): ThapRuaPart {
  const base = d.isletTopZ;
  const halfW = d.plinthWidth / 2;
  // The coping carries the full plinth footprint so it seats the entire first
  // wall (tier1 + 2 x PLINTH_MARGIN) with a 0.10 m projecting lip all round;
  // the lower and upper courses step back only a few centimetres (tr-front).
  const lower = slab(
    d.plinthLength - 2 * PLINTH_LOWER_SETBACK,
    d.plinthWidth - 2 * PLINTH_LOWER_SETBACK,
    0,
    0,
    base,
    base + PLINTH_LOWER_STEP,
  );
  const upper = slab(
    d.plinthLength - 2 * PLINTH_UPPER_SETBACK,
    d.plinthWidth - 2 * PLINTH_UPPER_SETBACK,
    0,
    0,
    base + PLINTH_LOWER_STEP - WELD,
    base + 0.7,
  );
  const coping = slab(
    d.plinthLength,
    d.plinthWidth,
    0,
    0,
    base + 0.69,
    d.plinthTop,
  );

  // Recessed entry stair at the centre of the -Y front bay, aligned with the
  // central tier1 arch: four 0.20 m risers, three 0.11 m treads and a top
  // landing flush with the plinth coping right up to the arcade wall face.
  const riser = d.plinthHeight / PLINTH_STAIR_RISERS;
  const tread = PLINTH_STAIR_DEPTH / PLINTH_STAIR_RISERS;
  const stairFront = -halfW;
  const stairCore = slab(
    PLINTH_STAIR_WIDTH + 2 * WELD,
    PLINTH_STAIR_DEPTH + WELD,
    0,
    stairFront + (PLINTH_STAIR_DEPTH + WELD) / 2,
    base,
    d.plinthTop,
  );
  const cutTop = base + d.plinthHeight + 0.05;
  const cuts: string[] = [];
  for (let i = 1; i < PLINTH_STAIR_RISERS; i += 1) {
    const depth = i * tread;
    const treadZ = base + i * riser;
    const cutterDepth = depth + 0.05;
    cuts.push(
      boxAt(
        [PLINTH_STAIR_WIDTH, cutterDepth, cutTop - treadZ],
        [0, stairFront - 0.05 + cutterDepth / 2, (cutTop + treadZ) / 2],
      ),
    );
  }
  const body =
    `(((${lower}) | add(${upper}) | add(${coping}) | add(${stairCore}))` +
    ` | cut([${cuts.join(", ")}]))`;

  return {
    name: "basePlinth",
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "limestone",
        comment:
          "Stepped brick-and-stone foundation plinth with lower step, upper tier, moulded coping " +
          "and a recessed four-riser entry stair centred on the -Y front bay facing the central arch.",
        members: [body],
      },
    ],
  };
}
