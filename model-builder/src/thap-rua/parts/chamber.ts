import { WOOD_LIGHT, fmt } from "../../load-data";
import { juzheProfile } from "../../roof-surface";
import { CHAMBER_INSET, DRUM_SIDE, type ThapRuaDimensions } from "../data";
import {
  CORNER_SIGNS,
  boxAt,
  polygonLiteral,
  slab,
  type ThapRuaPart,
} from "../script";
import { gothicArchPolygon } from "./arcade";
import { WELD } from "./base";

/** Wall thickness of the third-storey sanctuary chamber (metres). */
export const CHAMBER_WALL = 0.24;
/** Floor and ceiling slab thickness of the chamber (metres). */
export const CHAMBER_FLOOR = 0.08;
export const CHAMBER_CEILING = 0.08;
/** Oculus centre datum on the -Y long wall (metres). */
export const OCULUS_CENTRE_Z = 5.84;
/** Offset arched doorway bay on the +X short end (centre y and geometry). */
export const DOORWAY_Y = 0.3;
export const DOORWAY_SPEC = { width: 0.56, centerOffset: 0.18, bottomRise: 0.1, springHeight: 0.55 };

/** Tiled lower roof over the chamber: extents and tile-rib constants (metres). */
export const CHAMBER_ROOF_HALF_X = 1.485;
export const CHAMBER_ROOF_EAVE_HALF_Y = 1.27;
export const CHAMBER_ROOF_EAVE_Z = 6.45;
export const CHAMBER_ROOF_TOP_HALF_Y = DRUM_SIDE / 2 - 0.03;
/** Deeper lean-to rise (+0.13 m) so the lower roof reads as a prominent skirt. */
export const CHAMBER_ROOF_TOP_Z = 6.94;
export const CHAMBER_ROOF_THICKNESS = 0.03;
export const CHAMBER_ROOF_SIGMA = 0.16;
/** Stucco end-gable wall: thickness, inset from the roof end and crest datums (metres). */
export const CHAMBER_ROOF_GABLE_THICKNESS = 0.18;
export const CHAMBER_ROOF_GABLE_INSET = 0.045;
export const CHAMBER_ROOF_GABLE_RAISE = 0.04;
export const CHAMBER_ROOF_GABLE_CREST_Z = 7.06;
/** Raised stucco rim moulding following each gable's curved outline (metres). */
export const CHAMBER_ROOF_GABLE_RIM_RADIUS = 0.03;
export const CHAMBER_ROOF_GABLE_RIM_SEGS = 8;
export const CHAMBER_ROOF_GABLE_RIM_SEAT = 0.018;
/** Bold raised round tile ribs (ngói ống) running down both slopes (metres). */
export const CHAMBER_ROOF_RIB_RADIUS = 0.044;
export const CHAMBER_ROOF_RIB_SEGS = 8;
export const CHAMBER_ROOF_RIB_SEAT = 0.018;
/** 0.20 m pitch gives 13 broad ribs across the 2.48 m ribbed span. */
export const CHAMBER_ROOF_RIB_SPACING = 0.2;
export const CHAMBER_ROOF_RIB_HALF_SPAN = 1.24;
export const CHAMBER_ROOF_RIB_START_V = 0.2;
/** Rib tops stop at v = 0.86 so they end under the skirt coping bar, not as sawtooth. */
export const CHAMBER_ROOF_RIB_END_V = 0.86;
/** Flush stucco coping bar (bờ nóc phụ) capping the skirt rib tops against the drum wall. */
export const CHAMBER_ROOF_COPING_PROUD = 0.075;
export const CHAMBER_ROOF_COPING_EMBED = 0.015;
export const CHAMBER_ROOF_COPING_BOTTOM_Z = 6.78;
/** Concave trough courses scooped between the round ridges (metres). */
const CHAMBER_TILE_RIDGE_RADIUS = 0.055;
const CHAMBER_TILE_RIDGE_HALF_WIDTH = 0.048;
const CHAMBER_TILE_RIDGE_HEIGHT = 0.03;
const CHAMBER_TILE_TROUGH_RADIUS = 0.06;
/** Rounded eave drip roll along each ±Y eave (metres). */
export const CHAMBER_ROOF_EAVE_ROLL_V = 0.15;
export const CHAMBER_ROOF_EAVE_ROLL_RADIUS = 0.034;
export const CHAMBER_ROOF_EAVE_ROLL_SEAT = 0.006;
/** Half-length of the tile slopes tucked into the two stucco gable walls. */
export const CHAMBER_ROOF_SLOPE_HALF_X =
  CHAMBER_ROOF_HALF_X - CHAMBER_ROOF_GABLE_INSET - CHAMBER_ROOF_GABLE_THICKNESS + 0.06;
