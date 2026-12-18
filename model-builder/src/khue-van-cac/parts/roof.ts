import { WOOD_DARK, WOOD_LIGHT, fmt } from "../../load-data";
import type { Vec3 } from "../../monument";
import { KVC_RIDGE_CAP_HEIGHT, type KvcDimensions } from "../data";
import {
  CORNER_SIGNS,
  pt,
  rectProfile,
  slab,
  squareProfile,
  type KvcPart,
} from "../script";
import { WELD } from "./base";

/** Vertical eave fascia of each roof tier (metres). */
export const LOWER_FASCIA = 0.12;
export const UPPER_FASCIA = 0.1;
/** Half-width of the upper roof ridge line across the ridge. */
export const RIDGE_HALF_WIDTH = 0.12;
export const RIDGE_CAP_OVERHANG = 0.1;
export const RIDGE_CAP_HALF_WIDTH = 0.13;
/** Plaster hip ridges (bờ chảy) stop short of the tier above. */
export const HIP_RADIUS = 0.05;
export const HIP_REACH = 0.9;
/** Points sampled along each curved hip ridge. */
export const HIP_RIDGE_POINTS = 6;
/**
 * Concave sag of the Vietnamese roof (võng mái): at parameter t the slope
 * sits at t - sag * t * (1 - t), flaring out at the eave and steepening at
 * the ridge while the eave and top datums stay exact.
 */
export const ROOF_SAG = 0.16;
/** Cross-section stations from the eave fascia to the roof top. */
export const ROOF_LOFT_STATIONS = 6;
/** Eave drip tile row (ngói ống câu đầu): spacing, protrusion, radius, facets. */
export const EAVE_TILE_STEP = 0.16;
export const EAVE_TILE_PROTRUSION = 0.035;
export const EAVE_TILE_EMBED = 0.02;
export const EAVE_TILE_RADIUS = 0.045;
export const EAVE_TILE_SEGS = 8;
/** Corner margin keeping the drip row clear of the hip ridges and đầu đao. */
export const EAVE_TILE_CORNER_MARGIN = 0.14;
/**
 * Compact upturned corner (đầu đao) centreline: (along the diagonal, rise) in
 * metres. Kept slim so the sculpted heritage dauDao.glb sheathes it cleanly.
 */
export const DAU_DAO_PATH: [number, number][] = [
  [-0.217, 0.037],
  [-0.031, 0.062],
  [0.093, 0.112],
  [0.186, 0.211],
  [0.2232, 0.322],
  [0.186, 0.384],
];
export const DAU_DAO_RADIUS = 0.042;
export const DAU_DAO_HEAD_RADIUS = 0.058;
export const UPPER_DAU_DAO_SCALE = 0.85;

/** How far a đầu đao head reaches past its eave corner along each plan axis. */
export function dauDaoReach(scale: number): number {
  const tipIndex = DAU_DAO_PATH.length - 2;
  const tip = DAU_DAO_PATH[tipIndex] ?? [0, 0];
  const furthest = Math.max(...DAU_DAO_PATH.map(([u]) => u));
  return Math.max(
    ((furthest * scale) / Math.SQRT2) + DAU_DAO_RADIUS * scale,
    ((tip[0] * scale) / Math.SQRT2) + DAU_DAO_HEAD_RADIUS * scale,
  );
}

type Tier = {
  eaveZ: number;
  fascia: number;
  eaveHalf: number;
  topZ: number;
  topHalfX: number;
  topHalfY: number;
};

/** Half-width of the concave slope at t (0 = eave top, 1 = roof top). */
function curvedHalf(eaveHalf: number, topHalf: number, t: number): number {
  const tCurved = t - ROOF_SAG * t * (1 - t);
  return eaveHalf + (topHalf - eaveHalf) * tCurved;
}

function tileMass(tier: Tier): string {
  const z1 = tier.eaveZ + tier.fascia;
  const profiles: string[] = [
    `(${fmt(tier.eaveZ)}, ${squareProfile(tier.eaveHalf)})`,
    `(${fmt(z1)}, ${squareProfile(tier.eaveHalf)})`,
  ];
  for (let station = 1; station < ROOF_LOFT_STATIONS; station += 1) {
    const t = station / (ROOF_LOFT_STATIONS - 1);
    const z = z1 + (tier.topZ - z1) * t;
    const halfX = curvedHalf(tier.eaveHalf, tier.topHalfX, t);
    const halfY = curvedHalf(tier.eaveHalf, tier.topHalfY, t);
    profiles.push(`(${fmt(z)}, ${rectProfile(halfX, halfY)})`);
  }
  return `loft([${profiles.join(", ")}])`;
}

function hipRidges(tier: Tier): string[] {
  const z1 = tier.eaveZ + tier.fascia;
  return CORNER_SIGNS.map(([sx, sy]) => {
    const points: Vec3[] = [];
    for (let i = 0; i < HIP_RIDGE_POINTS; i += 1) {
      const t = (HIP_REACH * i) / (HIP_RIDGE_POINTS - 1);
      const halfX = curvedHalf(tier.eaveHalf, tier.topHalfX, t);
      const halfY = curvedHalf(tier.eaveHalf, tier.topHalfY, t);
      const z = z1 + (tier.topZ - z1) * t;
      points.push([sx * halfX, sy * halfY, z]);
    }
    return `tube([${points.map(pt).join(", ")}], r=${fmt(HIP_RADIUS)})`;
  });
}

