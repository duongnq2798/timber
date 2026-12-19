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

/** Pointed-arch opening pinned to an exact apex datum (metres). */
export type ArchTarget = {
  width: number;
  /** Circular-arc rise from the springing line to the apex (metres). */
  rise: number;
  /** Sill height above the storey base (metres). */
  bottomRise: number;
  /** Absolute apex datum (metres). */
  apexZ: number;
};

/** Floor, ceiling and wall thicknesses of the two arcaded storeys (metres). */
export const TIER1_WALL_THICKNESS = 0.3;
export const TIER1_FLOOR_THICKNESS = 0.08;
export const TIER1_CEILING_THICKNESS = 0.2;
export const TIER2_WALL_THICKNESS = 0.26;
export const TIER2_FLOOR_THICKNESS = 0.08;
export const TIER2_CEILING_THICKNESS = 0.2;

/** Parapet pedestal rise above the rail on the first terrace (metres). */
export const TIER1_PEDESTAL_RISE = 0.08;
/** Parapet pedestal rise above the rail on the second terrace (metres). */
export const TIER2_PEDESTAL_RISE = 0.06;

/**
 * Arch centre spacings and aperture widths read from the tr-front / tr-side
 * photos, each face sized against its own facade span:
 * tier1 long 1.30/0.74 on 2.04 pitch (0.206/0.117/0.326 of 6.28 m),
 * tier1 short 0.87 on 2.02 pitch (0.19 of 4.54 m),
 * tier2 long 1.05/0.61 on 1.87 pitch (0.182/0.106/0.326 of 5.74 m),
 * tier2 short 0.65 on 1.84 pitch (0.16 of 4.04 m).
 * The crowns are rounder than the earlier equilateral-ish profile.
 */
export const TIER1_LONG_SPACING = 2.04;
export const TIER1_SHORT_SPACING = 2.02;
export const TIER2_LONG_SPACING = 1.87;
export const TIER2_SHORT_SPACING = 1.84;
export const TIER1_CENTRAL_ARCH: ArchTarget = {
  width: 1.3,
  rise: 0.77,
  bottomRise: 0.1,
  apexZ: 2.7,
};
export const TIER1_SIDE_ARCH: ArchTarget = {
  width: 0.74,
  rise: 0.65,
  bottomRise: 0.1,
  apexZ: 2.7,
};
export const TIER1_SHORT_ARCH: ArchTarget = {
  width: 0.87,
  rise: 0.65,
  bottomRise: 0.1,
  apexZ: 2.7,
};
export const TIER2_CENTRAL_ARCH: ArchTarget = {
  width: 1.05,
  rise: 0.64,
  bottomRise: 0.1,
  apexZ: 4.88,
};
export const TIER2_SIDE_ARCH: ArchTarget = {
  width: 0.61,
  rise: 0.58,
  bottomRise: 0.1,
  apexZ: 4.88,
};
export const TIER2_SHORT_ARCH: ArchTarget = {
  width: 0.65,
  rise: 0.58,
  bottomRise: 0.1,
  apexZ: 4.88,
};

/** Layered archivolt panel and frame surrounding every arch on the outer wall face. */
type ArchFrameSpec = {
  /** Depth of the shallow rectangular bay recessed into the wall face. */
  bayDepth: number;
  /** Shadow reveal between the bay edge and the raised rectangular frame. */
  reveal: number;
  /** Half-width of the raised spandrel panel beyond the arch opening. */
  panelMargin: number;
  /** Width of the stepped rectangular frame ringing the panel. */
  frameWidth: number;
  /** Projection of the spandrel panel beyond the wall face. */
  panelProject: number;
  /** Projection of the frame beyond the wall face (proud of the panel). */
  frameProject: number;
  /** Panel bottom above the storey base. */
  panelFoot: number;
  /** Panel top above the arch apex. */
  panelHead: number;
  /** Clearance of the panel arch hole around the opening polygon. */
  holeReveal: number;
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
  friezeHeight: number;
  stepHeight: number;
  topCorniceHeight: number;
  longCentral: ArchTarget;
  longSide: ArchTarget;
  shortArch: ArchTarget;
  pierWidth: number;
  cornerPier: number;
  cornerQuoinPitch: number;
  ribWidth: number;
  archFrame: ArchFrameSpec;
  /** Thickness of the interior partition walls dividing the hall into bays. */
  partitionThickness: number;
  /** Portal opening width as a fraction of the aligned exterior opening. */
  partitionPortalScale: number;
  /** Portal apex height above the hall floor (metres). */
  partitionPortalHeight: number;
};

/** Centres of n evenly spaced openings symmetric about zero. */
function archCentres(count: number, spacing: number): number[] {
  return Array.from({ length: count }, (_, index) => (index - (count - 1) / 2) * spacing);
}

/**
 * Centres of the piers standing between adjacent arches, taken midway between
 * the facing opening edges so a wider central arch keeps its flanking piers
 * evenly spaced in the masonry (and still mirror-symmetric about zero).
 */
function pierCentresBetweenOpenings(centres: number[], halfWidths: number[]): number[] {
  return centres.slice(0, -1).map((centre, index) => {
    const rightEdge = centre + (halfWidths[index] ?? 0);
    const nextLeft = (centres[index + 1] ?? centre) - (halfWidths[index + 1] ?? 0);
    return (rightEdge + nextLeft) / 2;
  });
}

/** Long-face pier axes matching the arcade's opening widths. */
function longPierPositions(
  archLong: number,
  spacing: number,
  central: ArchTarget,
  side: ArchTarget,
): number[] {
  const centres = archCentres(archLong, spacing);
  const middle = (archLong - 1) / 2;
  const halfWidths = centres.map((_, index) => {
    const target = archLong % 2 === 1 && index === middle ? central : side;
    return target.width / 2;
  });
  return pierCentresBetweenOpenings(centres, halfWidths);
}

/**
 * Solve a pointed arch whose circular arcs rise `target.rise` above the
 * springing line and whose apex lands exactly on `target.apexZ`.
 */
