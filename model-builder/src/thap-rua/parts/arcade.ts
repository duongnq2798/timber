import { WOOD_LIGHT, fmt } from "../../load-data";
import { ARCADE_INSET, type ThapRuaDimensions } from "../data";
import {
  CORNER_SIGNS,
  boxAt,
  polygonLiteral,
  slab,
  type ThapRuaPart,
} from "../script";
import { WELD } from "./base";

/** Gothic pointed-arch geometry shared by both arcaded storeys. */
export type ArchSpec = {
  width: number;
  centerOffset: number;
  bottomRise: number;
  springHeight: number;
};

type ArcadeSpec = {
  name: string;
  length: number;
  width: number;
  height: number;
  baseZ: number;
  topZ: number;
  archLong: number;
  archShort: number;
  longSpacing: number;
  shortSpacing: number;
  wallThickness: number;
  floorThickness: number;
  ceilingThickness: number;
  corniceHeight: number;
  bandHeight: number;
  longArch: ArchSpec;
  shortArch: ArchSpec;
  pierWidth: number;
  cornerPier: number;
  ribWidth: number;
};

/** Centres of n evenly spaced openings symmetric about zero. */
function archCentres(count: number, spacing: number): number[] {
  return Array.from({ length: count }, (_, index) => (index - (count - 1) / 2) * spacing);
}

/** Centres of the piers standing between adjacent arches. */
function pierCentres(count: number, spacing: number): number[] {
  const centres = archCentres(count, spacing);
  return centres.slice(0, -1).map((value, index) => (value + (centres[index + 1] ?? value)) / 2);
}

/**
 * Outline of a pointed Gothic lancet opening in the (horizontal, vertical)
 * plane: a rectangle up to the springing line and two intersecting circular
 * arcs meeting at a crisp pointed apex.
 */
export function gothicArchPolygon(
  spec: ArchSpec,
  bottomZ: number,
): { points: [number, number][]; apexZ: number } {
  const halfWidth = spec.width / 2;
  const c = spec.centerOffset;
  const radius = c + halfWidth;
  const rise = Math.sqrt(radius * radius - c * c);
  const springZ = bottomZ + spec.springHeight;
  const apexZ = springZ + rise;
  const steps = 10;
  const points: [number, number][] = [
    [-halfWidth, bottomZ],
    [-halfWidth, springZ],
  ];
  // Left arc: centred at (+c, springZ), sweeping from the left springer to the apex.
  const leftApex = Math.atan2(rise, -c);
  for (let i = 1; i <= steps; i += 1) {
    const theta = Math.PI + (leftApex - Math.PI) * (i / steps);
    points.push([c + radius * Math.cos(theta), springZ + radius * Math.sin(theta)]);
  }
  // Right arc: centred at (-c, springZ), sweeping from the apex down to the right springer.
  const rightApex = Math.atan2(rise, c);
  for (let i = 1; i <= steps; i += 1) {
    const theta = rightApex * (1 - i / steps);
    points.push([-c + radius * Math.cos(theta), springZ + radius * Math.sin(theta)]);
  }
  points.push([halfWidth, bottomZ]);
  return { points, apexZ };
}

/** Extrude a (horizontal, vertical) polygon through a wall on the ±Y faces. */
function archCutterY(points: readonly [number, number][], depth: number): string {
  return `extrude2d(${polygonLiteral(points)}, ${fmt(-depth)}, ${fmt(depth)}) | rot(90, 0, 0)`;
}

/** Extrude a (horizontal, vertical) polygon through a wall on the ±X faces. */
function archCutterX(points: readonly [number, number][], depth: number): string {
  return (
    `extrude2d(${polygonLiteral(points)}, ${fmt(-depth)}, ${fmt(depth)})` +
    ` | rot(90, 0, 0) | rot(0, 0, 90)`
  );
}

