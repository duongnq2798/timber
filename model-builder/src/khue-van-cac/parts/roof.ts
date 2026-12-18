import { WOOD_DARK, WOOD_LIGHT, fmt } from "../../load-data";
import type { Vec3 } from "../../monument";
import {
  JUZHE_SIGMA_LOWER,
  JUZHE_SIGMA_UPPER,
  LOWER_WING,
  SLOPE_IDS,
  UPPER_WING,
  eaveArcSamples,
  hipExitTangent,
  hipPoint,
  juzheProfile,
  slopeGrid,
  slopeNormal,
  slopePoint,
  type RoofSurfaceParams,
  type SlopeId,
} from "../../roof-surface";
import { KVC_RIDGE_CAP_HEIGHT, type KvcDimensions } from "../data";
import { CORNER_SIGNS, pt, slab, type KvcPart } from "../script";
import { WELD } from "./base";

/** Vertical eave fascia of each roof tier (metres). */
export const LOWER_FASCIA = 0.12;
export const UPPER_FASCIA = 0.1;
/** Half-width of the upper roof ridge line across the ridge. */
export const RIDGE_HALF_WIDTH = 0.12;
export const RIDGE_CAP_OVERHANG = 0.1;
export const RIDGE_CAP_HALF_WIDTH = 0.13;
/** Plaster hip ridge band (bờ chảy): half-width, drop and peak raise (metres). */
export const HIP_RADIUS = 0.075;
export const HIP_BAND_DROP = 0.035;
export const HIP_BAND_RAISE = 0.07;
export const HIP_BAND_THICKNESS = 0.05;
export const HIP_RIDGE_POINTS = 8;
/** How far the hip band nose reaches past the eave corner. */
export const HIP_NOSE = 0.06;
/** Tile sheet thickness, grid density and edge trim into the hip bands. */
export const ROOF_TILE_THICKNESS = 0.055;
export const ROOF_GRID_U = 8;
export const ROOF_GRID_V = 6;
export const ROOF_SLOPE_TRIM = 0.012;
export const ROOF_WELD = 0.015;
/** Eave drip tile row (ngói ống câu đầu): spacing, protrusion, radius, facets. */
export const EAVE_TILE_STEP = 0.22;
export const EAVE_TILE_PROTRUSION = 0.05;
export const EAVE_TILE_EMBED = 0.02;
export const EAVE_TILE_RADIUS = 0.042;
export const EAVE_TILE_SEGS = 6;
/** Corner margin keeping the drip row clear of the hip ridges and đầu đao. */
export const EAVE_TILE_CORNER_MARGIN = 0.14;
/** Curved timber eave fascia (tàu mái): height, thickness, seat inset. */
export const FASCIA_HEIGHT = 0.11;
export const FASCIA_THICKNESS = 0.05;
export const FASCIA_U_COUNT = 14;
/** Exposed lacquered rafter strips (rui mái): count, width, drop, thickness. */
export const RAFTER_U_FRACTIONS = [-0.8, -0.55, -0.28, 0, 0.28, 0.55, 0.8];
export const RAFTER_WIDTH = 0.055;
export const RAFTER_DROP = 0.012;
export const RAFTER_THICKNESS = 0.04;
export const RAFTER_ROWS = 5;
/** Diagonal corner brackets (kẻ góc) supporting the cantilevered corners. */
export const BRACKET_RADIUS = 0.05;
export const BRACKET_SEGS = 8;
/**
 * Compact upturned corner (đầu đao) centreline: (along the corner diagonal,
 * rise) in metres. The curl stays tucked inside the sculpted heritage
 * dauDao.glb envelope (whose base wing rises along local +X to ~0.40 local
 * at the nose) so no red lacquer CAD nub pokes through the white plaster
 * sculpt in the Hoàn thiện finish, while Mộc bản and Vật liệu still show a
 * crisp upturned finial.
 */
export const DAU_DAO_PATH: [number, number][] = [
  [0.0, 0.0],
  [0.09, 0.0],
  [0.17, 0.045],
  [0.225, 0.13],
];
export const DAU_DAO_RADIUS = 0.042;
export const DAU_DAO_HEAD_RADIUS = 0.058;
export const UPPER_DAU_DAO_SCALE = 0.85;