export function archSpecFor(target: ArchTarget, baseZ: number): ArchSpec {
  const halfWidth = target.width / 2;
  const centerOffset = (target.rise ** 2 - halfWidth ** 2) / target.width;
  if (centerOffset <= 0) {
    throw new Error(
      `pointed arch ${target.width} m wide cannot rise ${target.rise} m from its springing line`,
    );
  }
  const radius = centerOffset + halfWidth;
  const rise = Math.sqrt(radius * radius - centerOffset * centerOffset);
  const springHeight = target.apexZ - baseZ - target.bottomRise - rise;
  if (springHeight <= 0) {
    throw new Error(
      `pointed arch apex ${target.apexZ} m leaves no springing height above ${baseZ} m`,
    );
  }
  return { width: target.width, centerOffset, bottomRise: target.bottomRise, springHeight };
}

/**
 * Pointed-arch outline in the (horizontal, vertical) plane: a rectangle up to
 * the springing line and two intersecting circular arcs meeting at a crisp apex.
 */
function archOutline(
  halfWidth: number,
  rise: number,
  bottomZ: number,
  springZ: number,
  steps: number,
): [number, number][] {
  const centerOffset = (rise * rise - halfWidth * halfWidth) / (2 * halfWidth);
  if (centerOffset <= 0) {
    throw new Error(
      `pointed arch ${2 * halfWidth} m wide cannot rise ${rise} m from its springing line`,
    );
  }
  const radius = centerOffset + halfWidth;
  const points: [number, number][] = [
    [-halfWidth, bottomZ],
    [-halfWidth, springZ],
  ];
  // Left arc: centred at (+c, springZ), sweeping from the left springer to the apex.
  const leftApex = Math.atan2(rise, -centerOffset);
  for (let i = 1; i <= steps; i += 1) {
    const theta = Math.PI + (leftApex - Math.PI) * (i / steps);
    points.push([centerOffset + radius * Math.cos(theta), springZ + radius * Math.sin(theta)]);
  }
  // Right arc: centred at (-c, springZ), sweeping from the apex down to the right springer.
  const rightApex = Math.atan2(rise, centerOffset);
  for (let i = 1; i <= steps; i += 1) {
    const theta = rightApex * (1 - i / steps);
    points.push([-centerOffset + radius * Math.cos(theta), springZ + radius * Math.sin(theta)]);
  }
  points.push([halfWidth, bottomZ]);
  return points;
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
  const centerOffset = spec.centerOffset;
  const radius = centerOffset + halfWidth;
  const rise = Math.sqrt(radius * radius - centerOffset * centerOffset);
  const springZ = bottomZ + spec.springHeight;
  const points = archOutline(halfWidth, rise, bottomZ, springZ, 10);
  return { points, apexZ: springZ + rise };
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

/** Rectangular outline in the (horizontal, vertical) plane. */
function rectOutline(
  halfWidth: number,
  z0: number,
  z1: number,
): [number, number][] {
  return [
    [-halfWidth, z0],
    [halfWidth, z0],
    [halfWidth, z1],
    [-halfWidth, z1],
  ];
}

/**
 * Extrude a (horizontal, vertical) polygon with inner openings across the
 * ±Y wall faces between world y0 and y1, centred at x = cx.
 */
function prismY(
  outer: readonly [number, number][],
  holes: readonly (readonly [number, number][])[],
  cx: number,
  y0: number,
  y1: number,
): string {
  // rot(90, 0, 0) maps extrude z to world -y, so world [y0, y1] needs e in [-y1, -y0].
  const holeList = holes.map((hole) => polygonLiteral(hole)).join(", ");
  return (
    `extrude2d(${polygonLiteral(outer)}, ${fmt(-y1)}, ${fmt(-y0)}, holes=[${holeList}])` +
    ` | rot(90, 0, 0) | move(${fmt(cx)}, 0, 0)`
  );
}

/**
 * Extrude a (horizontal, vertical) polygon with inner openings across the
 * ±X wall faces between world x0 and x1, centred at y = cy.
 */
function prismX(
  outer: readonly [number, number][],
  holes: readonly (readonly [number, number][])[],
  cy: number,
  x0: number,
  x1: number,
): string {
  const holeList = holes.map((hole) => polygonLiteral(hole)).join(", ");
  return (
    `extrude2d(${polygonLiteral(outer)}, ${fmt(x0)}, ${fmt(x1)}, holes=[${holeList}])` +
    ` | rot(90, 0, 0) | rot(0, 0, 90) | move(0, ${fmt(cy)}, 0)`
  );
}

/** World-coordinate range on a ±Y face: `back` behind the face, `front` proud of it. */
function faceYRange(sign: number, faceY: number, back: number, front: number): [number, number] {
  return sign > 0 ? [faceY - back, faceY + front] : [-(faceY + front), -(faceY - back)];
}

/** World-coordinate range on a ±X face: `back` behind the face, `front` proud of it. */
function faceXRange(sign: number, faceX: number, back: number, front: number): [number, number] {
  return sign > 0 ? [faceX - back, faceX + front] : [-(faceX + front), -(faceX - back)];
}

type PlacedArch = {
  centre: number;
  target: ArchTarget;
  points: [number, number][];
  apexZ: number;
  springZ: number;
  halfWidth: number;
  rise: number;
};

function placedArches(
  centres: number[],
  sideTarget: ArchTarget,
  centralTarget: ArchTarget | null,
  baseZ: number,
  label: string,
): PlacedArch[] {
  const middle = (centres.length - 1) / 2;
  return centres.map((centre, index) => {
    const target = centralTarget !== null && index === middle ? centralTarget : sideTarget;
    const spec = archSpecFor(target, baseZ);
    const bottomZ = baseZ + target.bottomRise;
    const arch = gothicArchPolygon(spec, bottomZ);
    if (Math.abs(arch.apexZ - target.apexZ) > 1e-9) {
      throw new Error(`${label}: arch apex drifted from ${target.apexZ} m to ${arch.apexZ} m`);
    }
    const halfWidth = spec.width / 2;
    const radius = spec.centerOffset + halfWidth;
    const rise = Math.sqrt(radius * radius - spec.centerOffset * spec.centerOffset);
    return {
      centre,
      target,
      points: arch.points,
      apexZ: arch.apexZ,
      springZ: bottomZ + spec.springHeight,
      halfWidth,
      rise,
    };
  });
}

/** Polygon resolution for the archivolt panel hole and its clearance reveal. */
const ARCH_FRAME_STEPS = 4;
/** Overlap of raised mouldings behind the recessed bay floor into the wall core. */
const FRAME_EMBED = 0.02;
/** Extra embed of the outer frame so its hidden back face never shares a plane with the panel. */
const FRAME_EMBED_EXTRA = 0.01;
/** Overlap of a rectangular frame ring over the panel border (metres). */
const FRAME_OVERLAP = 0.005;
/** Depth a pilaster or band bites into the masonry wall face (metres). */
const MASONRY_EMBED = 0.05;
/** Depth the continuous base course bites into the wall face (metres). */
const BAND_EMBED = 0.04;

/** One arcaded storey: hollow vaulted hall, 10 Gothic portals, layered mouldings and cornice. */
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

  const longArches = placedArches(
    longCentres,
    spec.longSide,
    spec.archLong % 2 === 1 ? spec.longCentral : null,
    spec.baseZ,
    `${spec.name} long`,
  );
  const shortArches = placedArches(
    shortCentres,
    spec.shortArch,
    null,
    spec.baseZ,
    `${spec.name} short`,
  );
  const longPiers = pierCentresBetweenOpenings(
    longArches.map((arch) => arch.centre),
    longArches.map((arch) => arch.halfWidth),
  );
  const shortPiers = pierCentresBetweenOpenings(
    shortArches.map((arch) => arch.centre),
    shortArches.map((arch) => arch.halfWidth),
  );
  // Rounder central crowns spring lower than the flanking arches, so each wall
  // face carries its own mean impost datum (still mirror-symmetric about zero).
  const meanSpringZ = (arches: PlacedArch[]): number =>
    arches.reduce((sum, arch) => sum + arch.springZ, 0) / Math.max(1, arches.length);
  const longSpringZ = meanSpringZ(longArches);
  const shortSpringZ = meanSpringZ(shortArches);
  for (const arch of [...longArches, ...shortArches]) {
    if (arch.apexZ >= cavityTop) {
      throw new Error(`${spec.name}: Gothic arch apex rises into the ceiling slab`);
    }
    if (spec.baseZ + arch.target.bottomRise <= cavityBottom) {
      throw new Error(`${spec.name}: Gothic arch sill drops into the floor slab`);
    }
    if (arch.springZ <= spec.baseZ + arch.target.bottomRise) {
      throw new Error(`${spec.name}: Gothic arch leaves no springing height`);
    }
  }

  const frame = spec.archFrame;
  const bayMargin = frame.panelMargin + frame.frameWidth + frame.reveal;
  const bayFoot = frame.panelFoot - frame.frameWidth - frame.reveal;
  const bayHead = frame.panelHead + frame.frameWidth + frame.reveal;
  const bayOverhang = 0.05;

  const cutDepthY = spec.wallThickness / 2 + 0.22;
  const cutDepthX = spec.wallThickness / 2 + 0.22;
  const wallMidY = wallHalfY - spec.wallThickness / 2;
  const wallMidX = wallHalfX - spec.wallThickness / 2;

  const shell = [
    `(${slab(2 * wallHalfX, 2 * wallHalfY, 0, 0, spec.baseZ, spec.topZ)})`,
    ` | cut(${slab(2 * innerHalfX, 2 * innerHalfY, 0, 0, cavityBottom, cavityTop)})`,
    ...longArches.flatMap(({ centre, points }) => [
      ` | cut(${archCutterY(points, cutDepthY)}, at=[(${fmt(centre)}, ${fmt(wallMidY)}, 0), (${fmt(centre)}, ${fmt(-wallMidY)}, 0)])`,
    ]),
    ...shortArches.flatMap(({ centre, points }) => [
      ` | cut(${archCutterX(points, cutDepthX)}, at=[(${fmt(wallMidX)}, ${fmt(centre)}, 0), (${fmt(-wallMidX)}, ${fmt(centre)}, 0)])`,
    ]),
  ].join("");

  // Shallow recessed bays frame each portal; opposite walls take mirrored
  // offsets so the asymmetric cutter stays bilaterally symmetric.
  const bayOffset = (bayOverhang - frame.bayDepth) / 2;
  const bayCuts: string[] = [];
  for (const arch of longArches) {
    const width = arch.target.width + 2 * bayMargin;
    const z0 = spec.baseZ + bayFoot;
    const z1 = arch.apexZ + bayHead;
    const cutter = boxAt(
      [width, frame.bayDepth + bayOverhang, z1 - z0],
      [0, 0, (z0 + z1) / 2],
    );
    bayCuts.push(
      ` | cut(${cutter}, at=[(${fmt(arch.centre)}, ${fmt(wallHalfY + bayOffset)}, 0), (${fmt(arch.centre)}, ${fmt(-wallHalfY - bayOffset)}, 0)])`,
    );
  }
  for (const arch of shortArches) {
    const width = arch.target.width + 2 * bayMargin;
    const z0 = spec.baseZ + bayFoot;
    const z1 = arch.apexZ + bayHead;
    const cutter = boxAt(
      [frame.bayDepth + bayOverhang, width, z1 - z0],
      [0, 0, (z0 + z1) / 2],
    );
    bayCuts.push(
      ` | cut(${cutter}, at=[(${fmt(wallHalfX + bayOffset)}, ${fmt(arch.centre)}, 0), (${fmt(-wallHalfX - bayOffset)}, ${fmt(arch.centre)}, 0)])`,
    );
  }
  const carvedShell = `${shell}${bayCuts.join("")}`;

  // Raised spandrel panel (rectangular outer edge, pointed arch cut-out) plus a
  // proud stepped rectangular frame around it: layered beveled archivolt relief.
  const archMouldings: string[] = [];
  for (const arch of longArches) {
    const bottomZ = spec.baseZ + arch.target.bottomRise;
    const hole = archOutline(
      arch.halfWidth + frame.holeReveal,
      arch.rise + frame.holeReveal,
      bottomZ - frame.holeReveal,
      arch.springZ,
      ARCH_FRAME_STEPS,
    );
    const panelHalf = arch.halfWidth + frame.panelMargin;
    const panelBottom = spec.baseZ + frame.panelFoot;
    const panelTop = arch.apexZ + frame.panelHead;
    const panelOuter = rectOutline(panelHalf, panelBottom, panelTop);
    const frameHalf = panelHalf + frame.frameWidth;
    const frameOuter = rectOutline(
      frameHalf,
      panelBottom - frame.frameWidth,
      panelTop + frame.frameWidth,
    );
    const frameHole = rectOutline(
      panelHalf - FRAME_OVERLAP,
      panelBottom + FRAME_OVERLAP,
      panelTop - FRAME_OVERLAP,
    );
    for (const sign of [1, -1]) {
      const panelY = faceYRange(sign, wallHalfY, frame.bayDepth + FRAME_EMBED, frame.panelProject);
      const frameY = faceYRange(
        sign,
        wallHalfY,
        frame.bayDepth + FRAME_EMBED + FRAME_EMBED_EXTRA,
        frame.frameProject,
      );
      archMouldings.push(
        prismY(panelOuter, [hole], arch.centre, panelY[0], panelY[1]),
        prismY(frameOuter, [frameHole], arch.centre, frameY[0], frameY[1]),
      );
    }
  }
  for (const arch of shortArches) {
    const bottomZ = spec.baseZ + arch.target.bottomRise;
    const hole = archOutline(
      arch.halfWidth + frame.holeReveal,
      arch.rise + frame.holeReveal,
      bottomZ - frame.holeReveal,
      arch.springZ,
      ARCH_FRAME_STEPS,
    );
    const panelHalf = arch.halfWidth + frame.panelMargin;
    const panelBottom = spec.baseZ + frame.panelFoot;
    const panelTop = arch.apexZ + frame.panelHead;
    const panelOuter = rectOutline(panelHalf, panelBottom, panelTop);
    const frameHalf = panelHalf + frame.frameWidth;
    const frameOuter = rectOutline(
      frameHalf,
      panelBottom - frame.frameWidth,
      panelTop + frame.frameWidth,
    );
    const frameHole = rectOutline(
      panelHalf - FRAME_OVERLAP,
      panelBottom + FRAME_OVERLAP,
      panelTop - FRAME_OVERLAP,
    );
    for (const sign of [1, -1]) {
      const panelX = faceXRange(sign, wallHalfX, frame.bayDepth + FRAME_EMBED, frame.panelProject);
      const frameX = faceXRange(
        sign,
        wallHalfX,
        frame.bayDepth + FRAME_EMBED + FRAME_EMBED_EXTRA,
        frame.frameProject,
      );
      archMouldings.push(
        prismX(panelOuter, [hole], arch.centre, panelX[0], panelX[1]),
        prismX(frameOuter, [frameHole], arch.centre, frameX[0], frameX[1]),
      );
    }
  }

  // Stepped base course wrapping the wall foot up to the arch sill, broken at
  // every portal bay so the arch frames stay clear and each opening reads clean.
  const baseSill = spec.baseZ + 0.1;
  const bandIntervals = (
    halfSpan: number,
    bays: { centre: number; half: number }[],
  ): [number, number][] => {
    const gap = 0.006;
    const sorted = [...bays].sort((a, b) => a.centre - b.centre);
    const result: [number, number][] = [];
    let cursor = -halfSpan;
    for (const bay of sorted) {
      const left = bay.centre - bay.half - gap;
      if (left - cursor > 0.04) result.push([cursor, left]);
      cursor = Math.max(cursor, bay.centre + bay.half + gap);
    }
    if (halfSpan - cursor > 0.04) result.push([cursor, halfSpan]);
    return result;
  };
  const longBays = longArches.map((arch) => ({
    centre: arch.centre,
    half: arch.halfWidth + bayMargin,
  }));
  const shortBays = shortArches.map((arch) => ({
    centre: arch.centre,
    half: arch.halfWidth + bayMargin,
  }));
  const longBandSegments = bandIntervals(wallHalfX, longBays);
  const shortBandSegments = bandIntervals(wallHalfY, shortBays);
  const baseBands: string[] = [];
  const addBaseBand = (proj: number, embed: number, z0: number, z1: number): void => {
    const depth = proj + embed;
    for (const sign of [1, -1]) {
      const offset = sign * (wallHalfY + (proj - embed) / 2);
      const xOffset = sign * (wallHalfX + (proj - embed) / 2);
      for (const [a, b] of longBandSegments) {
        baseBands.push(slab(b - a, depth, (a + b) / 2, offset, z0, z1));
      }
      for (const [a, b] of shortBandSegments) {
        baseBands.push(slab(depth, b - a, xOffset, (a + b) / 2, z0, z1));
      }
    }
  };
  addBaseBand(0.06, BAND_EMBED, spec.baseZ, spec.baseZ + 0.06);
  addBaseBand(0.032, BAND_EMBED - 0.01, spec.baseZ + 0.05, baseSill);

  // Stepped projecting cornice: bed bead, frieze, bold step and full-envelope cap.
  const topBottom = spec.topZ - spec.topCorniceHeight;
  const stepBottom = topBottom - spec.stepHeight;
  const friezeBottom = stepBottom - spec.friezeHeight;
  const beadHeight = Math.min(0.02, spec.friezeHeight * 0.4);
  const cornice = [
    slab(
      spec.length - 2 * (ARCADE_INSET - 0.03),
      spec.width - 2 * (ARCADE_INSET - 0.03),
      0,
      0,
      friezeBottom,
      friezeBottom + beadHeight + WELD,
    ),
    slab(
      spec.length - 2 * (ARCADE_INSET - 0.05),
      spec.width - 2 * (ARCADE_INSET - 0.05),
      0,
      0,
      friezeBottom + beadHeight - WELD,
      stepBottom + WELD,
    ),
    slab(
      spec.length - 2 * (ARCADE_INSET - 0.07),
      spec.width - 2 * (ARCADE_INSET - 0.07),
      0,
      0,
      stepBottom - WELD,
      topBottom + WELD,
    ),
    slab(spec.length, spec.width, 0, 0, topBottom, spec.topZ),
  ];

  const pilasterTop = topBottom + WELD;
  // Relief elements on a wall face, `proj` proud of the masonry face and embedded
  // MASONRY_EMBED into it so every moulding welds into the shell.
  const faceBox = (
    longFace: boolean,
    along: number,
    at: number,
    sign: number,
    proj: number,
    z0: number,
    z1: number,
  ): string => {
    const depth = proj + MASONRY_EMBED;
    const offset = (proj - MASONRY_EMBED) / 2;
    return longFace
      ? boxAt(
          [along, depth, z1 - z0],
          [at, sign * (wallHalfY + offset), (z0 + z1) / 2],
        )
      : boxAt(
          [depth, along, z1 - z0],
          [sign * (wallHalfX + offset), at, (z0 + z1) / 2],
        );
  };

  const pierTrim: string[] = [];
  const addPier = (px: number, py: number, longFace: boolean): void => {
    const at = longFace ? px : py;
    const sign = longFace ? Math.sign(py) : Math.sign(px);
    const impostZ = longFace ? longSpringZ : shortSpringZ;
    pierTrim.push(
      // Pilaster core, raised reed panel, stepped base, impost and capital blocks.
      faceBox(longFace, spec.pierWidth, at, sign, 0.034, spec.baseZ, pilasterTop),
      faceBox(
        longFace,
        spec.pierWidth * 0.52,
        at,
        sign,
        0.078,
        spec.baseZ + 0.26,
        topBottom - 0.24,
      ),
      faceBox(longFace, spec.pierWidth + 0.08, at, sign, 0.078, spec.baseZ, spec.baseZ + 0.15),
      faceBox(
        longFace,
        spec.pierWidth + 0.04,
        at,
        sign,
        0.06,
        spec.baseZ + 0.14,
        spec.baseZ + 0.26,
      ),
      faceBox(
        longFace,
        spec.pierWidth + 0.05,
        at,
        sign,
        0.084,
        impostZ - 0.045,
        impostZ + 0.045,
      ),
      faceBox(longFace, spec.pierWidth + 0.04, at, sign, 0.06, topBottom - 0.26, topBottom - 0.15),
      faceBox(
        longFace,
        spec.pierWidth + 0.08,
        at,
        sign,
        0.084,
        topBottom - 0.16,
        pilasterTop,
      ),
    );
  };
  for (const x of longPiers) {
    for (const sign of [1, -1]) {
      addPier(x, sign * (halfW - 0.075), true);
    }
  }
  for (const y of shortPiers) {
    for (const sign of [1, -1]) {
      addPier(sign * (halfL - 0.075), y, false);
    }
  }

  // Quoined corner piers: recessed core, alternating flush and inset corner
  // blocks, stepped base and double cap course. The quoin step is kept shallow
  // (~45% of the old 8 cm projection) so the corner pilasters read sleek and
  // architectural like tr-front.
  const cornerFoot = spec.cornerPier + 0.06;
  const cornerInset = 0.045;
  const cornerOddInset = 0.017;
  const cornerCore = spec.cornerPier - cornerInset;
  const quoinStart = spec.baseZ + 0.28;
  const quoinEnd = topBottom - 0.28;
  const quoinCount = Math.max(
    1,
    Math.floor((quoinEnd - quoinStart) / spec.cornerQuoinPitch),
  );
  const quoinHeight = spec.cornerQuoinPitch - 0.04;
  const piers = CORNER_SIGNS.flatMap(([sx, sy]) => {
    const members = [
      slab(
        cornerCore,
        cornerCore,
        sx * (halfL - cornerInset - cornerCore / 2),
        sy * (halfW - cornerInset - cornerCore / 2),
        spec.baseZ,
        pilasterTop,
      ),
      slab(
        cornerFoot,
        cornerFoot,
        sx * (halfL - cornerFoot / 2),
        sy * (halfW - cornerFoot / 2),
        spec.baseZ,
        spec.baseZ + 0.15,
      ),
      slab(
        spec.cornerPier + 0.02,
        spec.cornerPier + 0.02,
        sx * (halfL - (spec.cornerPier + 0.02) / 2),
        sy * (halfW - (spec.cornerPier + 0.02) / 2),
        spec.baseZ + 0.14,
        spec.baseZ + 0.26,
      ),
      slab(
        spec.cornerPier + 0.02,
        spec.cornerPier + 0.02,
        sx * (halfL - (spec.cornerPier + 0.02) / 2),
        sy * (halfW - (spec.cornerPier + 0.02) / 2),
        topBottom - 0.26,
        topBottom - 0.15,
      ),
      slab(
        cornerFoot,
        cornerFoot,
        sx * (halfL - cornerFoot / 2),
        sy * (halfW - cornerFoot / 2),
        topBottom - 0.16,
        pilasterTop,
      ),
    ];
    for (let i = 0; i < quoinCount; i += 1) {
      const z0 = quoinStart + i * spec.cornerQuoinPitch;
      const z1 = z0 + quoinHeight;
      const even = i % 2 === 0;
      const size = even ? spec.cornerPier : spec.cornerPier - 0.04;
      const inset = even ? 0 : cornerOddInset;
      members.push(
        slab(
          size,
          size,
          sx * (halfL - inset - size / 2),
          sy * (halfW - inset - size / 2),
          z0,
          z1,
        ),
      );
    }
    return members;
  });

  // Transverse vault ribs under the ceiling mark the vaulted bays.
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

  // Interior partition walls between the bays, each pierced by pointed
  // communicating portals aligned with the exterior openings: a longitudinal
  // spine on y = 0 and transverse cross walls on the long pier axes. They
  // overlap the shell walls, floor and ceiling so the hall reads as a chain of
  // shadowed cells instead of a see-through tunnel.
  const partitionT = spec.partitionThickness;
  const portalApex = cavityBottom + spec.partitionPortalHeight;
  const portalBottom = cavityBottom - 0.005;
  if (portalApex >= cavityTop - 0.05) {
    throw new Error(`${spec.name}: interior portal rises into the ceiling slab`);
  }
  const portalHole = (exterior: PlacedArch): [number, number][] => {
    const halfWidth = exterior.halfWidth * spec.partitionPortalScale;
    const rise = 1.6 * halfWidth;
    return archOutline(halfWidth, rise, portalBottom, portalApex - rise, 4).map(
      ([u, z]) => [u + exterior.centre, z],
    );
  };
  const wallBottom = cavityBottom - WELD;
  const wallTop = cavityTop + WELD;
  const partitionEmbed = 0.02;
  const partitions = [
    prismY(
      rectOutline(innerHalfX + partitionEmbed, wallBottom, wallTop),
      longArches.map(portalHole),
      0,
      -partitionT / 2,
      partitionT / 2,
    ),
    ...longPiers.map((x) =>
      prismX(
        rectOutline(innerHalfY + partitionEmbed, wallBottom, wallTop),
        shortArches.map(portalHole),
        0,
        x - partitionT / 2,
        x + partitionT / 2,
      ),
    ),
  ];

  return {
    name: spec.name,
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "lime_plaster",
        comment:
          `${spec.length} x ${spec.width} m pointed-arch arcade shell: hollow vaulted hall, ` +
          `${spec.archLong * 2 + spec.archShort * 2} Gothic portals with a wider central arch, ` +
          "recessed bays with layered raised spandrel panels and stepped frames, continuous " +
          "stepped base course, pilasters with reed panels, impost and capital blocks, quoined " +
          "corner piers, stepped projecting cornice, vault ribs and interior partition walls " +
          "with pointed communicating portals.",
        members: [
          carvedShell,
          ...archMouldings,
          ...baseBands,
          ...cornice,
          ...pierTrim,
          ...piers,
          ...ribs,
          ...partitions,
        ],
      },
    ],
  };
}