/** One arcaded storey: hollow vaulted hall, 10 Gothic portals, pilasters and cornice. */
function arcadePart(spec: ArcadeSpec): ThapRuaPart {
  const halfL = spec.length / 2;
  const halfW = spec.width / 2;
  const wallHalfX = halfL - ARCADE_INSET;
  const wallHalfY = halfW - ARCADE_INSET;
  const innerHalfX = wallHalfX - spec.wallThickness;
  const innerHalfY = wallHalfY - spec.wallThickness;
  const cavityBottom = spec.baseZ + spec.floorThickness;
  const cavityTop = spec.topZ - spec.ceilingThickness;

  const longCentres = archCentres(spec.archLong, spec.longSpacing);
  const shortCentres = archCentres(spec.archShort, spec.shortSpacing);
  const longPiers = pierCentres(spec.archLong, spec.longSpacing);
  const shortPiers = pierCentres(spec.archShort, spec.shortSpacing);

  const longArch = gothicArchPolygon(spec.longArch, spec.baseZ + spec.longArch.bottomRise);
  const shortArch = gothicArchPolygon(spec.shortArch, spec.baseZ + spec.shortArch.bottomRise);
  if (longArch.apexZ >= cavityTop || shortArch.apexZ >= cavityTop) {
    throw new Error(`${spec.name}: Gothic arch apex rises into the ceiling slab`);
  }
  if (
    spec.baseZ + spec.longArch.bottomRise <= cavityBottom ||
    spec.baseZ + spec.shortArch.bottomRise <= cavityBottom
  ) {
    throw new Error(`${spec.name}: Gothic arch sill drops into the floor slab`);
  }

  const cutDepthY = spec.wallThickness / 2 + 0.22;
  const cutDepthX = spec.wallThickness / 2 + 0.22;
  const wallMidY = wallHalfY - spec.wallThickness / 2;
  const wallMidX = wallHalfX - spec.wallThickness / 2;

  const shell = [
    `(${slab(2 * wallHalfX, 2 * wallHalfY, 0, 0, spec.baseZ, spec.topZ)})`,
    ` | cut(${slab(2 * innerHalfX, 2 * innerHalfY, 0, 0, cavityBottom, cavityTop)})`,
    ` | cut(${archCutterY(longArch.points, cutDepthY)}, at=[${longCentres
      .flatMap((x) => [`(${fmt(x)}, ${fmt(wallMidY)}, 0)`, `(${fmt(x)}, ${fmt(-wallMidY)}, 0)`])
      .join(", ")}])`,
    ` | cut(${archCutterX(shortArch.points, cutDepthX)}, at=[${shortCentres
      .flatMap((y) => [`(${fmt(wallMidX)}, ${fmt(y)}, 0)`, `(${fmt(-wallMidX)}, ${fmt(y)}, 0)`])
      .join(", ")}])`,
  ].join("");

  const corniceBottom = spec.topZ - spec.corniceHeight;
  const bandBottom = corniceBottom - spec.bandHeight;
  const pilasterDepth = ARCADE_INSET + 0.06;
  const pilasterTop = corniceBottom + 0.02;
  const pilasterHeight = pilasterTop - spec.baseZ;
  const pilasterMidZ = (spec.baseZ + pilasterTop) / 2;

  const pilasters: string[] = [];
  for (const x of longPiers) {
    for (const sign of [1, -1]) {
      pilasters.push(
        boxAt(
          [spec.pierWidth, pilasterDepth, pilasterHeight],
          [x, sign * (halfW - pilasterDepth / 2), pilasterMidZ],
        ),
      );
    }
  }
  for (const y of shortPiers) {
    for (const sign of [1, -1]) {
      pilasters.push(
        boxAt(
          [pilasterDepth, spec.pierWidth, pilasterHeight],
          [sign * (halfL - pilasterDepth / 2), y, pilasterMidZ],
        ),
      );
    }
  }
  const piers = CORNER_SIGNS.map(([sx, sy]) =>
    slab(
      spec.cornerPier,
      spec.cornerPier,
      sx * (halfL - spec.cornerPier / 2),
      sy * (halfW - spec.cornerPier / 2),
      spec.baseZ,
      pilasterTop,
    ),
  );

  // Transverse vault ribs under the ceiling mark the three vaulted bays.
  const ribs = longPiers.map((x) =>
    slab(
      spec.ribWidth,
      2 * innerHalfY + 0.1,
      x,
      0,
      cavityTop - 0.14,
      cavityTop + 0.02,
    ),
  );

  return {
    name: spec.name,
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "lime_plaster",
        comment:
          `${spec.length} x ${spec.width} m pointed-arch arcade shell: hollow vaulted hall, ` +
          `${spec.archLong * 2 + spec.archShort * 2} Gothic portals, pilasters, corner piers, ` +
          "vault ribs and moulded cornice.",
        members: [
          shell,
          slab(spec.length, spec.width, 0, 0, corniceBottom, spec.topZ),
          slab(
            spec.length - 0.08,
            spec.width - 0.08,
            0,
            0,
            bandBottom,
            corniceBottom + WELD,
          ),
          ...pilasters,
          ...piers,
          ...ribs,
        ],
      },
    ],
  };
}