function gridLiteral(rows: Vec3[][]): string {
  return `[${rows.map((row) => `[${row.map(pt).join(", ")}]`).join(", ")}]`;
}

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scaleVec(v: Vec3, s: number): Vec3 {
  return [v[0] * s, v[1] * s, v[2] * s];
}

type Tier = {
  surface: RoofSurfaceParams;
  eaveZ: number;
  eaveHalf: number;
  collarBaseHalf: number;
  collarBaseTopZ: number;
  collarNeckHalf: number;
  collarNeckTopZ: number;
  hipMaxV: number;
  scale: number;
};

/** Span of the narrowest roof cross-section at height z (at u = 0). */
function spanAtHeight(surface: RoofSurfaceParams, z: number): { x: number; y: number } {
  if (z <= surface.eaveZ) return { x: surface.eaveHalfX, y: surface.eaveHalfY };
  if (z >= surface.topZ) return { x: surface.topHalfX, y: surface.topHalfY };
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    const height = surface.eaveZ + (surface.topZ - surface.eaveZ) * juzheProfile(mid, surface.sigma).zeta;
    if (height < z) lo = mid;
    else hi = mid;
  }
  const { rho } = juzheProfile((lo + hi) / 2, surface.sigma);
  return {
    x: surface.eaveHalfX + (surface.topHalfX - surface.eaveHalfX) * rho,
    y: surface.eaveHalfY + (surface.topHalfY - surface.eaveHalfY) * rho,
  };
}