/** Outer face of each stucco end gable along ±X. */
export const CHAMBER_GABLE_OUTER_X = CHAMBER_ROOF_HALF_X - CHAMBER_ROOF_GABLE_INSET;
/** Belvedere drum trim: corner band width and horizontal band height/proud (metres). */
const DRUM_BAND_PROUD = 0.03;
const DRUM_CORNER_BAND = 0.1;
const DRUM_HORIZONTAL_BAND = 0.07;

type RoofSign = 1 | -1;

/** Point on the jǔzhé curved slope profile, in (y, z), at v in [0, 1]. */
function roofSurfacePoint(v: number, sign: RoofSign): [number, number] {
  const { rho, zeta } = juzheProfile(v, CHAMBER_ROOF_SIGMA);
  const y = CHAMBER_ROOF_EAVE_HALF_Y + (CHAMBER_ROOF_TOP_HALF_Y - CHAMBER_ROOF_EAVE_HALF_Y) * rho;
  const z = CHAMBER_ROOF_EAVE_Z + (CHAMBER_ROOF_TOP_Z - CHAMBER_ROOF_EAVE_Z) * zeta;
  return [sign * y, z];
}

/** Outward (upward) unit normal of one slope in the (y, z) plane. */
function roofNormal(v: number, sign: RoofSign): [number, number] {
  const eps = 1e-4;
  const [y0, z0] = roofSurfacePoint(Math.max(0, v - eps), sign);
  const [y1, z1] = roofSurfacePoint(Math.min(1, v + eps), sign);
  const dy = y1 - y0;
  const dz = z1 - z0;
  const length = Math.hypot(dy, dz) || 1;
  return [(sign * dz) / length, (-sign * dy) / length];
}

/** Extrude a (y, z) polygon through the roof along X. */
function extrudeAlongX(points: readonly [number, number][], x0: number, x1: number): string {
  return (
    `extrude2d(${polygonLiteral(points)}, ${fmt(x0)}, ${fmt(x1)})` +
    ` | rot(90, 0, 0) | rot(0, 0, 90)`
  );
}

type Vec3Tuple = [number, number, number];

/** Rib count and half-index shared by the corrugation courses and round ridges. */
const ROOF_RIB_COUNT =
  Math.floor((2 * CHAMBER_ROOF_RIB_HALF_SPAN) / CHAMBER_ROOF_RIB_SPACING) + 1;
const ROOF_RIB_HALF = (ROOF_RIB_COUNT - 1) / 2;

function gridLiteral(rows: Vec3Tuple[][]): string {
  return `[${rows
    .map((row) => `[${row.map(([x, y, z]) => `(${fmt(x)}, ${fmt(y)}, ${fmt(z)})`).join(", ")}]`)
    .join(", ")}]`;
}

/** Corrugated tile cross-section: convex round ridge crests and concave trough scoops. */
function tileCorrugationHeight(x: number): number {
  const period = CHAMBER_ROOF_RIB_SPACING;
  const ridgeHalf = CHAMBER_TILE_RIDGE_HALF_WIDTH;
  const ridgeR = CHAMBER_TILE_RIDGE_RADIUS;
  const ridgeH = CHAMBER_TILE_RIDGE_HEIGHT;
  const troughHalf = period / 2 - ridgeHalf;
  const troughR = CHAMBER_TILE_TROUGH_RADIUS;
  const ridgeEdgeH =
    Math.sqrt(ridgeR * ridgeR - ridgeHalf * ridgeHalf) - (ridgeR - ridgeH);
  const troughDrop = troughR - Math.sqrt(troughR * troughR - troughHalf * troughHalf);
  const troughMinH = ridgeEdgeH - troughDrop;
  const nearestIndex = Math.min(
    ROOF_RIB_HALF,
    Math.max(-ROOF_RIB_HALF, Math.round(x / period)),
  );
  const d = Math.abs(x - nearestIndex * period);
  if (d <= ridgeHalf) {
    return Math.sqrt(Math.max(0, ridgeR * ridgeR - d * d)) - (ridgeR - ridgeH);
  }
  const delta = Math.min(d, period / 2) - period / 2;
  return troughMinH + troughR - Math.sqrt(Math.max(0, troughR * troughR - delta * delta));
}