/** First-storey 10-arch Gothic pointed-vault arcade (6.28 x 4.54 x 2.20 m). */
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
    longSpacing: TIER1_LONG_SPACING,
    shortSpacing: TIER1_SHORT_SPACING,
    wallThickness: TIER1_WALL_THICKNESS,
    floorThickness: TIER1_FLOOR_THICKNESS,
    ceilingThickness: TIER1_CEILING_THICKNESS,
    friezeHeight: 0.05,
    stepHeight: 0.06,
    topCorniceHeight: 0.09,
    longCentral: TIER1_CENTRAL_ARCH,
    longSide: TIER1_SIDE_ARCH,
    shortArch: TIER1_SHORT_ARCH,
    pierWidth: 0.36,
    cornerPier: 0.5,
    cornerQuoinPitch: 0.3,
    ribWidth: 0.14,
    partitionThickness: 0.16,
    partitionPortalScale: 0.65,
    partitionPortalHeight: 1.42,
    archFrame: {
      bayDepth: 0.05,
      reveal: 0.022,
      panelMargin: 0.07,
      frameWidth: 0.04,
      panelProject: 0.03,
      frameProject: 0.055,
      panelFoot: 0.075,
      panelHead: 0.025,
      holeReveal: 0.012,
    },
  });
}