/** First-storey 10-arch Gothic pointed-vault arcade (6.28 x 4.54 x 3.00 m). */
export function tier1ArcadePart(d: ThapRuaDimensions): ThapRuaPart {
  return arcadePart({
    name: "tier1Arcade",
    length: d.tier1.length,
    width: d.tier1.width,
    height: d.tier1.height,
    baseZ: d.tier1.baseZ,
    topZ: d.tier1.topZ,
    archLong: d.tier1.archLong,
    archShort: d.tier1.archShort,
    longSpacing: 1.7,
    shortSpacing: 1.7,
    wallThickness: 0.34,
    floorThickness: 0.1,
    ceilingThickness: 0.26,
    corniceHeight: 0.18,
    bandHeight: 0.08,
    longArch: { width: 1.1, centerOffset: 0.38, bottomRise: 0.18, springHeight: 1.47 },
    shortArch: { width: 1.0, centerOffset: 0.34, bottomRise: 0.18, springHeight: 1.47 },
    pierWidth: 0.36,
    cornerPier: 0.5,
    ribWidth: 0.14,
  });
}

/** Second-storey 10-arch Gothic pointed-vault arcade (4.80 x 3.64 x 2.35 m). */
export function tier2ArcadePart(d: ThapRuaDimensions): ThapRuaPart {
  return arcadePart({
    name: "tier2Arcade",
    length: d.tier2.length,
    width: d.tier2.width,
    height: d.tier2.height,
    baseZ: d.tier2.baseZ,
    topZ: d.tier2.topZ,
    archLong: d.tier2.archLong,
    archShort: d.tier2.archShort,
    longSpacing: 1.3,
    shortSpacing: 1.24,
    wallThickness: 0.28,
    floorThickness: 0.08,
    ceilingThickness: 0.22,
    corniceHeight: 0.15,
    bandHeight: 0.07,
    longArch: { width: 0.86, centerOffset: 0.3, bottomRise: 0.16, springHeight: 1.05 },
    shortArch: { width: 0.8, centerOffset: 0.28, bottomRise: 0.16, springHeight: 1.05 },
    pierWidth: 0.3,
    cornerPier: 0.42,
    ribWidth: 0.12,
  });
}

/** First-storey terrace parapet: pierced brick-and-plaster balustrade with corner pedestals. */
export function tier1BalustradePart(d: ThapRuaDimensions): ThapRuaPart {
  const halfL = d.tier1.length / 2;
  const halfW = d.tier1.width / 2;
  const baseZ = d.tier1.topZ;
  const railTop = baseZ + d.tier1.parapetHeight;
  const thickness = 0.2;
  const pedestal = 0.42;
  const pedestalRise = 0.08;
  const slotZ = (baseZ + railTop) / 2;
  const slotHeight = 0.2;
  const longSlots = [-2.0, -1.5, -1.0, -0.5, 0, 0.5, 1.0, 1.5, 2.0];
  const shortSlots = [-1.5, -1.0, -0.5, 0, 0.5, 1.0, 1.5];
  const wallY = halfW - thickness / 2;
  const wallX = halfL - thickness / 2;
  const slotCutY = boxAt([0.16, thickness + 0.1, slotHeight], [0, 0, slotZ]);
  const slotCutX = boxAt([thickness + 0.1, 0.16, slotHeight], [0, 0, slotZ]);
  const body = [
    `(${slab(d.tier1.length, thickness, 0, wallY, baseZ, railTop)})`,
    ` | add(${slab(d.tier1.length, thickness, 0, -wallY, baseZ, railTop)})`,
    ` | add(${slab(thickness, d.tier1.width, wallX, 0, baseZ, railTop)})`,
    ` | add(${slab(thickness, d.tier1.width, -wallX, 0, baseZ, railTop)})`,
    ` | cut(${slotCutY}, at=[${longSlots
      .flatMap((x) => [`(${fmt(x)}, ${fmt(wallY)}, 0)`, `(${fmt(x)}, ${fmt(-wallY)}, 0)`])
      .join(", ")}])`,
    ` | cut(${slotCutX}, at=[${shortSlots
      .flatMap((y) => [`(${fmt(wallX)}, ${fmt(y)}, 0)`, `(${fmt(-wallX)}, ${fmt(y)}, 0)`])
      .join(", ")}])`,
  ].join("");
  const pedestals = CORNER_SIGNS.map(([sx, sy]) =>
    slab(
      pedestal,
      pedestal,
      sx * (halfL - pedestal / 2),
      sy * (halfW - pedestal / 2),
      baseZ,
      railTop + pedestalRise,
    ),
  );
  return {
    name: "tier1Balustrade",
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "brick_tread",
        comment:
          "Pierced brick-and-plaster parapet with four square corner pedestals around the first terrace.",
        members: [body, ...pedestals],
      },
    ],
  };
}