/** Sorted cross-section stations capturing every ridge crest, edge and trough scoop. */
function roofSheetXSamples(): number[] {
  const period = CHAMBER_ROOF_RIB_SPACING;
  const ridgeHalf = CHAMBER_TILE_RIDGE_HALF_WIDTH;
  const troughHalf = period / 2 - ridgeHalf;
  const xMax = ROOF_RIB_HALF * period + period / 2;
  const values = new Set<number>();
  const add = (value: number): void => {
    if (value >= -xMax - 1e-9 && value <= xMax + 1e-9) {
      values.add(Math.round(value * 1e6) / 1e6);
    }
  };
  for (let k = -ROOF_RIB_HALF; k <= ROOF_RIB_HALF; k += 1) {
    const centre = k * period;
    add(centre);
    add(centre - ridgeHalf / 2);
    add(centre + ridgeHalf / 2);
    add(centre - ridgeHalf);
    add(centre + ridgeHalf);
  }
  for (let k = -ROOF_RIB_HALF; k < ROOF_RIB_HALF; k += 1) {
    const centre = (k + 0.5) * period;
    add(centre);
    add(centre - troughHalf / 2);
    add(centre + troughHalf / 2);
  }
  add(-xMax);
  add(xMax);
  add(-xMax + troughHalf / 2);
  add(xMax - troughHalf / 2);
  return [...values].sort((a, b) => a - b);
}

/**
 * One curved tile slope dropping from the drum face to a ±Y eave, modelled as a
 * corrugated sheet: bold round ridge courses separated by real concave troughs.
 */
function roofSlopeSheet(sign: RoofSign): string {
  const xs = roofSheetXSamples();
  const rows = 8;
  // Keep the outer ridge crest just inside the nominal eave envelope.
  const baseOffset = CHAMBER_ROOF_THICKNESS / 2 + CHAMBER_TILE_RIDGE_HEIGHT + 0.0015;
  const grid: Vec3Tuple[][] = [];
  for (let j = 0; j <= rows; j += 1) {
    const v = j / rows;
    const [y, z] = roofSurfacePoint(v, sign);
    const [ny, nz] = roofNormal(v, sign);
    const row: Vec3Tuple[] = xs.map((x) => {
      const offset = tileCorrugationHeight(x) - baseOffset;
      return [x, y + ny * offset, z + nz * offset];
    });
    grid.push(row);
  }
  return `sheet(${gridLiteral(grid)}, t=${fmt(CHAMBER_ROOF_THICKNESS)})`;
}

/** Bold round tile ridges (ngói ống) running down each slope with rounded eave ends. */
function roofTileRibs(sign: RoofSign): string[] {
  const ribSamples = 8;
  const ribs: string[] = [];
  for (let i = 0; i < ROOF_RIB_COUNT; i += 1) {
    const x = (i - ROOF_RIB_HALF) * CHAMBER_ROOF_RIB_SPACING;
    const path: string[] = [];
    let startPoint = "";
    for (let j = 0; j < ribSamples; j += 1) {
      const v =
        CHAMBER_ROOF_RIB_START_V +
        ((CHAMBER_ROOF_RIB_END_V - CHAMBER_ROOF_RIB_START_V) * j) / (ribSamples - 1);
      const [y, z] = roofSurfacePoint(v, sign);
      const [ny, nz] = roofNormal(v, sign);
      const py = y + ny * CHAMBER_ROOF_RIB_SEAT;
      const pz = z + nz * CHAMBER_ROOF_RIB_SEAT;
      const point = `(${fmt(x)}, ${fmt(py)}, ${fmt(pz)})`;
      if (j === 0) startPoint = point;
      path.push(point);
    }
    ribs.push(
      `tube([${path.join(", ")}], r=${fmt(CHAMBER_ROOF_RIB_RADIUS)}, segs=${CHAMBER_ROOF_RIB_SEGS})`,
      `sphere(${fmt(CHAMBER_ROOF_RIB_RADIUS)}, segs=8, rings=5) | move${startPoint}`,
    );
  }
  return ribs;
}

