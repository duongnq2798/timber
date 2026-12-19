import { WOOD_DARK, fmt } from "../../load-data";
import type { Vec3 } from "../../monument";
import {
  SLOPE_IDS,
  eaveArcSamples,
  hipExitTangent,
  hipPoint,
  slopeGrid,
  slopeNormal,
  slopePoint,
  type RoofSurfaceParams,
  type SlopeId,
  type WingParams,
} from "../../roof-surface";
import {
  FINIAL_PEDESTAL_RISE,
  FINIAL_PEDESTAL_SIZE,
  RIDGE_CAP_HALF_X,
  RIDGE_CAP_HALF_Y,
  type ThapRuaDimensions,
} from "../data";
import { CORNER_SIGNS, pt, slab, type ThapRuaPart } from "../script";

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
/**
 * Plaster hip ridge band (bờ chảy): half-width, edge drop, raise, thickness,
 * points, nose. The band edges sit at the hip curve so the band sheet seats
 * solidly into the tile sheets along the whole hip.
 */
export const HIP_RADIUS = 0.07;
export const HIP_BAND_DROP = 0.0;
export const HIP_BAND_RAISE = 0.06;
export const HIP_BAND_THICKNESS = 0.045;
export const HIP_RIDGE_POINTS = 7;
/** Trimmed hip-band nose so the dark ridge tip tucks under the corner pedestal. */
export const HIP_NOSE = 0.01;
/**
 * Hip ridge band starts low under the corner pedestal and swells to its full
 * raise up the hip, so the band never rises through the small finial seat.
 */
export const HIP_BAND_BASE_RAISE = 0.012;
export const HIP_BAND_TAPER_START = 0.07;
export const HIP_BAND_TAPER_END = 0.3;
/** Parallel tubular tile ridges (ngói ống) running up every slope. */
export const TILE_RIDGE_STEP = 0.14;
export const TILE_RIDGE_MARGIN = 0.13;
export const TILE_RIDGE_RADIUS = 0.034;
export const TILE_RIDGE_OFFSET = ROOF_TILE_THICKNESS + 0.005;
export const TILE_RIDGE_SEGS = 6;
export const TILE_RIDGE_SAMPLES = 4;
/** Outward seating of each corner pedestal past the roof corner (metres). */
export const FINIAL_PEDESTAL_OUTSET = 0.025;
/** Depth the corner pedestal seats into the roof below the hip corner (metres). */
export const FINIAL_PEDESTAL_EMBED = 0.02;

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

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Raised height of the hip ridge band at hip parameter v (metres). */
function hipBandRaise(v: number): number {
  const swell = smoothstep(HIP_BAND_TAPER_START, HIP_BAND_TAPER_END, v);
  return HIP_BAND_BASE_RAISE + (HIP_BAND_RAISE - HIP_BAND_BASE_RAISE) * swell;
}

function vecLength(v: Vec3): number {
  return Math.hypot(v[0], v[1], v[2]);
}

/** Open centripetal Catmull-Rom curve through control points, resampled per span. */
function catmullRom(points: Vec3[], perSpan: number): Vec3[] {
  if (points.length < 2) return [...points];
  const at = (index: number): Vec3 =>
    points[Math.max(0, Math.min(points.length - 1, index))] ?? [0, 0, 0];
  const mix = (a: Vec3, b: Vec3, ta: number, tb: number, t: number): Vec3 => {
    const span = tb - ta || 1;
    const wa = (tb - t) / span;
    const wb = (t - ta) / span;
    return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
  };
  const curve: Vec3[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const t0 = 0;
    const t1 = t0 + Math.sqrt(vecLength([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]])) || 1;
    const t2 =
      t1 + (Math.sqrt(vecLength([p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]])) || 1);
    const t3 =
      t2 + (Math.sqrt(vecLength([p3[0] - p2[0], p3[1] - p2[1], p3[2] - p2[2]])) || 1);
    for (let j = 0; j < perSpan; j += 1) {
      const t = t1 + ((t2 - t1) * j) / perSpan;
      const a1 = mix(p0, p1, t0, t1, t);
      const a2 = mix(p1, p2, t1, t2, t);
      const a3 = mix(p2, p3, t2, t3, t);
      const b1 = mix(a1, a2, t0, t2, t);
      const b2 = mix(a2, a3, t1, t3, t);
      curve.push(mix(b1, b2, t1, t2, t));
    }
  }
  curve.push(points[points.length - 1] ?? [0, 0, 0]);
  return curve;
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