/** Second-storey terrace: pierced vertical-slat balustrade with corner pedestals. */
export function tier2BalustradePart(d: ThapRuaDimensions): ThapRuaPart {
  const halfL = d.tier2.length / 2;
  const halfW = d.tier2.width / 2;
  const baseZ = d.tier2.topZ;
  const railTop = baseZ + d.tier2.parapetHeight;
  const thickness = 0.16;
  const railHeight = 0.07;
  const pedestal = 0.36;
  const pedestalRise = 0.06;
  const wallY = halfW - thickness / 2;
  const wallX = halfL - thickness / 2;
  const bottomRailZ = baseZ + railHeight / 2;
  const topRailZ = railTop - railHeight / 2;
  const rails = [
    boxAt([d.tier2.length, thickness, railHeight], [0, wallY, bottomRailZ]),
    boxAt([d.tier2.length, thickness, railHeight], [0, -wallY, bottomRailZ]),
    boxAt([thickness, d.tier2.width, railHeight], [wallX, 0, bottomRailZ]),
    boxAt([thickness, d.tier2.width, railHeight], [-wallX, 0, bottomRailZ]),
    boxAt([d.tier2.length, thickness, railHeight], [0, wallY, topRailZ]),
    boxAt([d.tier2.length, thickness, railHeight], [0, -wallY, topRailZ]),
    boxAt([thickness, d.tier2.width, railHeight], [wallX, 0, topRailZ]),
    boxAt([thickness, d.tier2.width, railHeight], [-wallX, 0, topRailZ]),
  ];
  const pedestals = CORNER_SIGNS.map(([sx, sy]) =>
    slab(
      pedestal,
      pedestal,
      sx * (halfL - pedestal / 2),
      sy * (halfW - pedestal / 2),
      baseZ,
      railTop + pedestalRise,
    ),
  );
  const slatBottom = baseZ + railHeight - WELD * 2;
  const slatTop = railTop - railHeight + WELD * 2;
  const slatHeight = slatTop - slatBottom;
  const slatMidZ = (slatBottom + slatTop) / 2;
  const longSlats = Array.from({ length: 17 }, (_, index) => -1.92 + index * 0.24);
  const shortSlats = Array.from({ length: 12 }, (_, index) => -1.32 + index * 0.24);
  const slats = [
    ...longSlats.flatMap((x) => [
      boxAt([0.07, 0.1, slatHeight], [x, wallY, slatMidZ]),
      boxAt([0.07, 0.1, slatHeight], [x, -wallY, slatMidZ]),
    ]),
    ...shortSlats.flatMap((y) => [
      boxAt([0.1, 0.07, slatHeight], [wallX, y, slatMidZ]),
      boxAt([0.1, 0.07, slatHeight], [-wallX, y, slatMidZ]),
    ]),
  ];
  return {
    name: "tier2Balustrade",
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "lime_plaster",
        comment:
          "Pierced vertical-slat balustrade with top and bottom rails and four square corner pedestals.",
        members: [...rails, ...pedestals, ...slats],
      },
    ],
  };
}