/** Second-storey 10-arch Gothic pointed-vault arcade (4.80 x 3.64 x 2.16 m). */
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
    longSpacing: TIER2_LONG_SPACING,
    shortSpacing: TIER2_SHORT_SPACING,
    wallThickness: TIER2_WALL_THICKNESS,
    floorThickness: TIER2_FLOOR_THICKNESS,
    ceilingThickness: TIER2_CEILING_THICKNESS,
    friezeHeight: 0.05,
    stepHeight: 0.055,
    topCorniceHeight: 0.08,
    longCentral: TIER2_CENTRAL_ARCH,
    longSide: TIER2_SIDE_ARCH,
    shortArch: TIER2_SHORT_ARCH,
    pierWidth: 0.3,
    cornerPier: 0.42,
    cornerQuoinPitch: 0.26,
    ribWidth: 0.12,
    partitionThickness: 0.14,
    partitionPortalScale: 0.65,
    partitionPortalHeight: 1.38,
    archFrame: {
      bayDepth: 0.045,
      reveal: 0.02,
      panelMargin: 0.06,
      frameWidth: 0.035,
      panelProject: 0.028,
      frameProject: 0.05,
      panelFoot: 0.075,
      panelHead: 0.022,
      holeReveal: 0.012,
    },
  });
}