/** Rounded eave drip roll (ngói ống) running the full width of one slope. */
function roofEaveRoll(sign: RoofSign): string {
  const [y, z] = roofSurfacePoint(CHAMBER_ROOF_EAVE_ROLL_V, sign);
  const [ny, nz] = roofNormal(CHAMBER_ROOF_EAVE_ROLL_V, sign);
  const cy = y + ny * CHAMBER_ROOF_EAVE_ROLL_SEAT;
  const cz = z + nz * CHAMBER_ROOF_EAVE_ROLL_SEAT;
  const xr = CHAMBER_ROOF_SLOPE_HALF_X - 0.03;
  return (
    `tube([(${fmt(-xr)}, ${fmt(cy)}, ${fmt(cz)}), (${fmt(xr)}, ${fmt(cy)}, ${fmt(cz)})], ` +
    `r=${fmt(CHAMBER_ROOF_EAVE_ROLL_RADIUS)}, segs=10)`
  );
}

/**
 * Flush horizontal stucco coping bars (bờ nóc phụ) along both ±Y skirt slopes,
 * seated tightly against the belvedere drum wall and embedded into the tile
 * sheet at their outer foot so the trimmed rib tops terminate cleanly under them.
 */
function roofSkirtCopings(): string[] {
  const depth = CHAMBER_ROOF_COPING_PROUD + CHAMBER_ROOF_COPING_EMBED;
  const yCentre = DRUM_SIDE / 2 - CHAMBER_ROOF_COPING_EMBED + depth / 2;
  return [1, -1].map((sign) =>
    slab(
      2 * CHAMBER_ROOF_SLOPE_HALF_X,
      depth,
      0,
      sign * yCentre,
      CHAMBER_ROOF_COPING_BOTTOM_Z,
      CHAMBER_ROOF_TOP_Z,
    ),
  );
}

/** Solid ridge collar keying both tile slopes to the chamber top and drum base. */
function roofRidgePlate(bottomZ: number): string {
  return slab(
    2 * CHAMBER_ROOF_SLOPE_HALF_X,
    2 * (CHAMBER_ROOF_TOP_HALF_Y + 0.02),
    0,
    0,
    bottomZ - 0.01,
    CHAMBER_ROOF_TOP_Z + 0.004,
  );
}

/** Clear half-width of the gap between the paired short-side gable wings (metres). */
const GABLE_WING_GAP_HALF_Y = 0.1;
const GABLE_WING_SAMPLES = 20;
const GABLE_WING_RIM_START_T = 0.03;
const GABLE_WING_RIM_END_T = 0.97;
const GABLE_WING_RIM_SAMPLES = 16;
/** Small round recess in the -Y wing of each short-side gable (metres). */
const GABLE_RECESS_RADIUS = 0.075;
const GABLE_RECESS_DEPTH = 0.07;
const GABLE_RECESS_OVERHANG = 0.02;
const GABLE_RECESS_Y = -0.59;
const GABLE_RECESS_Z = 6.72;
const GABLE_RECESS_RIM_OUTER = 0.105;
const GABLE_RECESS_RIM_INNER = 0.08;
const GABLE_RECESS_RIM_HEIGHT = 0.04;
const GABLE_RECESS_RIM_PROUD = 0.006;
const GABLE_RECESS_SEGS = 24;

/** Roof envelope height at plan |y|: slope surface outside the ridge, top datum inside. */
function gableEnvelopeZ(y: number): number {
  const absY = Math.abs(y);
  if (absY <= CHAMBER_ROOF_TOP_HALF_Y) return CHAMBER_ROOF_TOP_Z + 0.004;
  if (absY >= CHAMBER_ROOF_EAVE_HALF_Y) return CHAMBER_ROOF_EAVE_Z;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    const [surfaceY] = roofSurfacePoint(mid, 1);
    if (surfaceY > absY) lo = mid;
    else hi = mid;
  }
  const [, z] = roofSurfacePoint((lo + hi) / 2, 1);
  return z;
}

