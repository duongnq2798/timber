import { WOOD_DARK, fmt } from "../../load-data";
import type { Vec3 } from "../../monument";
import {
  SLOPE_IDS,
  eaveArcSamples,
  hipExitTangent,
  hipPoint,
  juzheProfile,
  slopeGrid,
  slopeNormal,
  type RoofSurfaceParams,
  type SlopeId,
  type WingParams,
} from "../../roof-surface";
import {
  FINIAL_PEDESTAL_RISE,
  FINIAL_PEDESTAL_SIZE,
  RIDGE_CAP_HALF_X,
  RIDGE_CAP_HALF_Y,
  RIDGE_CAP_HEIGHT,
  type ThapRuaDimensions,
} from "../data";
import { CORNER_SIGNS, pt, slab, type ThapRuaPart } from "../script";
import { WELD } from "./base";

/** Roof surface kernel constants for the single Tháp Rùa roof tier. */
export const ROOF_SIGMA = 0.2;
export const ROOF_FLARE = 0.14;
export const ROOF_TOP_HALF_X = 0.26;
export const ROOF_TOP_HALF_Y = 0.1;
/** Wing corner curve matching the sourced 0.22 m corner lift. */
export function roofWing(cornerLift: number): WingParams {
  return {
    hLift: cornerLift,
    deltaFlare: ROOF_FLARE,
    betaZ: 0.7,
    qZ: 2.4,
    betaR: 0.55,
    qR: 3,
  };
}
/** Tile sheet thickness and grid density. */
export const ROOF_TILE_THICKNESS = 0.055;
export const ROOF_GRID_U = 10;
export const ROOF_GRID_V = 7;
export const ROOF_SLOPE_TRIM = 0.012;
/** Eave drip tile row (ngói ống): spacing, protrusion, embed, radius, facets. */
export const EAVE_TILE_STEP = 0.21;
export const EAVE_TILE_PROTRUSION = 0.05;
export const EAVE_TILE_EMBED = 0.02;
export const EAVE_TILE_RADIUS = 0.036;
export const EAVE_TILE_SEGS = 6;
export const EAVE_TILE_CORNER_MARGIN = 0.15;
/** Plaster hip ridge band (bờ chảy): half-width, drop, raise, thickness, points, nose. */
export const HIP_RADIUS = 0.07;
export const HIP_BAND_DROP = 0.03;
export const HIP_BAND_RAISE = 0.06;
export const HIP_BAND_THICKNESS = 0.045;
export const HIP_RIDGE_POINTS = 7;
/** Trimmed hip-band nose so the dark ridge tip tucks under the corner pedestal. */
export const HIP_NOSE = 0.01;
/** Outward seating of each corner pedestal past the roof corner (metres). */
export const FINIAL_PEDESTAL_OUTSET = 0.075;

/** Parametric roof surface of the Tháp Rùa summit roof. */
export function thapRuaRoofSurface(d: ThapRuaDimensions): RoofSurfaceParams {
  return {
    eaveHalfX: d.roof.eaveLength / 2,
    eaveHalfY: d.roof.eaveWidth / 2,
    topHalfX: ROOF_TOP_HALF_X,
    topHalfY: ROOF_TOP_HALF_Y,
    eaveZ: d.roof.eaveZ,
    topZ: d.roof.surfaceTopZ,
    sigma: ROOF_SIGMA,
    wing: roofWing(d.roof.cornerLift),
  };
}

function gridLiteral(rows: Vec3[][]): string {
  return `[${rows.map((row) => `[${row.map(pt).join(", ")}]`).join(", ")}]`;
}

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scaleVec(v: Vec3, s: number): Vec3 {
  return [v[0] * s, v[1] * s, v[2] * s];
}