/** Perimeter band ring: outer faces flush with the parapet envelope at `inset` from the edge. */
function parapetBand(
  halfL: number,
  halfW: number,
  depth: number,
  inset: number,
  z0: number,
  z1: number,
): string[] {
  const longSpan = 2 * (halfL - inset);
  const shortSpan = 2 * (halfW - inset);
  const yCentre = halfW - inset - depth / 2;
  const xCentre = halfL - inset - depth / 2;
  return [
    slab(longSpan, depth, 0, yCentre, z0, z1),
    slab(longSpan, depth, 0, -yCentre, z0, z1),
    slab(depth, shortSpan, xCentre, 0, z0, z1),
    slab(depth, shortSpan, -xCentre, 0, z0, z1),
  ];
}

/**
 * First-storey terrace parapet: weathered grey lime-plaster panels recessed
 * inside moulded plaster frames, base course, cap and stepped square posts
 * with small bud caps at the corners.
 */
export function tier1BalustradePart(d: ThapRuaDimensions): ThapRuaPart {
  const halfL = d.tier1.length / 2;
  const halfW = d.tier1.width / 2;
  const baseZ = d.tier1.topZ;
  const railTop = baseZ + d.tier1.parapetHeight;
  const pedestalTop = railTop + TIER1_PEDESTAL_RISE;
  const thickness = 0.2;
  const panelThickness = 0.1;
  const postShaft = 0.26;
  const postCap = 0.3;
  const postCrown = 0.22;
  // Slimmed inward so the tier2 facade setback (0.27 x 0.25 m) keeps a clean
  // 0.05-0.07 m air gap between this parapet and the second-storey arcade.
  const cornerCentre = 0.1;
  const cornerCap = 0.2;
  const cornerShaft = 0.18;
  const cornerCrown = 0.14;

  // Bottom course, recessed lower rail, plaster panel, recessed upper rail and
  // projecting cap course. Every course starts at or overlaps the terrace datum.
  const rails = [
    ...parapetBand(halfL, halfW, 0.2, 0, baseZ, baseZ + 0.055),
    ...parapetBand(halfL, halfW, 0.15, 0.02, baseZ + 0.05, baseZ + 0.1),
    ...parapetBand(halfL, halfW, 0.15, 0.02, railTop - 0.1, railTop - 0.035),
    ...parapetBand(halfL, halfW, 0.2, 0, railTop - 0.04, railTop),
  ];

  const panelZ0 = baseZ + 0.09;
  const panelZ1 = railTop - 0.09;
  const panels = parapetBand(halfL, halfW, panelThickness, 0.06, panelZ0, panelZ1);
  // Shallow raised plaster frame strips ringing each recessed panel.
  const frameInset = 0.045;
  const frameDepth = 0.035;
  const frameZ0 = panelZ0 - 0.012;
  const frameZ1 = panelZ1 + 0.012;
  const frames = [
    ...parapetBand(halfL, halfW, frameDepth, frameInset, frameZ0, frameZ0 + 0.022),
    ...parapetBand(halfL, halfW, frameDepth, frameInset, frameZ1 - 0.022, frameZ1),
  ];

  // Post boxes: outer face flush or inset from the parapet envelope, `depth`
  // measured inward from that face.
  const postFace = (
    px: number,
    py: number,
    longFace: boolean,
    width: number,
    depth: number,
    inset: number,
    z0: number,
    z1: number,
  ): string => {
    const half = longFace ? halfW : halfL;
    const sign = longFace ? Math.sign(py) : Math.sign(px);
    const centre = sign * (half - inset - depth / 2);
    return longFace
      ? boxAt([width, depth, z1 - z0], [px, centre, (z0 + z1) / 2])
      : boxAt([depth, width, z1 - z0], [centre, py, (z0 + z1) / 2]);
  };
  const posts: string[] = [];
  const addPost = (
    px: number,
    py: number,
    longFace: boolean,
    along: number,
  ): void => {
    posts.push(
      postFace(px, py, longFace, along + 0.04, 0.2, 0, baseZ, baseZ + 0.07),
      postFace(px, py, longFace, along, 0.14, 0.02, baseZ + 0.06, railTop + 0.02),
      postFace(px, py, longFace, along + 0.04, 0.19, 0, railTop + 0.015, railTop + 0.05),
      postFace(px, py, longFace, along - 0.04, 0.15, 0.02, railTop + 0.045, pedestalTop - 0.025),
      postFace(px, py, longFace, along - 0.06, 0.1, 0.035, pedestalTop - 0.025, pedestalTop),
    );
  };
  for (const [sx, sy] of CORNER_SIGNS) {
    const cx = sx * (halfL - cornerCentre);
    const cy = sy * (halfW - cornerCentre);
    const shaftX = sx * (halfL - 0.02 - cornerShaft / 2);
    const shaftY = sy * (halfW - 0.02 - cornerShaft / 2);
    const budX = sx * (halfL - 0.035 - 0.09 / 2);
    const budY = sy * (halfW - 0.035 - 0.09 / 2);
    posts.push(
      boxAt([cornerCap, cornerCap, 0.07], [cx, cy, baseZ + 0.035]),
      boxAt([cornerShaft, cornerShaft, railTop + 0.02 - (baseZ + 0.06)], [
        shaftX,
        shaftY,
        (baseZ + 0.06 + railTop + 0.02) / 2,
      ]),
      boxAt([cornerCap, cornerCap, 0.035], [cx, cy, railTop + 0.0325]),
      boxAt([cornerCrown, cornerCrown, pedestalTop - 0.028 - (railTop + 0.045)], [
        cx,
        cy,
        (railTop + 0.045 + pedestalTop - 0.028) / 2,
      ]),
      boxAt([0.09, 0.09, 0.028], [budX, budY, pedestalTop - 0.014]),
    );
  }
  const longPostXs = longPierPositions(
    d.tier1.archLong,
    TIER1_LONG_SPACING,
    TIER1_CENTRAL_ARCH,
    TIER1_SIDE_ARCH,
  );
  for (const x of longPostXs) {
    for (const sign of [1, -1]) {
      addPost(x, sign * (halfW - thickness / 2), true, postShaft);
    }
  }
  for (const sign of [1, -1]) {
    addPost(sign * (halfL - thickness / 2), 0, false, postShaft);
  }

  return {
    name: "tier1Balustrade",
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "lime_plaster",
        comment:
          "Weathered grey lime-plaster first-storey terrace parapet: moulded base course, rails, " +
          "recessed plaster panels with raised frame strips, cap course and stepped square posts " +
          "with small bud caps.",
        members: [...rails, ...panels, ...frames, ...posts],
      },
    ],
  };
}