/**
 * Smooth rounded arch of one short-side gable wing. The arch rises above the
 * roof envelope and tapers to zero at the inner gap and outer eave, so the
 * gable dies cleanly into the adjacent roof instead of reading as a sharp cutout.
 */
function gableWingPoint(t: number, sign: RoofSign): [number, number] {
  const innerY = sign * GABLE_WING_GAP_HALF_Y;
  const outerY = sign * CHAMBER_ROOF_EAVE_HALF_Y;
  const y = innerY + (outerY - innerY) * t;
  const arch = t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t) ** 2;
  const crestRise = CHAMBER_ROOF_GABLE_CREST_Z - (CHAMBER_ROOF_TOP_Z + 0.004);
  return [y, gableEnvelopeZ(y) + crestRise * arch];
}

/** Ensure a (y, z) outline is counter-clockwise so extrude2d keeps it solid. */
function ensureCcw(points: [number, number][]): [number, number][] {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i] as [number, number];
    const b = points[(i + 1) % points.length] as [number, number];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area < 0 ? [...points].reverse() : points;
}

/** Smooth arched gable wing profile closing one half of a short end of the roof. */
function roofGableWingProfile(sign: RoofSign): [number, number][] {
  const innerY = sign * GABLE_WING_GAP_HALF_Y;
  const eaveZ = CHAMBER_ROOF_EAVE_Z;
  const top: [number, number][] = [];
  for (let i = 0; i <= GABLE_WING_SAMPLES; i += 1) {
    top.push(gableWingPoint(i / GABLE_WING_SAMPLES, sign));
  }
  return ensureCcw([[innerY, eaveZ], ...top]);
}

/** Cylindrical cutter for the small round recess in each -Y gable wing. */
function gableRecessCutter(): string {
  const height = GABLE_RECESS_DEPTH + GABLE_RECESS_OVERHANG;
  return (
    `cyl(${fmt(GABLE_RECESS_RADIUS)}, ${fmt(height)}, segs=${GABLE_RECESS_SEGS})` +
    ` | rot(0, 90, 0)`
  );
}

/** Placement of the round-recess cutter on one ±X short end. */
function gableRecessCentre(sign: RoofSign): string {
  const centreX = CHAMBER_GABLE_OUTER_X - GABLE_RECESS_DEPTH + (GABLE_RECESS_DEPTH + GABLE_RECESS_OVERHANG) / 2;
  return `(${fmt(sign * centreX)}, ${fmt(GABLE_RECESS_Y)}, ${fmt(GABLE_RECESS_Z)})`;
}

/** Pair of separate undulating gable wings closing each short end of the lower roof. */
function roofGables(): string[] {
  const inner = CHAMBER_ROOF_HALF_X - CHAMBER_ROOF_GABLE_INSET - CHAMBER_ROOF_GABLE_THICKNESS;
  const outer = CHAMBER_GABLE_OUTER_X;
  const cutter = gableRecessCutter();
  const members: string[] = [];
  for (const signX of [1, -1] as const) {
    const x0 = signX === 1 ? inner : -outer;
    const x1 = signX === 1 ? outer : -inner;
    for (const signY of [1, -1] as const) {
      const wing = extrudeAlongX(roofGableWingProfile(signY), x0, x1);
      if (signY === -1) {
        members.push(
          `(${wing}) | cut(${cutter}, at=[${gableRecessCentre(signX)}])`,
        );
      } else {
        members.push(wing);
      }
    }
  }
  return members;
}

/** Raised stucco rim moulding tracing the curved outline of each gable wing. */
function roofGableRims(): string[] {
  const outerFace = CHAMBER_GABLE_OUTER_X;
  const rimX =
    outerFace + CHAMBER_ROOF_GABLE_RIM_RADIUS - CHAMBER_ROOF_GABLE_RIM_SEAT;
  const rims: string[] = [];
  for (const signX of [1, -1] as const) {
    for (const signY of [1, -1] as const) {
      const path: string[] = [];
      for (let i = 0; i <= GABLE_WING_RIM_SAMPLES; i += 1) {
        const t =
          GABLE_WING_RIM_START_T +
          ((GABLE_WING_RIM_END_T - GABLE_WING_RIM_START_T) * i) / GABLE_WING_RIM_SAMPLES;
        const [y, z] = gableWingPoint(t, signY);
        path.push(`(${fmt(signX * rimX)}, ${fmt(y)}, ${fmt(z)})`);
      }
      rims.push(
        `tube([${path.join(", ")}], r=${fmt(CHAMBER_ROOF_GABLE_RIM_RADIUS)}, segs=${CHAMBER_ROOF_GABLE_RIM_SEGS})`,
      );
    }
  }
  return rims;
}