function hipMaxVFor(surface: RoofSurfaceParams, limitZ: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 50; i += 1) {
    const mid = (lo + hi) / 2;
    const peak = hipPoint(surface, 1, 1, mid)[2] + HIP_BAND_RAISE + HIP_BAND_THICKNESS / 2;
    if (peak <= limitZ) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Plan corner of the roof hip exit at the eave (for pedestals and finials). */
export function roofCornerPlan(surface: RoofSurfaceParams): { x: number; y: number; z: number } {
  const corner = hipPoint(surface, 1, 1, 0);
  return { x: corner[0], y: corner[1], z: corner[2] };
}

/** Flat-topped corner pedestal centre and top z (shared by roof and finials). */
export function finialPedestal(surface: RoofSurfaceParams): {
  x: number;
  y: number;
  topZ: number;
} {
  const corner = roofCornerPlan(surface);
  return {
    x: corner.x - FINIAL_PEDESTAL_SIZE / 2 + FINIAL_PEDESTAL_OUTSET,
    y: corner.y - FINIAL_PEDESTAL_SIZE / 2 + FINIAL_PEDESTAL_OUTSET,
    topZ: corner.z + FINIAL_PEDESTAL_RISE,
  };
}

function slopeSheets(surface: RoofSurfaceParams): string[] {
  const offset = ROOF_TILE_THICKNESS / 2;
  return SLOPE_IDS.map((slope) => {
    const grid = slopeGrid(surface, slope, ROOF_GRID_U, ROOF_GRID_V, offset, ROOF_SLOPE_TRIM);
    return `sheet(${gridLiteral(grid)}, t=${fmt(ROOF_TILE_THICKNESS)})`;
  });
}

function eaveDripTiles(surface: RoofSurfaceParams): string[] {
  const centreOffset = ROOF_TILE_THICKNESS * 1.2;
  return SLOPE_IDS.flatMap((slope) =>
    eaveArcSamples(surface, slope, EAVE_TILE_STEP, EAVE_TILE_CORNER_MARGIN).map((sample) => {
      const centre = add(sample.point, scaleVec(sample.normal, centreOffset));
      const start = add(centre, scaleVec(sample.downslope, -EAVE_TILE_EMBED));
      const end = add(centre, scaleVec(sample.downslope, EAVE_TILE_PROTRUSION));
      return `tube([${pt(start)}, ${pt(end)}], r=${fmt(EAVE_TILE_RADIUS)}, segs=${EAVE_TILE_SEGS})`;
    }),
  );
}

/** Peaked three-column plaster hip ridge bands (bờ chảy) running corner to ridge. */
function hipBands(surface: RoofSurfaceParams, hipMaxV: number): string[] {
  return CORNER_SIGNS.map(([sx, sy]) => {
    const tangent = hipExitTangent(surface, sx, sy);
    const nose = add(hipPoint(surface, sx, sy, 0), scaleVec(tangent, HIP_NOSE));
    const rows: Vec3[][] = [];
    const sampleVs: number[] = [0];
    for (let i = 1; i < HIP_RIDGE_POINTS; i += 1) {
      sampleVs.push((hipMaxV * i) / (HIP_RIDGE_POINTS - 1));
    }
    for (const v of sampleVs) {
      const centre = hipPoint(surface, sx, sy, v);
      const eps = 1e-4;
      const ahead = hipPoint(surface, sx, sy, Math.min(1, v + eps));
      const behind = hipPoint(surface, sx, sy, Math.max(0, v - eps));
      const tx = ahead[0] - behind[0];
      const ty = ahead[1] - behind[1];
      const length = Math.hypot(tx, ty) || 1;
      const px = -ty / length;
      const py = tx / length;
      rows.push([
        [centre[0] + px * HIP_RADIUS, centre[1] + py * HIP_RADIUS, centre[2] - HIP_BAND_DROP],
        [centre[0], centre[1], centre[2] + HIP_BAND_RAISE],
        [centre[0] - px * HIP_RADIUS, centre[1] - py * HIP_RADIUS, centre[2] - HIP_BAND_DROP],
      ]);
    }
    const noseRow = rows[0] ?? [];
    const first = noseRow[0] ?? nose;
    const peak0 = noseRow[1] ?? nose;
    const last = noseRow[2] ?? nose;
    const shift: Vec3 = [nose[0] - (peak0[0] ?? 0), nose[1] - (peak0[1] ?? 0), 0];
    rows.unshift([
      [first[0] + shift[0], first[1] + shift[1], first[2]],
      [peak0[0] + shift[0], peak0[1] + shift[1], peak0[2]],
      [last[0] + shift[0], last[1] + shift[1], last[2]],
    ]);
    return `sheet(${gridLiteral(rows)}, t=${fmt(HIP_BAND_THICKNESS)})`;
  });
}

/** Double-curved four-hipped Vietnamese roof on the belvedere drum. */
export function curvedRoofPart(d: ThapRuaDimensions): ThapRuaPart {
  const surface = thapRuaRoofSurface(d);
  const hipMaxV = hipMaxVFor(surface, d.roof.ridgeCapTopZ - 0.005);
  const pedestal = finialPedestal(surface);
  const pedestalBottom = pedestal.topZ - 0.26;
  const pedestals = CORNER_SIGNS.map(([sx, sy]) =>
    slab(
      FINIAL_PEDESTAL_SIZE,
      FINIAL_PEDESTAL_SIZE,
      sx * pedestal.x,
      sy * pedestal.y,
      pedestalBottom,
      pedestal.topZ,
    ),
  );
  const ridgeBottom = d.roof.surfaceTopZ - 0.03;
  const ridgeCap = slab(
    2 * RIDGE_CAP_HALF_X,
    2 * RIDGE_CAP_HALF_Y,
    0,
    0,
    ridgeBottom,
    d.roof.ridgeCapTopZ,
  );
  return {
    name: "curvedRoof",
    tone: WOOD_DARK,
    pieces: [
      {
        material: "terracotta_tile",
        comment:
          "Four double-curved slopes (jǔzhé sag, qǐqiào corner lift) with curved eave drip tiles and ridge cap.",
        members: [...slopeSheets(surface), ...eaveDripTiles(surface), ridgeCap],
      },
      {
        material: "lime_plaster",
        comment:
          "Peaked plaster hip ridge bands (bờ chảy) and the four flat-topped corner pedestals seating the finials.",
        members: [...hipBands(surface, hipMaxV), ...pedestals],
      },
      {
        material: "lime_plaster",
        comment: "Inner core seated flush on the belvedere drum top and keyed into the ridge cap.",
        members: [slab(0.32, 0.16, 0, 0, d.roof.eaveZ, d.roof.surfaceTopZ)],
      },
    ],
  };
}

/** A dragon-cloud scroll đầu đao swept out and up from one corner pedestal. */
function cornerFinial(
  surface: RoofSurfaceParams,
  sx: number,
  sy: number,
  pedestal: { x: number; y: number; topZ: number },
): string[] {
  const cx = sx * pedestal.x;
  const cy = sy * pedestal.y;
  const top = pedestal.topZ;
  const ox = sx / Math.SQRT2;
  const oy = sy / Math.SQRT2;
  const plate = slab(0.26, 0.26, cx, cy, top, top + 0.08);
  const path: Vec3[] = [
    [cx, cy, top + 0.06],
    [cx + ox * 0.06, cy + oy * 0.06, top + 0.18],
    [cx + ox * 0.15, cy + oy * 0.15, top + 0.28],
    [cx + ox * 0.25, cy + oy * 0.25, top + 0.38],
    [cx + ox * 0.31, cy + oy * 0.31, top + 0.48],
    [cx + ox * 0.26, cy + oy * 0.26, top + 0.54],
  ];
  const head = path[path.length - 1] ?? path[0] ?? [cx, cy, top];
  return [
    plate,
    `tube([${path.map(pt).join(", ")}], r=0.045, segs=8)`,
    `sphere(0.062, segs=12, rings=6) | move${pt(head)}`,
  ];
}

/** Four sweeping dragon-scroll corner finials and the central apex ornament. */
export function roofFinialsPart(d: ThapRuaDimensions): ThapRuaPart {
  const surface = thapRuaRoofSurface(d);
  const pedestal = finialPedestal(surface);
  const corners = CORNER_SIGNS.flatMap(([sx, sy]) => cornerFinial(surface, sx, sy, pedestal));
  const ridgeTop = d.roof.ridgeCapTopZ;
  const plate = slab(0.26, 0.1, 0, 0, ridgeTop, ridgeTop + 0.02);
  const scrolls = [-1, 1].flatMap((sign) => [
    `tube([${pt([sign * 0.03, 0, ridgeTop + 0.025])}, ${pt([sign * 0.16, 0, ridgeTop + 0.032])}], r=0.014, segs=8)`,
  ]);
  const apexRise = d.topZ - ridgeTop;
  const pearlR = Math.min(0.025, apexRise / 2);
  const pearl = `sphere(${fmt(pearlR)}, segs=14, rings=8) | move(0, 0, ${fmt(ridgeTop + apexRise - pearlR)})`;
  return {
    name: "roofFinials",
    tone: WOOD_DARK,
    pieces: [
      {
        material: "limestone",
        comment:
          "Four dragon-cloud scroll đầu đao finials on the corner pedestals and the central ridge apex ornament.",
        members: [...corners, plate, ...scrolls, pearl],
      },
    ],
  };
}

/** Outer plan reach of the roof past its nominal eave half-span (for dimension checks). */
export function roofReach(d: ThapRuaDimensions): number {
  const surface = thapRuaRoofSurface(d);
  const corner = roofCornerPlan(surface);
  const normal = slopeNormal(surface, "+Y", 1, 0);
  const shellReach = corner.x + ROOF_TILE_THICKNESS * Math.abs(normal[0]);
  const bandReach =
    corner.x +
    HIP_NOSE * Math.SQRT1_2 +
    HIP_RADIUS * Math.SQRT1_2 +
    (HIP_BAND_THICKNESS / 2) * Math.SQRT1_2;
  return Math.max(shellReach, bandReach) - surface.eaveHalfX;
}

/** Unused helper retained for symmetry with the KVC roof kernel. */
export type { SlopeId };