/**
 * Close-spaced raised tubular tile ridges (ngói ống) running up each slope from
 * the eave to the ridge cap, trimmed short of the hip ridges. Each tube is
 * seated into the tile sheet so the roof stays one watertight solid.
 */
function slopeTileRidges(surface: RoofSurfaceParams): string[] {
  return SLOPE_IDS.flatMap((slope) =>
    eaveArcSamples(surface, slope, TILE_RIDGE_STEP, TILE_RIDGE_MARGIN).map((sample) => {
      const path: Vec3[] = [];
      for (let j = 0; j <= TILE_RIDGE_SAMPLES; j += 1) {
        const v = j / TILE_RIDGE_SAMPLES;
        const point = slopePoint(surface, slope, sample.u, v);
        const normal = slopeNormal(surface, slope, sample.u, v);
        path.push(add(point, scaleVec(normal, TILE_RIDGE_OFFSET)));
      }
      return `tube([${path.map(pt).join(", ")}], r=${fmt(TILE_RIDGE_RADIUS)}, segs=${TILE_RIDGE_SEGS})`;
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
      const raise = hipBandRaise(v);
      rows.push([
        [centre[0] + px * HIP_RADIUS, centre[1] + py * HIP_RADIUS, centre[2] - HIP_BAND_DROP],
        [centre[0], centre[1], centre[2] + raise],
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
  const pedestalBottom = pedestal.topZ - FINIAL_PEDESTAL_RISE - FINIAL_PEDESTAL_EMBED;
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
          "Four double-curved slopes (jǔzhé sag, qǐqiào corner lift) with parallel raised tile ridges, curved eave drip tiles and ridge cap.",
        members: [
          ...slopeSheets(surface),
          ...eaveDripTiles(surface),
          ...slopeTileRidges(surface),
          ridgeCap,
        ],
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

/** Level of sculpt detail for the shared dragon-finial generator. */
export type FinialDetail = {
  /** Radial segments of the dragon body and neck tubes. */
  tubeSegs: number;
  /** Catmull-Rom resample factor of the dragon spine curves. */
  curveSpan: number;
  /** Radial segments of the whisker and horn tubes. */
  whiskerSegs: number;
  /** Sphere resolution of the head ellipsoids. */
  headSegs: number;
  headRings: number;
  /** Sphere resolution of small features (eyes, nostrils, tips). */
  smallSegs: number;
  /** Radial segments of the central finial revolve. */
  apexSegs: number;
  /** Catmull-Rom resample factor of the central finial profile. */
  apexProfileSamples: number;
  /** Extra whisker layer, horn branch and flame crests. */
  ornate: boolean;
};

/** Base maquette detail for `roofFinialsPart`. */
export const BASE_FINIAL_DETAIL: FinialDetail = {
  tubeSegs: 8,
  curveSpan: 4,
  whiskerSegs: 5,
  headSegs: 12,
  headRings: 6,
  smallSegs: 7,
  apexSegs: 20,
  apexProfileSamples: 1,
  ornate: false,
};

/** Higher-detail heritage sculpt sharing the same generator. */
export const HERITAGE_FINIAL_DETAIL: FinialDetail = {
  tubeSegs: 8,
  curveSpan: 4,
  whiskerSegs: 5,
  headSegs: 12,
  headRings: 6,
  smallSegs: 7,
  apexSegs: 13,
  apexProfileSamples: 2,
  ornate: true,
};

/** Local finial coordinates: (outward diagonal, lateral, height above pedestal top). */
type Local = [number, number, number];

/**
 * One sculpted dragon finial seated on a corner pedestal. A thick, sinuous
 * rounded body arches inboard along the hip ridge carrying a flame crest; the
 * neck curves up and out to a broad dragon head with flared open jaws, paired
 * horns, layered whiskers, prominent brows and eyes, and pointed flame crests.
 */
function cornerDragon(
  surface: RoofSurfaceParams,
  sx: number,
  sy: number,
  pedestal: { x: number; y: number; topZ: number },
  detail: FinialDetail,
): string[] {
  const cx = sx * pedestal.x;
  const cy = sy * pedestal.y;
  const top = pedestal.topZ;
  const ox = sx / Math.SQRT2;
  const oy = sy / Math.SQRT2;
  // Mirror-consistent lateral tangent: local (out, lat, z) maps symmetrically
  // across both X = 0 and Y = 0, so bilateral symmetry error is zero.
  const tx = -sx / Math.SQRT2;
  const ty = sy / Math.SQRT2;
  const thetaDeg = (Math.atan2(sy, sx) * 180) / Math.PI;
  /** Local (outward diagonal, lateral, absolute z) to world. */
  const world = (out: number, lat: number, z: number): Vec3 => [
    cx + ox * out + tx * lat,
    cy + oy * out + ty * lat,
    z,
  ];
  /** Local finial frame (out, lat, zRel above pedestal top) to world. */
  const at = (out: number, lat: number, zRel: number): Vec3 => world(out, lat, top + zRel);
  const hipOutZ = (v: number): { out: number; z: number } => {
    const p = hipPoint(surface, sx, sy, v);
    return { out: (p[0] - cx) * ox + (p[1] - cy) * oy, z: p[2] };
  };
  const small = detail.smallSegs;
  const members: string[] = [];
  const tube = (path: Vec3[], radius: number, segs: number): string =>
    `tube([${path.map(pt).join(", ")}], r=${fmt(radius)}, segs=${segs})`;
  const tubeLocal = (path: Local[], radius: number, segs: number): string =>
    tube(
      path.map(([out, lat, zRel]) => at(out, lat, zRel)),
      radius,
      segs,
    );
  const ballAt = (
    out: number,
    lat: number,
    zRel: number,
    radius: number,
    segs: number = small,
    rings = 3,
  ): string =>
    `sphere(${fmt(radius)}, segs=${segs}, rings=${rings}) | move${pt(at(out, lat, zRel))}`;
  /**
   * Ellipsoid aligned to the corner diagonal (semi-axes: out, lateral,
   * vertical), optionally pitched nose-up (negative tilt) or down.
   */
  const ellipsoid = (
    out: number,
    lat: number,
    zRel: number,
    semi: [number, number, number],
    segs: number,
    rings: number,
    tiltDeg = 0,
  ): string => {
    const tilt = tiltDeg === 0 ? "" : ` | rot(0, ${fmt(tiltDeg)}, 0)`;
    return (
      `sphere(1, segs=${segs}, rings=${rings}) | scale(${fmt(semi[0])}, ${fmt(semi[1])}, ${fmt(semi[2])})` +
      `${tilt} | rot(0, 0, ${fmt(thetaDeg)}) | move${pt(at(out, lat, zRel))}`
    );
  };
  /** Pointed flame cone whose base sits at `base` and sweeps along (dirOut, dirZ). */
  const flame = (base: Local, dirOut: number, dirZ: number, length: number, r0: number): string => {
    const norm = Math.hypot(dirOut, dirZ) || 1;
    const uo = dirOut / norm;
    const uz = dirZ / norm;
    const phi = (Math.atan2(uo, uz) * 180) / Math.PI;
    const cOut = base[0] + uo * (length / 2);
    const cZ = base[2] + uz * (length / 2);
    return (
      `cone(${fmt(r0)}, ${fmt(Math.min(0.004, r0 * 0.2))}, ${fmt(length)}, segs=5)` +
      ` | rot(0, ${fmt(phi)}, 0) | rot(0, 0, ${fmt(thetaDeg)}) | move${pt(at(cOut, base[1], cZ))}`
    );
  };

  // Corner seat plate flush on the pedestal top, with a cloud boss fusing the
  // dragon body to the plate.
  members.push(slab(FINIAL_PEDESTAL_SIZE, FINIAL_PEDESTAL_SIZE, cx, cy, top, top + 0.04));
  members.push(ellipsoid(0.03, 0, 0.065, [0.06, 0.06, 0.055], 8, 5));

  // Dominant rounded hump arch seated on the hip ridge: a half-sine arch from
  // the trough at v = 0.49 over the broad middle to the trough at v = 0.08 by
  // the neck, with the inward tail rising and curling over onto itself.
  const archStartV = 0.08;
  const archEndV = 0.49;
  const archPeakV = 0.285;
  const troughInH = 0.19;
  const troughNeckH = 0.165;
  const archRise = 0.225;
  const troughIn = hipOutZ(archEndV);
  const troughNeck = hipOutZ(archStartV);
  // Rounded hump profile: zero slope at both troughs, broad sine-squared crown.
  const archHeight = (v: number): number => {
    const t = Math.min(1, Math.max(0, (v - archStartV) / (archEndV - archStartV)));
    const crown = Math.sin(Math.PI * t) ** 2;
    return troughNeckH + (troughInH - troughNeckH) * t + archRise * crown;
  };
  const archVs = [archEndV, 0.43, 0.36, archPeakV, 0.21, 0.14, archStartV];
  const bodyCtl: Vec3[] = archVs.map((v) => {
    const hz = hipOutZ(v);
    return [hz.out, 0, hz.z + archHeight(v)];
  });
  const bodyPath = catmullRom(bodyCtl, 2).map((p) => world(p[0], p[1], p[2]));
  members.push(tube(bodyPath, 0.092, detail.tubeSegs));
  // Rounded trough knot at the inward end of the arch.
  const troughInZ = troughIn.z + troughInH;
  members.push(ballAt(troughIn.out, 0, troughInH, 0.092, detail.tubeSegs, 4));

  // Inward tail curl (local out, lat, z): a slimmer tail rises from the trough
  // knot, rounds over and hooks back down, its rounded tip tucked against the
  // trough so no tube end is left cut in the air.
  const curlCtl: Vec3[] = [
    [troughIn.out, 0, troughInZ],
    [troughIn.out - 0.085, 0, troughInZ + 0.17],
    [troughIn.out - 0.12, 0, troughInZ + 0.285],
    [troughIn.out - 0.235, 0, troughInZ + 0.29],
    [troughIn.out - 0.28, 0, troughInZ + 0.19],
    [troughIn.out - 0.24, 0, troughInZ + 0.085],
    [troughIn.out - 0.145, 0, troughInZ + 0.03],
  ];
  const curlPath = catmullRom(curlCtl, 2).map((p) => world(p[0], p[1], p[2]));
  members.push(tube(curlPath, 0.06, Math.max(5, detail.tubeSegs - 3)));
  const curlTip = curlCtl[curlCtl.length - 1] ?? curlCtl[0] ?? [troughIn.out, 0, troughInZ];
  members.push(ballAt(curlTip[0], curlTip[1], curlTip[2] - top, 0.045, 7, 3));

  // Low masonry cloud support under the belly: a thick peaked sheet seated on
  // the hip band and rising to fuse into the body underside.
  const supportHalf = 0.045;
  const supportT = 0.05;
  const supportRows: Vec3[][] = [];
  for (const v of [0.055, 0.13, 0.21, 0.29, 0.37, 0.45]) {
    const centre = hipPoint(surface, sx, sy, v);
    const eps = 1e-4;
    const ahead = hipPoint(surface, sx, sy, Math.min(1, v + eps));
    const behind = hipPoint(surface, sx, sy, Math.max(0, v - eps));
    const txh = ahead[0] - behind[0];
    const tyh = ahead[1] - behind[1];
    const len = Math.hypot(txh, tyh) || 1;
    const px = -tyh / len;
    const py = txh / len;
    const baseZ =
      centre[2] +
      hipBandRaise(v) * (1 - supportHalf / HIP_RADIUS) +
      HIP_BAND_THICKNESS / 2 +
      (v < 0.15 ? 0.036 : 0.012) +
      supportT / 2;
    const peakZ = centre[2] + archHeight(v) - 0.035;
    supportRows.push([
      [centre[0] + px * supportHalf, centre[1] + py * supportHalf, baseZ],
      [centre[0], centre[1], peakZ],
      [centre[0] - px * supportHalf, centre[1] - py * supportHalf, baseZ],
    ]);
  }
  members.push(`sheet(${gridLiteral(supportRows)}, t=${fmt(supportT)})`);

  // Solid fascia upturn under the neck, rising from the pedestal seat.
  const fascia: Local[] = [
    [0.0, 0, 0.085],
    [0.025, 0, 0.14],
    [0.06, 0, 0.205],
    [0.1, 0, 0.275],
  ];
  members.push(tubeLocal(fascia, 0.062, Math.max(5, detail.tubeSegs - 3)));

  // Short, rounded neck sweeping from the trough by the corner up and out to
  // the head, tapering in two overlapping curved segments.
  const lastBody = bodyCtl[bodyCtl.length - 1] ?? [
    troughNeck.out,
    0,
    troughNeck.z + troughNeckH,
  ];
  const neckCtl: Vec3[] = [
    lastBody,
    [-0.05, 0, top + 0.19],
    [0.03, 0, top + 0.25],
    [0.11, 0, top + 0.32],
    [0.18, 0, top + 0.39],
    [0.225, 0, top + 0.435],
  ];
  const neckSpan = 2;
  const lowerNeck = catmullRom(neckCtl.slice(0, 3), neckSpan).map((p) =>
    world(p[0], p[1], p[2]),
  );
  const upperNeck = catmullRom(neckCtl.slice(2, 6), neckSpan).map((p) =>
    world(p[0], p[1], p[2]),
  );
  members.push(tube(lowerNeck, 0.09, detail.tubeSegs));
  members.push(tube(upperNeck, 0.062, detail.tubeSegs));

  // Broad dragon head (~0.29 m across the wide cranium) looking out and up:
  // raised snout over a wide-open fanged lower jaw.
  members.push(ellipsoid(0.21, 0, 0.46, [0.085, 0.145, 0.075], detail.headSegs, detail.headRings));
  // Raised snout bridge tilted nose-up.
  const snoutSegs = Math.max(8, detail.headSegs - 3);
  const snoutRings = Math.max(4, detail.headRings - 2);
  members.push(
    ellipsoid(0.27, 0, 0.5, [0.07, 0.08, 0.045], snoutSegs, snoutRings, -15),
  );
  // Flared upper lip and broad nose pad with nostrils.
  members.push(
    ellipsoid(0.29, 0, 0.475, [0.055, 0.08, 0.024], snoutSegs, snoutRings, -12),
  );
  members.push(ballAt(0.335, 0, 0.52, 0.032, snoutSegs, 4));
  for (const s of [-1, 1]) {
    members.push(ballAt(0.33, s * 0.028, 0.53, 0.013, 6, 3));
  }
  // Lower jaw dropped wide open, with a tongue and fangs in the mouth gap.
  members.push(
    ellipsoid(0.265, 0, 0.4, [0.075, 0.07, 0.024], snoutSegs, snoutRings, 25),
  );
  members.push(ballAt(0.325, 0, 0.365, 0.028, snoutSegs, 4));
  members.push(
    tubeLocal(
      [
        [0.23, 0, 0.45],
        [0.27, 0, 0.425],
        [0.3, 0, 0.405],
      ],
      0.013,
      small,
    ),
  );
  for (const s of [-1, 1]) {
    members.push(flame([0.3, s * 0.045, 0.468], 0.1, -0.995, 0.04, 0.01));
    members.push(flame([0.3, s * 0.035, 0.39], 0.1, 0.995, 0.04, 0.009));
  }

  // Prominent brow ridges over protruding eyes.
  for (const s of [-1, 1]) {
    members.push(ballAt(0.255, s * 0.105, 0.485, 0.021, 7, 3));
    members.push(
      tubeLocal(
        [
          [0.19, s * 0.055, 0.515],
          [0.245, s * 0.1, 0.528],
          [0.285, s * 0.065, 0.505],
        ],
        0.016,
        detail.whiskerSegs,
      ),
    );
  }

  // Paired horns sweeping back and up from the crown, each with a branch.
  const thin = Math.max(4, detail.whiskerSegs - 1);
  for (const s of [-1, 1]) {
    members.push(
      tubeLocal(
        [
          [0.19, s * 0.05, 0.51],
          [0.165, s * 0.075, 0.555],
          [0.135, s * 0.09, 0.585],
        ],
        0.018,
        detail.whiskerSegs,
      ),
    );
    members.push(
      tubeLocal(
        [
          [0.17, s * 0.072, 0.55],
          [0.135, s * 0.09, 0.585],
          [0.095, s * 0.098, 0.595],
          [0.055, s * 0.095, 0.585],
          [0.025, s * 0.085, 0.56],
        ],
        0.011,
        detail.whiskerSegs,
      ),
    );
    if (detail.ornate) {
      members.push(
        tubeLocal(
          [
            [0.14, s * 0.085, 0.58],
            [0.125, s * 0.105, 0.598],
            [0.095, s * 0.115, 0.59],
            [0.065, s * 0.112, 0.575],
          ],
          0.009,
          thin,
        ),
      );
    }
  }

  // Layered whiskers: upper muzzle sweep, lower beard and cheek curls.
  for (const s of [-1, 1]) {
    members.push(
      tubeLocal(
        [
          [0.295, s * 0.05, 0.5],
          [0.295, s * 0.075, 0.515],
          [0.28, s * 0.09, 0.525],
          [0.245, s * 0.125, 0.528],
          [0.195, s * 0.15, 0.52],
          [0.12, s * 0.155, 0.485],
        ],
        0.011,
        detail.whiskerSegs,
      ),
    );
    members.push(
      tubeLocal(
        [
          [0.16, s * 0.095, 0.48],
          [0.115, s * 0.14, 0.49],
          [0.06, s * 0.168, 0.51],
          [0.0, s * 0.168, 0.525],
          [-0.045, s * 0.15, 0.525],
        ],
        0.01,
        detail.whiskerSegs,
      ),
    );
  }

  // Broad swept mane: a fan of flame-like plumes radiating outward and up
  // around the crown of each head (swept back-up, up, and outward).
  const manePlumes: [Local, number, number, number, number][] = [
    [[0.19, 0, 0.515], -0.7, 0.71, 0.15, 0.02],
    [[0.195, 0, 0.515], -0.4, 0.916, 0.17, 0.022],
    [[0.2, 0, 0.515], -0.02, 1.0, 0.15, 0.024],
    [[0.205, 0, 0.51], 0.34, 0.94, 0.155, 0.025],
    [[0.205, 0, 0.505], 0.64, 0.77, 0.18, 0.024],
    [[0.21, 0, 0.5], 0.88, 0.475, 0.195, 0.022],
    [[0.21, 0, 0.49], 0.99, 0.14, 0.165, 0.02],
    [[0.195, -0.06, 0.5], 0.55, 0.835, 0.165, 0.019],
    [[0.195, 0.06, 0.5], 0.55, 0.835, 0.165, 0.019],
  ];
  if (detail.ornate) {
    manePlumes.push(
      [[0.19, -0.105, 0.49], 0.52, 0.854, 0.15, 0.017],
      [[0.19, 0.105, 0.49], 0.52, 0.854, 0.15, 0.017],
    );
  }
  for (const [base, dirOut, dirZ, length, r0] of manePlumes) {
    members.push(flame(base, dirOut, dirZ, length, r0));
  }

  // Dorsal flame crest along the back of the spine (cones rooted in the body).
  const crestFlame = (index: number, dirOut: number, dirZ: number, length: number, r0: number): void => {
    const p = bodyCtl[index];
    if (p === undefined) return;
    members.push(flame([p[0], p[1], p[2] - top], dirOut, dirZ, length, r0));
  };
  crestFlame(3, -0.35, 0.94, 0.17, 0.03);
  crestFlame(3, -0.65, 0.76, 0.16, 0.022);
  crestFlame(3, 0.0, 1.0, 0.16, 0.022);
  crestFlame(2, -0.45, 0.89, 0.15, 0.024);
  crestFlame(4, -0.45, 0.89, 0.15, 0.024);
  members.push(flame([troughIn.out - 0.12, 0, troughInZ + 0.285 - top], -0.5, 0.87, 0.16, 0.022));
  return members;
}

/** Bulbous design-unit profile of the central lotus-pearl-bud finial (rise 0.58 m). */
const APEX_PROFILE: [number, number][] = [
  [0, 0.0],
  [0.115, 0.0],
  [0.132, 0.022],
  [0.138, 0.055],
  [0.128, 0.09],
  [0.106, 0.118],
  [0.098, 0.14],
  [0.112, 0.165],
  [0.138, 0.205],
  [0.152, 0.255],
  [0.148, 0.305],
  [0.128, 0.355],
  [0.098, 0.392],
  [0.078, 0.412],
  [0.086, 0.432],
  [0.096, 0.462],
  [0.088, 0.494],
  [0.068, 0.522],
  [0.046, 0.544],
  [0.028, 0.56],
  [0.014, 0.572],
  [0, 0.58],
];

/** Central bulbous lotus-pearl-bud finial seated on the ridge cap. */
function apexFinial(d: ThapRuaDimensions, detail: FinialDetail): string[] {
  const ridgeTop = d.roof.ridgeCapTopZ;
  const rise = d.topZ - ridgeTop;
  const zs = rise / 0.58;
  const rs = Math.min(1, zs);
  const zAt = (dz: number): number => ridgeTop + dz * zs;
  const rAt = (r: number): number => r * rs;
  const profile: [number, number][] =
    detail.apexProfileSamples > 1
      ? catmullRom(
          APEX_PROFILE.map(([r, z]) => [r, 0, z] as Vec3),
          detail.apexProfileSamples,
        ).map((p) => [Math.max(0, p[0]), p[2]])
      : APEX_PROFILE;
  const first = profile[0] ?? [0, 0];
  const last = profile[profile.length - 1] ?? [0, 0.58];
  const closed: [number, number][] = [
    [0, first[1]],
    ...profile.slice(1, -1),
    [0, last[1]],
  ];
  return [
    `revolve([${closed.map(([r, z]) => `(${fmt(rAt(r))}, ${fmt(zAt(z))})`).join(", ")}], segs=${detail.apexSegs})`,
  ];
}

/** Central bulbous lotus-pearl-bud finial members, for the heritage summit sculpt. */
export function apexFinialMembers(d: ThapRuaDimensions, detail: FinialDetail): string[] {
  return apexFinial(d, detail);
}

/** Shared dragon-finial generator used by the base part and the heritage sculpt. */
export function roofFinialMembers(d: ThapRuaDimensions, detail: FinialDetail): string[] {
  const surface = thapRuaRoofSurface(d);
  const pedestal = finialPedestal(surface);
  const corners = CORNER_SIGNS.flatMap(([sx, sy]) =>
    cornerDragon(surface, sx, sy, pedestal, detail),
  );
  return [...corners, ...apexFinial(d, detail)];
}

/**
 * Grouped dragon-finial expressions (one union per corner plus the apex), for
 * scripts that union the four corners and the centre as separate solids.
 */
export function roofFinialGroups(d: ThapRuaDimensions, detail: FinialDetail): string[] {
  const surface = thapRuaRoofSurface(d);
  const pedestal = finialPedestal(surface);
  const corners = CORNER_SIGNS.map(
    ([sx, sy]) => `union([${cornerDragon(surface, sx, sy, pedestal, detail).join(", ")}])`,
  );
  return [...corners, ...apexFinial(d, detail)];
}

/** Four sculpted dragon corner finials and the central bulbous lotus-pearl apex. */
export function roofFinialsPart(d: ThapRuaDimensions): ThapRuaPart {
  return {
    name: "roofFinials",
    tone: WOOD_DARK,
    pieces: [
      {
        material: "limestone",
        comment:
          "Four sculpted dragon finials riding the hip ridges from thick crested bodies to broad open-jawed heads with horns and layered whiskers, and the central bulbous lotus-pearl-bud finial.",
        members: roofFinialMembers(d, BASE_FINIAL_DETAIL),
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