/** Raised annular stucco frame around the small round recess on each -Y wing. */
function roofGableRecessRims(): string[] {
  const x = CHAMBER_GABLE_OUTER_X + GABLE_RECESS_RIM_PROUD;
  return [1, -1].map(
    (sign) =>
      `pipe(${fmt(GABLE_RECESS_RIM_OUTER)}, ${fmt(GABLE_RECESS_RIM_INNER)}, ${fmt(GABLE_RECESS_RIM_HEIGHT)}, segs=${GABLE_RECESS_SEGS})` +
      ` | rot(0, 90, 0)` +
      ` | move(${fmt(sign * x)}, ${fmt(GABLE_RECESS_Y)}, ${fmt(GABLE_RECESS_Z)})`,
  );
}

/** Small upturned stucco horns curling up at the outer corner of each gable wing. */
function roofGableHorns(): string[] {
  const x = CHAMBER_GABLE_OUTER_X;
  const r = 0.022;
  const yOuter = CHAMBER_ROOF_EAVE_HALF_Y - r - 0.006;
  const horns: string[] = [];
  for (const signX of [1, -1] as const) {
    for (const signY of [1, -1] as const) {
      const p0 = `(${fmt(signX * x)}, ${fmt(signY * (yOuter - 0.03))}, ${fmt(CHAMBER_ROOF_EAVE_Z + 0.02)})`;
      const p1 = `(${fmt(signX * x)}, ${fmt(signY * (yOuter - 0.005))}, ${fmt(CHAMBER_ROOF_EAVE_Z + 0.065)})`;
      const p2 = `(${fmt(signX * x)}, ${fmt(signY * (yOuter - 0.02))}, ${fmt(CHAMBER_ROOF_EAVE_Z + 0.13)})`;
      horns.push(`tube([${p0}, ${p1}, ${p2}], r=${fmt(r)}, segs=8)`);
    }
  }
  return horns;
}

/** Annular stepped stone trim framing the -Y oculus opening. */
function oculusTrim(oculusZ: number, wallOuterY: number): string[] {
  const rings = [
    { outer: 0.47, inner: 0.365, protrude: 0.035 },
    { outer: 0.43, inner: 0.36, protrude: 0.06 },
    { outer: 0.39, inner: 0.355, protrude: 0.085 },
  ];
  const embed = 0.02;
  return rings.map(({ outer, inner, protrude }) => {
    const height = embed + protrude;
    const centreY = wallOuterY + embed - height / 2;
    return (
      `pipe(${fmt(outer)}, ${fmt(inner)}, ${fmt(height)}, segs=40)` +
      ` | rot(90, 0, 0) | move(0, ${fmt(centreY)}, ${fmt(oculusZ)})`
    );
  });
}

/** Framed circular relief medallion on one short (±X) face of the belvedere drum. */
function drumMedallion(drumHalf: number, medallionZ: number, sign: RoofSign): string[] {
  const faceX = sign * drumHalf;
  const frameHeight = 0.095;
  const frameCentre = sign * (drumHalf - 0.04 + frameHeight / 2);
  const frame =
    `pipe(0.245, 0.19, ${fmt(frameHeight)}, segs=36) | rot(0, 90, 0)` +
    ` | move(${fmt(frameCentre)}, 0, ${fmt(medallionZ)})`;
  const disc =
    `cyl(0.14, 0.05, segs=32) | rot(0, 90, 0)` +
    ` | move(${fmt(sign * (drumHalf - 0.02))}, 0, ${fmt(medallionZ)})`;
  const boss =
    `cyl(0.065, 0.04, segs=24) | rot(0, 90, 0)` +
    ` | move(${fmt(sign * (drumHalf + 0.015))}, 0, ${fmt(medallionZ)})`;
  const petals = Array.from({ length: 8 }, (_, index) => {
    const angle = (2 * Math.PI * index) / 8;
    const r0 = 0.045;
    const r1 = 0.12;
    const p0 = `(${fmt(faceX)}, ${fmt(r0 * Math.cos(angle))}, ${fmt(medallionZ + r0 * Math.sin(angle))})`;
    const p1 = `(${fmt(faceX)}, ${fmt(r1 * Math.cos(angle))}, ${fmt(medallionZ + r1 * Math.sin(angle))})`;
    return `tube([${p0}, ${p1}], r=0.012, segs=6)`;
  });
  return [frame, disc, boss, ...petals];
}