/** Evenly spaced offsets along one eave edge, clear of the corner finials. */
function eaveTileOffsets(eaveHalf: number): number[] {
  const half = eaveHalf - EAVE_TILE_CORNER_MARGIN;
  const span = 2 * half;
  const intervals = Math.max(1, Math.floor(span / EAVE_TILE_STEP));
  const step = span / intervals;
  return Array.from({ length: intervals + 1 }, (_, i) => -half + step * i);
}

/** Semicircular tubular tile ends (ngói ống câu đầu) along all four eaves. */
function eaveDripTiles(tier: Tier): string[] {
  const zc = tier.eaveZ + tier.fascia / 2;
  const length = EAVE_TILE_PROTRUSION + EAVE_TILE_EMBED;
  const centreOffset = (EAVE_TILE_PROTRUSION - EAVE_TILE_EMBED) / 2;
  const offsets = eaveTileOffsets(tier.eaveHalf);
  const alongX = [1, -1].flatMap((sy) =>
    offsets.map(
      (x) =>
        `cyl(${fmt(EAVE_TILE_RADIUS)}, ${fmt(length)}, segs=${EAVE_TILE_SEGS}, axis=y, ` +
        `at=(${fmt(x)}, ${fmt(sy * (tier.eaveHalf + centreOffset))}, ${fmt(zc)}))`,
    ),
  );
  const alongY = [1, -1].flatMap((sx) =>
    offsets.map(
      (y) =>
        `cyl(${fmt(EAVE_TILE_RADIUS)}, ${fmt(length)}, segs=${EAVE_TILE_SEGS}, axis=x, ` +
        `at=(${fmt(sx * (tier.eaveHalf + centreOffset))}, ${fmt(y)}, ${fmt(zc)}))`,
    ),
  );
  return [...alongX, ...alongY];
}

/** Upturned corner finials (đầu đao) sweeping out and up from the eave corners. */
export function dauDaoMembers(eaveHalf: number, baseZ: number, scale: number): string[] {
  return CORNER_SIGNS.flatMap(([sx, sy]) => {
    const points = DAU_DAO_PATH.map(([u, rise]): Vec3 => {
      const plan = eaveHalf + (u * scale) / Math.SQRT2;
      return [sx * plan, sy * plan, baseZ + rise * scale];
    });
    const tip = points[points.length - 2] ?? points[0];
    return [
      `tube([${points.map(pt).join(", ")}], r=${fmt(DAU_DAO_RADIUS * scale)})`,
      `sphere(${fmt(DAU_DAO_HEAD_RADIUS * scale)}, segs=16, rings=8)` +
        ` | move${pt(tip ?? [0, 0, baseZ])}`,
    ];
  });
}

function lowerTier(d: KvcDimensions): Tier {
  return {
    eaveZ: d.lowerEaveZ,
    fascia: LOWER_FASCIA,
    eaveHalf: d.lowerEaveHalf,
    topZ: d.lowerRoofTop,
    topHalfX: d.neckHalf,
    topHalfY: d.neckHalf,
  };
}

function upperTier(d: KvcDimensions): Tier {
  const ridgeBase = d.ridgeZ - KVC_RIDGE_CAP_HEIGHT;
  return {
    eaveZ: d.upperEaveZ,
    fascia: UPPER_FASCIA,
    eaveHalf: d.upperEaveHalf,
    topZ: ridgeBase,
    topHalfX: d.ridgeHalf,
    topHalfY: RIDGE_HALF_WIDTH,
  };
}

/** Lower roof tier: four tiled slopes, plaster hip ridges and four đầu đao. */
export function lowerRoofPart(d: KvcDimensions): KvcPart {
  const tier = lowerTier(d);
  return {
    name: "lowerRoof",
    tone: WOOD_DARK,
    pieces: [
      {
        material: "terracotta_tile",
        comment:
          "Four concave slopes of mũi hài tiles with the eave drip tile row (ngói ống câu đầu).",
        members: [tileMass(tier), ...eaveDripTiles(tier)],
      },
      {
        material: "lime_plaster",
        comment: "Plaster hip ridges (bờ chảy) and the four upturned corners (đầu đao).",
        members: [
          ...hipRidges(tier),
          ...dauDaoMembers(tier.eaveHalf, tier.eaveZ + tier.fascia, 1),
        ],
      },
    ],
  };
}

/** Upper roof tier: red clerestory neck (cổ diêm), tiled hip roof, ridge and corners. */
export function upperRoofPart(d: KvcDimensions): KvcPart {
  const tier = upperTier(d);
  const neck = 2 * d.neckHalf;
  const capLength = 2 * (d.ridgeHalf + RIDGE_CAP_OVERHANG);
  const capBottom = d.ridgeZ - KVC_RIDGE_CAP_HEIGHT - 2 * WELD;
  return {
    name: "upperRoof",
    tone: WOOD_DARK,
    pieces: [
      {
        material: "lacquer_red",
        comment: "Clerestory neck (cổ diêm) between the two roof tiers.",
        members: [slab(neck, neck, 0, 0, d.lowerRoofTop, d.upperEaveZ + WELD)],
      },
      {
        material: "terracotta_tile",
        comment:
          "Four concave slopes of mũi hài tiles with the eave drip tile row (ngói ống câu đầu).",
        members: [tileMass(tier), ...eaveDripTiles(tier)],
      },
      {
        material: "lime_plaster",
        comment: "Ridge cap (bờ nóc), hip ridges and the four upper đầu đao.",
        members: [
          slab(capLength, 2 * RIDGE_CAP_HALF_WIDTH, 0, 0, capBottom, d.ridgeZ),
          ...hipRidges(tier),
          ...dauDaoMembers(tier.eaveHalf, tier.eaveZ + tier.fascia, UPPER_DAU_DAO_SCALE),
        ],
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