/** Highest z whose roof cross-section still clears a collar of half-side `half`. */
function collarTopFor(surface: RoofSurfaceParams, half: number, margin: number): number {
  let lo = surface.eaveZ;
  let hi = surface.topZ;
  for (let i = 0; i < 50; i += 1) {
    const mid = (lo + hi) / 2;
    const span = spanAtHeight(surface, mid);
    if (Math.min(span.x, span.y) >= half + margin) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Parameter v at which the centreline reaches height z. */
function vAtHeight(surface: RoofSurfaceParams, z: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 50; i += 1) {
    const mid = (lo + hi) / 2;
    const height = surface.eaveZ + (surface.topZ - surface.eaveZ) * juzheProfile(mid, surface.sigma).zeta;
    if (height < z) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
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

function lowerTier(d: KvcDimensions): Tier {
  const surface: RoofSurfaceParams = {
    eaveHalfX: d.lowerEaveHalf,
    eaveHalfY: d.lowerEaveHalf,
    topHalfX: d.neckHalf,
    topHalfY: d.neckHalf,
    eaveZ: d.lowerEaveZ,
    topZ: d.lowerRoofTop,
    sigma: JUZHE_SIGMA_LOWER,
    wing: LOWER_WING,
  };
  const collarBaseHalf = d.wallHalf - 0.03;
  const collarNeckHalf = d.neckHalf + 0.01;
  return {
    surface,
    eaveZ: d.lowerEaveZ,
    eaveHalf: d.lowerEaveHalf,
    collarBaseHalf,
    collarBaseTopZ: collarTopFor(surface, collarBaseHalf, 0.03),
    collarNeckHalf,
    collarNeckTopZ: d.lowerRoofTop,
    hipMaxV: hipMaxVFor(surface, d.lowerRoofTop),
    scale: 1,
  };
}

function upperTier(d: KvcDimensions): Tier {
  const ridgeBase = d.ridgeZ - KVC_RIDGE_CAP_HEIGHT;
  const surface: RoofSurfaceParams = {
    eaveHalfX: d.upperEaveHalf,
    eaveHalfY: d.upperEaveHalf,
    topHalfX: d.ridgeHalf,
    topHalfY: RIDGE_HALF_WIDTH,
    eaveZ: d.upperEaveZ,
    topZ: ridgeBase,
    sigma: JUZHE_SIGMA_UPPER,
    wing: UPPER_WING,
  };
  const collarNeckHalf = d.neckHalf - 0.02;
  return {
    surface,
    eaveZ: d.upperEaveZ,
    eaveHalf: d.upperEaveHalf,
    collarBaseHalf: collarNeckHalf,
    collarBaseTopZ: collarTopFor(surface, collarNeckHalf, 0.03),
    collarNeckHalf,
    collarNeckTopZ: collarTopFor(surface, collarNeckHalf, 0.03),
    hipMaxV: hipMaxVFor(surface, d.ridgeZ),
    scale: UPPER_DAU_DAO_SCALE,
  };
}

/** Four curved tile slope sheets (thickened grids seated on the kernel). */
function slopeSheets(tier: Tier): string[] {
  const offset = ROOF_TILE_THICKNESS / 2;
  return SLOPE_IDS.map((slope) => {
    const grid = slopeGrid(
      tier.surface,
      slope,
      ROOF_GRID_U,
      ROOF_GRID_V,
      offset,
      ROOF_SLOPE_TRIM,
    );
    return `sheet(${gridLiteral(grid)}, t=${fmt(ROOF_TILE_THICKNESS)})`;
  });
}

/** Semicircular tubular drip tile ends (ngói ống câu đầu) along all four curved eaves. */
function eaveDripTiles(tier: Tier): string[] {
  const centreOffset = ROOF_TILE_THICKNESS * 1.2;
  return SLOPE_IDS.flatMap((slope) =>
    eaveArcSamples(tier.surface, slope, EAVE_TILE_STEP, EAVE_TILE_CORNER_MARGIN).map(
      (sample) => {
        const centre = add(sample.point, scaleVec(sample.normal, centreOffset));
        const start = add(centre, scaleVec(sample.downslope, -EAVE_TILE_EMBED));
        const end = add(centre, scaleVec(sample.downslope, EAVE_TILE_PROTRUSION));
        return (
          `tube([${pt(start)}, ${pt(end)}], r=${fmt(EAVE_TILE_RADIUS)}, ` +
          `segs=${EAVE_TILE_SEGS})`
        );
      },
    ),
  );
}

/** Curved timber eave fascia (tàu mái) hugging the underside of each eave. */
function eaveFascia(tier: Tier, fasciaHeight: number): string[] {
  const trim = 0.03;
  const count = FASCIA_U_COUNT;
  return SLOPE_IDS.map((slope) => {
    const bottom: Vec3[] = [];
    const top: Vec3[] = [];
    for (let i = 0; i <= count; i += 1) {
      const u = -1 + trim + (2 * (1 - trim) * i) / count;
      const point = slopePoint(tier.surface, slope, u, 0);
      const normal = slopeNormal(tier.surface, slope, u, 0);
      const horizontal = Math.hypot(normal[0], normal[1]);
      const inwardX = horizontal > 0 ? -normal[0] / horizontal : 0;
      const inwardY = horizontal > 0 ? -normal[1] / horizontal : 0;
      const seat: Vec3 = [
        point[0] + inwardX * 0.005,
        point[1] + inwardY * 0.005,
        point[2] + 0.008,
      ];
      bottom.push(seat);
      top.push([seat[0], seat[1], point[2] + fasciaHeight]);
    }
    return `sheet(${gridLiteral([bottom, top])}, t=${fmt(FASCIA_THICKNESS)})`;
  });
}

/** Exposed lacquered rafter strips (rui mái) fanning under each curved overhang. */
function rafters(tier: Tier): string[] {
  const vStart = Math.min(1, vAtHeight(tier.surface, tier.collarNeckTopZ - 0.01));
  const vEnd = 0.02;
  const rows: number[] = [vStart];
  for (let i = 1; i < RAFTER_ROWS; i += 1) {
    rows.push(vStart + ((vEnd - vStart) * i) / (RAFTER_ROWS - 1));
  }
  return SLOPE_IDS.flatMap((slope) =>
    RAFTER_U_FRACTIONS.map((fraction) => {
      const alongY = slope === "+Y" || slope === "-Y";
      const grid: Vec3[][] = [];
      const anchorSide = slope === "+Y" || slope === "+X" ? 1 : -1;
      const half = tier.collarNeckHalf - 0.02;
      const anchorCentre: Vec3 = alongY
        ? [fraction * tier.collarNeckHalf, anchorSide * half, tier.collarNeckTopZ - 0.02]
        : [anchorSide * half, fraction * tier.collarNeckHalf, tier.collarNeckTopZ - 0.02];
      grid.push(rafterRow(anchorCentre, alongY, RAFTER_WIDTH));
      for (const v of rows) {
        const point = slopePoint(tier.surface, slope, fraction, v);
        const dropped = Math.max(point[2] - RAFTER_DROP, tier.eaveZ + 0.03);
        grid.push(rafterRow([point[0], point[1], dropped], alongY, RAFTER_WIDTH));
      }
      return `sheet(${gridLiteral(grid)}, t=${fmt(RAFTER_THICKNESS)})`;
    }),
  );
}

function rafterRow(centre: Vec3, alongY: boolean, width: number): Vec3[] {
  const half = width / 2;
  return alongY
    ? [
        [centre[0] - half, centre[1], centre[2]],
        [centre[0] + half, centre[1], centre[2]],
      ]
    : [
        [centre[0], centre[1] - half, centre[2]],
        [centre[0], centre[1] + half, centre[2]],
      ];
}

/** Diagonal corner brackets (kẻ góc) supporting the cantilevered corners. */
function cornerBrackets(tier: Tier): string[] {
  return CORNER_SIGNS.map(([sx, sy]) => {
    const points = [0.42, 0.2, 0.02].map((v) =>
      add(hipPoint(tier.surface, sx, sy, v), [0, 0, -0.06]),
    );
    return `tube([${points.map(pt).join(", ")}], r=${fmt(BRACKET_RADIUS)}, segs=${BRACKET_SEGS})`;
  });
}

/** Peaked three-column plaster hip ridge bands (bờ chảy) to the top. */
function hipBands(tier: Tier): string[] {
  return CORNER_SIGNS.map(([sx, sy]) => {
    const tangent = hipExitTangent(tier.surface, sx, sy);
    const nose = add(hipPoint(tier.surface, sx, sy, 0), scaleVec(tangent, HIP_NOSE));
    const rows: Vec3[][] = [];
    const sampleVs: number[] = [0];
    for (let i = 1; i < HIP_RIDGE_POINTS; i += 1) {
      sampleVs.push((tier.hipMaxV * i) / (HIP_RIDGE_POINTS - 1));
    }
    for (const v of sampleVs) {
      const centre = hipPoint(tier.surface, sx, sy, v);
      const eps = 1e-4;
      const ahead = hipPoint(tier.surface, sx, sy, Math.min(1, v + eps));
      const behind = hipPoint(tier.surface, sx, sy, Math.max(0, v - eps));
      const tx = ahead[0] - behind[0];
      const ty = ahead[1] - behind[1];
      const length = Math.hypot(tx, ty) || 1;
      const px = -ty / length;
      const py = tx / length;
      const left: Vec3 = [
        centre[0] + px * HIP_RADIUS,
        centre[1] + py * HIP_RADIUS,
        centre[2] - HIP_BAND_DROP,
      ];
      const right: Vec3 = [
        centre[0] - px * HIP_RADIUS,
        centre[1] - py * HIP_RADIUS,
        centre[2] - HIP_BAND_DROP,
      ];
      const peak: Vec3 = [centre[0], centre[1], centre[2] + HIP_BAND_RAISE];
      rows.push([left, peak, right]);
    }
    // Nose row: the band extends slightly past the corner along the exit tangent.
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

/** Inner lacquered structural wall-plate collar (and upper ridge core). */
function innerCollar(tier: Tier, d: KvcDimensions, upper: boolean): string[] {
  const base = slab(
    2 * tier.collarBaseHalf,
    2 * tier.collarBaseHalf,
    0,
    0,
    tier.eaveZ,
    tier.collarBaseTopZ,
  );
  const neckBottom = upper ? tier.collarBaseTopZ - ROOF_WELD : tier.collarBaseTopZ - 0.02;
  const neck = slab(
    2 * tier.collarNeckHalf,
    2 * tier.collarNeckHalf,
    0,
    0,
    neckBottom,
    tier.collarNeckTopZ,
  );
  if (!upper) return [base, neck];
  const ridgeBase = d.ridgeZ - KVC_RIDGE_CAP_HEIGHT;
  const core = slab(
    2 * (d.ridgeHalf - 0.04),
    0.16,
    0,
    0,
    tier.collarNeckTopZ - 0.02,
    ridgeBase + 0.02,
  );
  return [base, neck, core];
}

/**
 * CAD centreline of one corner đầu đao: launches at the hip exit point H(0)
 * along the hip exit tangent T0 (G1) and curls up like the sculpted finial.
 */
export function dauDaoPath(
  surface: RoofSurfaceParams,
  sx: number,
  sy: number,
  scale: number,
): Vec3[] {
  const exit = hipPoint(surface, sx, sy, 0);
  const tangent = hipExitTangent(surface, sx, sy);
  const plan = Math.hypot(tangent[0], tangent[1]) || 1;
  const along: Vec3 = [tangent[0] / plan, tangent[1] / plan, 0];
  const embed = add(exit, scaleVec(tangent, -0.06 * scale));
  return DAU_DAO_PATH.map(([ahead, rise]) => {
    if (ahead === 0 && rise === 0) return exit;
    const follow = Math.min(ahead, 0.1);
    const curl = Math.max(0, ahead - 0.1);
    return add(
      embed,
      add(
        scaleVec(tangent, (0.06 + follow) * scale),
        add(scaleVec(along, curl * scale), [0, 0, rise * scale]),
      ),
    );
  });
}

/** Upturned corner finials (đầu đao) sweeping out and up from the hip exit. */
export function dauDaoMembers(surface: RoofSurfaceParams, scale: number): string[] {
  return CORNER_SIGNS.flatMap(([sx, sy]) => {
    const points = dauDaoPath(surface, sx, sy, scale);
    const head = points[points.length - 2] ?? points[0] ?? [0, 0, 0];
    return [
      `tube([${points.map(pt).join(", ")}], r=${fmt(DAU_DAO_RADIUS * scale)}, segs=8)`,
      `sphere(${fmt(DAU_DAO_HEAD_RADIUS * scale)}, segs=12, rings=6)` +
        ` | move${pt(head)}`,
    ];
  });
}

/**
 * Outer plan reach of one roof tier past its nominal eave half-span, driven
 * by the corner flare, the hip band and the đầu đao head.
 */
export function roofTierReach(d: KvcDimensions, tierName: "lower" | "upper"): number {
  const tier = tierName === "lower" ? lowerTier(d) : upperTier(d);
  const surface = tier.surface;
  const sx = 1;
  const sy = 1;
  const corner = hipPoint(surface, sx, sy, 0);
  const normal = slopeNormal(surface, "+Y", 1, 0);
  const shellReach = corner[0] + ROOF_TILE_THICKNESS * Math.abs(normal[0]);
  const bandReach = corner[0] + HIP_RADIUS * Math.SQRT1_2 + (HIP_BAND_THICKNESS / 2) * Math.SQRT1_2;
  const points = dauDaoPath(surface, sx, sy, tier.scale);
  const pathReach = Math.max(
    ...points.map((point, index) => {
      const radius =
        index === points.length - 2
          ? DAU_DAO_HEAD_RADIUS * tier.scale
          : DAU_DAO_RADIUS * tier.scale;
      return point[0] + radius;
    }),
  );
  const reach = Math.max(shellReach, bandReach, pathReach) - tier.eaveHalf;
  return reach;
}

function offsetPoint(
  surface: RoofSurfaceParams,
  slope: SlopeId,
  u: number,
  v: number,
  offset: number,
): Vec3 {
  const point = slopePoint(surface, slope, u, v);
  const normal = slopeNormal(surface, slope, u, v);
  return [
    point[0] + normal[0] * offset,
    point[1] + normal[1] * offset,
    point[2] + normal[2] * offset,
  ];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Base parameter v of the upper roof recessed gable triangles (xiēshān). */
export const GABLE_BASE_V = 0.8;

/**
 * Recessed triangular wooden gable ends (xiēshān) on the upper roof ridge
 * ends, framed by angled plaster bargeboards running up to the ridge cap.
 */
function upperGables(tier: Tier): { panels: string[]; bargeboards: string[] } {
  const surface = tier.surface;
  const panels: string[] = [];
  const bargeboards: string[] = [];
  for (const slope of ["+X", "-X"] as const) {
    const grid: Vec3[][] = [];
    for (let j = 0; j <= 4; j += 1) {
      const t = j / 4;
      const v = GABLE_BASE_V + (1 - GABLE_BASE_V) * t;
      const edge = 0.92 * (1 - t) + 0.06;
      const row: Vec3[] = [];
      for (let i = 0; i <= 4; i += 1) {
        const u = -edge + (2 * edge * i) / 4;
        row.push(offsetPoint(surface, slope, u, v, ROOF_TILE_THICKNESS + 0.004));
      }
      grid.push(row);
    }
    panels.push(`sheet(${gridLiteral(grid)}, t=0.028)`);
    for (const side of [-1, 1]) {
      const strip: Vec3[][] = [];
      for (let j = 0; j <= 5; j += 1) {
        const t = j / 5;
        const v = GABLE_BASE_V - 0.015 + (1.015 - GABLE_BASE_V) * t;
        const edge = 0.92 * (1 - t) + 0.06;
        const inner = clamp(side * (edge - 0.055), -0.995, 0.995);
        const outer = clamp(side * (edge + 0.055), -0.995, 0.995);
        strip.push([
          offsetPoint(surface, slope, inner, v, ROOF_TILE_THICKNESS + 0.008),
          offsetPoint(surface, slope, outer, v, ROOF_TILE_THICKNESS + 0.008),
        ]);
      }
      bargeboards.push(`sheet(${gridLiteral(strip)}, t=0.05)`);
    }
  }
  return { panels, bargeboards };
}

function tierMembers(
  tier: Tier,
  d: KvcDimensions,
  upper: boolean,
  fasciaHeight: number,
): { terracotta: string[]; timber: string[]; plaster: string[]; gables: string[] } {
  const fascia = eaveFascia(tier, fasciaHeight);
  const gables = upper ? upperGables(tier) : { panels: [], bargeboards: [] };
  return {
    terracotta: [...slopeSheets(tier), ...eaveDripTiles(tier)],
    timber: [
      ...innerCollar(tier, d, upper),
      ...fascia,
      ...rafters(tier),
      ...cornerBrackets(tier),
      ...dauDaoMembers(tier.surface, tier.scale),
    ],
    plaster: [...hipBands(tier), ...gables.bargeboards],
    gables: gables.panels,
  };
}

/** Lower roof tier: curved tile slopes, timber soffit, hip ridges and đầu đao. */
export function lowerRoofPart(d: KvcDimensions): KvcPart {
  const tier = lowerTier(d);
  const members = tierMembers(tier, d, false, LOWER_FASCIA);
  return {
    name: "lowerRoof",
    tone: WOOD_DARK,
    pieces: [
      {
        material: "terracotta_tile",
        comment:
          "Four double-curved slopes of mũi hài tiles with the curved eave drip row (ngói ống câu đầu).",
        members: members.terracotta,
      },
      {
        material: "lacquer_red",
        comment:
          "Inner wall-plate collar, curved eave fascia (tàu mái), rafters (rui mái), corner brackets (kẻ góc) and đầu đao.",
        members: members.timber,
      },
      {
        material: "lime_plaster",
        comment: "Peaked plaster hip ridge bands (bờ chảy) running from corner to neck.",
        members: members.plaster,
      },
    ],
  };
}

/** Upper roof tier: red clerestory neck, curved hip roof, ridge and corners. */
export function upperRoofPart(d: KvcDimensions): KvcPart {
  const tier = upperTier(d);
  const neck = 2 * d.neckHalf;
  const capLength = 2 * (d.ridgeHalf + RIDGE_CAP_OVERHANG);
  const capBottom = d.ridgeZ - KVC_RIDGE_CAP_HEIGHT - 2 * WELD;
  const members = tierMembers(tier, d, true, UPPER_FASCIA);
  return {
    name: "upperRoof",
    tone: WOOD_DARK,
    pieces: [
      {
        material: "lacquer_red",
        comment:
          "Clerestory neck (cổ diêm), inner collar, curved eave fascia, rafters, brackets and đầu đao.",
        members: [
          slab(neck, neck, 0, 0, d.lowerRoofTop, d.upperEaveZ + WELD),
          ...members.timber,
        ],
      },
      {
        material: "terracotta_tile",
        comment:
          "Four double-curved slopes of mũi hài tiles with the curved eave drip row (ngói ống câu đầu).",
        members: members.terracotta,
      },
      {
        material: "lime_plaster",
        comment: "Ridge cap (bờ nóc), peaked hip ridge bands (bờ chảy) and gable bargeboards.",
        members: [
          slab(capLength, 2 * RIDGE_CAP_HALF_WIDTH, 0, 0, capBottom, d.ridgeZ),
          ...members.plaster,
        ],
      },
      {
        material: "lim_wood",
        comment: "Recessed wooden gable ends (xiēshān) on the upper roof ridge ends.",
        members: members.gables,
      },
    ],
  };
}

function dragonMembers(d: KvcDimensions, scale: number): string[] {
  const base = d.ridgeZ;
  return [-1, 1].flatMap((s) => {
    const x0 = s * (d.ridgeHalf - 0.06);
    const path: Vec3[] = [
      [x0, 0, base + 0.04 * scale],
      [x0 + s * 0.06 * scale, 0, base + 0.16 * scale],
      [x0 - s * 0.02 * scale, 0, base + 0.28 * scale],
      [x0 - s * 0.12 * scale, 0, base + 0.32 * scale],
    ];
    const head = path[path.length - 1] ?? path[0] ?? [x0, 0, base];
    return [
      slab(0.18 * scale, 0.1 * scale, x0, 0, base, base + 0.06 * scale),
      `tube([${path.map(pt).join(", ")}], r=${fmt(0.035 * scale)})`,
      `sphere(${fmt(0.05 * scale)}, segs=16, rings=8) | move${pt(head)}`,
    ];
  });
}

function sunMembers(d: KvcDimensions): string[] {
  const h = d.ornamentHeight;
  const base = d.ridgeZ;
  const pedestal = 0.18 * h;
  const ring = 0.27 * h;
  const centre = base + pedestal + ring - WELD;
  const ray = 0.1 * h;
  const rays = Array.from({ length: 8 }, (_, i) => {
    const angle = 45 * i;
    return (
      `box(${fmt(ray + 2 * WELD)}, 0.04, 0.03) | move(${fmt(ring + ray / 2)}, 0, 0)` +
      ` | rot(0, ${fmt(-angle)}, 0) | move(0, 0, ${fmt(centre)})`
    );
  });
  const spikeBase = centre + ring - 2 * WELD;
  const spike = base + h - spikeBase;
  return [
    slab(0.4 * h, 0.12, 0, 0, base, base + pedestal),
    `pipe(${fmt(ring)}, ${fmt(ring - 0.05)}, 0.05, segs=40)` +
      ` | rot(90, 0, 0) | move(0, 0, ${fmt(centre)})`,
    ...rays,
    `cone(0.05, 0, ${fmt(spike)}, segs=12) | move(0, 0, ${fmt(spikeBase + spike / 2)})`,
  ];
}

/** Ridge crest: the open sun ring with its rays and a pair of stylised dragons (kìm). */
export function roofOrnamentsPart(d: KvcDimensions): KvcPart {
  const scale = d.ornamentHeight / 0.55;
  return {
    name: "roofOrnaments",
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "lime_plaster",
        comment: "Crest band, sun ring with rays and flame, and the two ridge-end dragons.",
        members: [
          slab(2 * d.ridgeHalf - 0.1, 0.08, 0, 0, d.ridgeZ, d.ridgeZ + 0.05),
          ...sunMembers(d),
          ...dragonMembers(d, scale),
        ],
      },
    ],
  };
}