/** Third-storey sanctuary chamber, -Y oculus, +X offset doorway and belvedere drum. */
export function tier3ChamberPart(d: ThapRuaDimensions): ThapRuaPart {
  const halfL = d.tier3.length / 2;
  const halfW = d.tier3.width / 2;
  const wallHalfX = halfL - CHAMBER_INSET;
  const wallHalfY = halfW - CHAMBER_INSET;
  const innerHalfX = wallHalfX - CHAMBER_WALL;
  const innerHalfY = wallHalfY - CHAMBER_WALL;
  const baseZ = d.tier3.baseZ;
  const chamberTopZ = d.tier3.chamberTopZ;
  const cavityBottom = baseZ + CHAMBER_FLOOR;
  const cavityTop = chamberTopZ - CHAMBER_CEILING;

  const oculusR = d.tier3.oculusDiameter / 2;
  const oculusZ = OCULUS_CENTRE_Z;
  if (oculusZ - oculusR <= cavityBottom || oculusZ + oculusR >= cavityTop) {
    throw new Error("tier3Chamber: oculus does not fit inside the chamber wall");
  }

  const door = gothicArchPolygon(DOORWAY_SPEC, baseZ + DOORWAY_SPEC.bottomRise);
  if (door.apexZ >= cavityTop) {
    throw new Error("tier3Chamber: doorway arch rises into the ceiling slab");
  }
  if (baseZ + DOORWAY_SPEC.bottomRise <= cavityBottom) {
    throw new Error("tier3Chamber: doorway sill drops into the floor slab");
  }
  const doorDepth = CHAMBER_WALL / 2 + 0.22;
  const doorCutter =
    `extrude2d(${polygonLiteral(door.points)}, ${fmt(-doorDepth)}, ${fmt(doorDepth)})` +
    ` | rot(90, 0, 0) | rot(0, 0, 90)` +
    ` | move(${fmt(wallHalfX - CHAMBER_WALL / 2)}, ${fmt(DOORWAY_Y)}, 0)`;
  const oculusCutter =
    `cyl(${fmt(oculusR)}, 0.7, segs=40) | rot(90, 0, 0)` +
    ` | move(0, ${fmt(-(wallHalfY - CHAMBER_WALL / 2))}, ${fmt(oculusZ)})`;

  const shell = [
    `(${slab(2 * wallHalfX, 2 * wallHalfY, 0, 0, baseZ, chamberTopZ)})`,
    ` | cut(${slab(2 * innerHalfX, 2 * innerHalfY, 0, 0, cavityBottom, cavityTop)})`,
    ` | cut(${oculusCutter})`,
    ` | cut(${doorCutter})`,
    ` | cut(${gableRecessCutter()}, at=[${gableRecessCentre(1)}, ${gableRecessCentre(-1)}])`,
  ].join("");

  // Portal jambs framing the offset doorway on the +X short end (flush with the envelope).
  const jambWidth = 0.15;
  const jambDepth = CHAMBER_INSET + 0.06;
  const jambOffset = DOORWAY_SPEC.width / 2 - 0.015 + jambWidth / 2;
  const jambTop = baseZ + DOORWAY_SPEC.bottomRise + DOORWAY_SPEC.springHeight + 0.12;
  const jambHeight = jambTop - baseZ;
  const jambs = [-1, 1].map((sign) =>
    boxAt(
      [jambDepth, jambWidth, jambHeight],
      [halfL - jambDepth / 2, DOORWAY_Y + sign * jambOffset, baseZ + jambHeight / 2],
    ),
  );

  // Corner pilasters bring the sanctuary shell out to its nominal 2.97 x 1.90 m plan.
  const pilaster = 0.16;
  const pilasters = CORNER_SIGNS.map(([sx, sy]) =>
    slab(
      pilaster,
      pilaster,
      sx * (halfL - pilaster / 2),
      sy * (halfW - pilaster / 2),
      baseZ,
      chamberTopZ,
    ),
  );

  // Square 2.00 x 2.00 m belvedere drum (vọng lâu) with circular medallions on
  // the short ends; the -Y long face stays plain for the "龜山塔" plaque.
  const drumHalf = DRUM_SIDE / 2;
  const drumBottom = d.tier3.drumBaseZ - WELD;
  const drumTop = d.tier3.topZ;
  const medallionZ = (drumBottom + drumTop) / 2;
  const medallionR = 0.2;
  const medallionDepth = 0.06;
  const medallionX = `cyl(${fmt(medallionR)}, ${fmt(medallionDepth)}, segs=28) | rot(0, 90, 0)`;
  const drum = [
    `(${slab(DRUM_SIDE, DRUM_SIDE, 0, 0, drumBottom, drumTop)})`,
    ` | cut(${medallionX}, at=[(${fmt(drumHalf)}, 0, ${fmt(medallionZ)}), (${fmt(-drumHalf)}, 0, ${fmt(medallionZ)})])`,
  ].join("");
  const drumBandHalf = drumHalf + DRUM_BAND_PROUD;
  const cornerBandCentre = drumHalf + DRUM_BAND_PROUD - DRUM_CORNER_BAND / 2;
  const drumBands = [
    slab(
      2 * drumBandHalf,
      2 * drumBandHalf,
      0,
      0,
      drumBottom,
      drumBottom + DRUM_HORIZONTAL_BAND,
    ),
    slab(
      2 * drumBandHalf,
      2 * drumBandHalf,
      0,
      0,
      drumTop - DRUM_HORIZONTAL_BAND,
      drumTop,
    ),
    ...CORNER_SIGNS.map(([sx, sy]) =>
      slab(
        DRUM_CORNER_BAND,
        DRUM_CORNER_BAND,
        sx * cornerBandCentre,
        sy * cornerBandCentre,
        drumBottom,
        drumTop,
      ),
    ),
  ];

  const roofTiles = [
    roofSlopeSheet(1),
    roofSlopeSheet(-1),
    ...roofTileRibs(1),
    ...roofTileRibs(-1),
    roofEaveRoll(1),
    roofEaveRoll(-1),
  ];
  const stuccoTrim = [
    ...roofGables(),
    ...roofGableRims(),
    ...roofGableHorns(),
    ...roofGableRecessRims(),
    ...drumBands,
    ...roofSkirtCopings(),
    roofRidgePlate(chamberTopZ),
    ...oculusTrim(oculusZ, -wallHalfY),
    ...drumMedallion(drumHalf, medallionZ, 1),
    ...drumMedallion(drumHalf, medallionZ, -1),
  ];

  return {
    name: "tier3Chamber",
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "lime_plaster",
        comment:
          "Third-storey sanctuary with -Y oculus in a stepped annular stone trim, +X offset pointed " +
          "doorway, corner pilasters, the 2.00 m square belvedere drum with corner and top/bottom " +
          "trim bands framing circular relief medallions on both short ±X faces, paired small " +
          "smooth arched stucco gables on each short end of the lower roof (the +Y gable over the " +
          "tall arched entrance and the -Y gable with a framed small round recess, both dying " +
          "smoothly into the adjacent roof), flush horizontal stucco coping bars (bờ nóc phụ) " +
          "seated against the drum wall capping both skirt slopes, and a solid ridge collar " +
          "seating the roof on the chamber top.",
        members: [shell, ...jambs, ...pilasters, drum, ...stuccoTrim],
      },
      {
        material: "terracotta_tile",
        comment:
          "Tiled lower roof over the chamber: two deeper jǔzhé slopes dropping from the drum to the " +
          "±Y eaves, modelled as corrugated sheets with 13 broad round ridge courses separated by " +
          "concave trough courses, bolder round ridge ribs with rounded eave ends and rounded eave " +
          "drip rolls.",
        members: roofTiles,
      },
    ],
  };
}