/**
 * Second-storey terrace: dense vertical balusters with moulded rails, base and
 * cap courses and stepped, capped square posts seated on the terrace datum.
 */
export function tier2BalustradePart(d: ThapRuaDimensions): ThapRuaPart {
  const halfL = d.tier2.length / 2;
  const halfW = d.tier2.width / 2;
  const baseZ = d.tier2.topZ;
  const railTop = baseZ + d.tier2.parapetHeight;
  const pedestalTop = railTop + TIER2_PEDESTAL_RISE;
  const thickness = 0.16;
  const wallY = halfW - thickness / 2;
  const wallX = halfL - thickness / 2;
  const postCentre = 0.14;
  const postShaft = 0.22;
  const postCap = 0.28;
  const postCrown = 0.2;

  const rails = [
    ...parapetBand(halfL, halfW, 0.19, 0, baseZ, baseZ + 0.045),
    ...parapetBand(halfL, halfW, 0.14, 0.02, baseZ + 0.04, baseZ + 0.085),
    ...parapetBand(halfL, halfW, 0.14, 0.02, railTop - 0.08, railTop - 0.03),
    ...parapetBand(halfL, halfW, 0.19, 0, railTop - 0.035, railTop),
  ];

  const postFace = (
    px: number,
    py: number,
    longFace: boolean,
    width: number,
    depth: number,
    inset: number,
    z0: number,
    z1: number,
  ): string => {
    const half = longFace ? halfW : halfL;
    const sign = longFace ? Math.sign(py) : Math.sign(px);
    const centre = sign * (half - inset - depth / 2);
    return longFace
      ? boxAt([width, depth, z1 - z0], [px, centre, (z0 + z1) / 2])
      : boxAt([depth, width, z1 - z0], [centre, py, (z0 + z1) / 2]);
  };
  const posts: string[] = [];
  const addPost = (
    px: number,
    py: number,
    longFace: boolean,
    along: number,
  ): void => {
    posts.push(
      postFace(px, py, longFace, along + 0.06, 0.18, 0, baseZ, baseZ + 0.05),
      postFace(px, py, longFace, along, 0.14, 0.02, baseZ + 0.04, railTop + 0.015),
      postFace(px, py, longFace, along + 0.06, 0.17, 0, railTop + 0.01, railTop + 0.035),
      postFace(px, py, longFace, along - 0.02, 0.14, 0.025, railTop + 0.03, pedestalTop),
    );
  };
  for (const [sx, sy] of CORNER_SIGNS) {
    const cx = sx * (halfL - postCentre);
    const cy = sy * (halfW - postCentre);
    const shaftX = sx * (halfL - 0.02 - postShaft / 2);
    const shaftY = sy * (halfW - 0.02 - postShaft / 2);
    const crownX = sx * (halfL - 0.025 - postCrown / 2);
    const crownY = sy * (halfW - 0.025 - postCrown / 2);
    posts.push(
      boxAt([postCap, postCap, 0.05], [cx, cy, baseZ + 0.025]),
      boxAt([postShaft, postShaft, railTop + 0.015 - (baseZ + 0.04)], [
        shaftX,
        shaftY,
        (baseZ + 0.04 + railTop + 0.015) / 2,
      ]),
      boxAt([postCap, postCap, 0.025], [cx, cy, railTop + 0.0225]),
      boxAt([postCrown, postCrown, pedestalTop - (railTop + 0.03)], [
        crownX,
        crownY,
        (railTop + 0.03 + pedestalTop) / 2,
      ]),
    );
  }
  const longPostXs = longPierPositions(
    d.tier2.archLong,
    TIER2_LONG_SPACING,
    TIER2_CENTRAL_ARCH,
    TIER2_SIDE_ARCH,
  );
  for (const x of longPostXs) {
    for (const sign of [1, -1]) {
      addPost(x, sign * wallY, true, postShaft);
    }
  }
  for (const sign of [1, -1]) {
    addPost(sign * wallX, 0, false, postShaft);
  }

  // Dense balusters seated into both rails (no gap below the top or bottom rail).
  const slatBottom = baseZ + 0.075;
  const slatTop = railTop - 0.07;
  const slatHeight = slatTop - slatBottom;
  const slatMidZ = (slatBottom + slatTop) / 2;
  const slatStep = 0.1;
  const slatHalf = 0.0225;
  const clear = (position: number, obstacles: number[]): boolean =>
    obstacles.every(
      (obstacle) => Math.abs(position - obstacle) > postShaft / 2 + slatHalf + 0.005,
    );
  const longObstacles = [
    halfL - postCentre,
    -(halfL - postCentre),
    ...longPostXs,
  ];
  const shortObstacles = [halfW - postCentre, -(halfW - postCentre), 0];
  const longRange = Math.floor((halfL - postCentre - 0.2) / slatStep);
  const shortRange = Math.floor((halfW - postCentre - 0.2) / slatStep);
  const longSlats: number[] = [];
  for (let i = -longRange; i <= longRange; i += 1) {
    const x = i * slatStep;
    if (clear(x, longObstacles)) longSlats.push(x);
  }
  const shortSlats: number[] = [];
  for (let i = -shortRange; i <= shortRange; i += 1) {
    const y = i * slatStep;
    if (clear(y, shortObstacles)) shortSlats.push(y);
  }
  const slats = [
    ...longSlats.flatMap((x) => [
      boxAt([0.045, 0.07, slatHeight], [x, wallY, slatMidZ]),
      boxAt([0.045, 0.07, slatHeight], [x, -wallY, slatMidZ]),
    ]),
    ...shortSlats.flatMap((y) => [
      boxAt([0.07, 0.045, slatHeight], [wallX, y, slatMidZ]),
      boxAt([0.07, 0.045, slatHeight], [-wallX, y, slatMidZ]),
    ]),
  ];
  return {
    name: "tier2Balustrade",
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "lime_plaster",
        comment:
          "Dense vertical-slat balustrade with moulded base, rails and cap courses and stepped, " +
          "capped square posts seated flush on the second-storey terrace.",
        members: [...rails, ...posts, ...slats],
      },
    ],
  };
}
