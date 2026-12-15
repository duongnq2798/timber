import * as THREE from "three";
import { p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";

/**
 * Vertical lift of the eave line at position `u` along one eave.
 *
 * `u` runs from -1 (one corner) to 1 (the other corner), and `cornerLift` is
 * the rise at the corners. A smooth even power curve keeps the middle of the
 * eave almost straight so that only the corners curl up, as in Vietnamese
 * roofs.
 */
export function eaveLift(u: number, cornerLift: number): number {
  const t = Math.min(1, Math.abs(u));
  return cornerLift * t ** 4;
}

export type RoofSpec = {
  /** Height of the eave line above the floor. */
  eaveY: number;
  /** Half the width of the eave square. */
  eaveHalf: number;
  /** Height of the roof ridge. */
  ridgeY: number;
  /** Half the length of the ridge along x. */
  ridgeHalf: number;
  /** Rise of the eave at the corners. */
  cornerLift: number;
  /** Cited height of the ridge ornament above the ridge line. */
  ornamentHeight: number;
};

/**
 * Turn the cited building parameters into the numbers the roof geometry needs.
 *
 * eaveY = pillar.height + floor.zoneHeight + pavilion.floorToEave = 6.9.
 */
export function roofSpec(b: Building): RoofSpec {
  const eaveY =
    p(b, "pillar.height") + p(b, "floor.zoneHeight") + p(b, "pavilion.floorToEave");
  const eaveHalf = p(b, "roof.eaveSide") / 2;
  const ridgeY = eaveY + p(b, "roof.height");
  const ridgeHalf = p(b, "roof.ridgeLength") / 2;
  const cornerLift = p(b, "roof.cornerLift");
  const ornamentHeight = p(b, "ridge.ornamentHeight");

  return { eaveY, eaveHalf, ridgeY, ridgeHalf, cornerLift, ornamentHeight };
}

export type RoofFace = {
  /** Eave edge, u = -1 end. */
  eaveStart: THREE.Vector3;
  /** Eave edge, u = +1 end. */
  eaveEnd: THREE.Vector3;
  /** Ridge edge, u = -1 end (collapses to a point on the side faces). */
  ridgeStart: THREE.Vector3;
  /** Ridge edge, u = +1 end. */
  ridgeEnd: THREE.Vector3;
};

/** The four hip faces, wound so their vertex normals point outwards. */
export function roofFaces(spec: RoofSpec): RoofFace[] {
  const { eaveY, eaveHalf: h, ridgeY, ridgeHalf: r } = spec;
  return [
    // front (+z)
    {
      eaveStart: new THREE.Vector3(-h, eaveY, h),
      eaveEnd: new THREE.Vector3(h, eaveY, h),
      ridgeStart: new THREE.Vector3(-r, ridgeY, 0),
      ridgeEnd: new THREE.Vector3(r, ridgeY, 0),
    },
    // back (-z)
    {
      eaveStart: new THREE.Vector3(h, eaveY, -h),
      eaveEnd: new THREE.Vector3(-h, eaveY, -h),
      ridgeStart: new THREE.Vector3(r, ridgeY, 0),
      ridgeEnd: new THREE.Vector3(-r, ridgeY, 0),
    },
    // right (+x)
    {
      eaveStart: new THREE.Vector3(h, eaveY, h),
      eaveEnd: new THREE.Vector3(h, eaveY, -h),
      ridgeStart: new THREE.Vector3(r, ridgeY, 0),
      ridgeEnd: new THREE.Vector3(r, ridgeY, 0),
    },
    // left (-x)
    {
      eaveStart: new THREE.Vector3(-h, eaveY, -h),
      eaveEnd: new THREE.Vector3(-h, eaveY, h),
      ridgeStart: new THREE.Vector3(-r, ridgeY, 0),
      ridgeEnd: new THREE.Vector3(-r, ridgeY, 0),
    },
  ];
}

/**
 * A point on one hip face: `s` runs along the eave (0..1), `t` up the slope
 * (0 at the eave, 1 at the ridge). The eave edge follows `eaveLift`.
 */
export function pointOnFace(
  face: RoofFace,
  s: number,
  t: number,
  cornerLift: number,
): THREE.Vector3 {
  const u = -1 + 2 * s;
  const eave = face.eaveStart.clone().lerp(face.eaveEnd, s);
  eave.y += eaveLift(u, cornerLift);
  const ridge = face.ridgeStart.clone().lerp(face.ridgeEnd, s);
  return eave.lerp(ridge, t);
}

/** Local (unscaled) bounds of the extruded dragon silhouette in ridge.tsx. */
const DRAGON_SHAPE_LENGTH = 0.5;
const DRAGON_SHAPE_HEIGHT = 0.52;

export type RidgeOrnamentSpec = {
  /** Outer radius of the flaming moon disc. */
  moonOuter: number;
  /** Inner radius between the flames. */
  moonInner: number;
  /** Centre height of the moon disc. */
  moonCenterY: number;
  /** Top of the moon, which is the top of the whole ornament. */
  moonTopY: number;
  /** Base x of each dragon, at the ends of the ridge. */
  dragonBaseX: number;
  /** Base height of each dragon. */
  dragonBaseY: number;
  /** Scale of the dragon along the ridge so its head stops short of the moon. */
  dragonScaleX: number;
  /** Scale of the dragon vertically. */
  dragonScaleY: number;
};

/** Base radius of an đầu đao: 0.18 m across, thick enough to read at distance. */
export const DAU_DAO_BASE_RADIUS = 0.09;
/** Radius at the curled tip, before the lacquered finial. */
export const DAU_DAO_TIP_RADIUS = 0.02;

/** Local sweep of one đầu đao: (outward distance, height above the hip end). */
const DAU_DAO_PROFILE: [number, number][] = [
  [0, 0],
  [0.16, 0.05],
  [0.31, 0.13],
  [0.43, 0.25],
  [0.5, 0.4],
  [0.52, 0.56],
  [0.5, 0.68],
];

export type DauDaoPiece = {
  /** The hip end the piece grows out of. */
  base: [number, number, number];
  /** The highest point of the curl. */
  tip: [number, number, number];
  /** Horizontal unit vector pointing out of the corner. */
  outward: [number, number, number];
  /** Sweep samples in world space, from the base to the tip. */
  points: [number, number, number][];
  /** Tapered radius at each sample. */
  radii: number[];
  /** Index of the first sample that belongs to the lacquered tip. */
  tipFrom: number;
};

const DAU_DAO_SIGNS: [number, number][] = [
  [1, 1],
  [1, -1],
  [-1, -1],
  [-1, 1],
];

/**
 * Place the four đầu đao. Each piece starts exactly at its hip end
 * (±eaveHalf, eaveY + cornerLift, ±eaveHalf), continues the hip's outward
 * direction and curls up, tapering from a thick base to a fine lacquered tip.
 */
export function dauDaoSpec(spec: RoofSpec): DauDaoPiece[] {
  const baseY = spec.eaveY + spec.cornerLift;
  const root = Math.SQRT1_2;
  const last = DAU_DAO_PROFILE.length - 1;

  return DAU_DAO_SIGNS.map(([sx, sz]) => {
    const base: [number, number, number] = [sx * spec.eaveHalf, baseY, sz * spec.eaveHalf];
    const outward: [number, number, number] = [sx * root, 0, sz * root];
    const points: [number, number, number][] = DAU_DAO_PROFILE.map(([d, y]) => [
      base[0] + outward[0] * d,
      base[1] + y,
      base[2] + outward[2] * d,
    ]);
    const radii = DAU_DAO_PROFILE.map(
      (_, index) =>
        DAU_DAO_BASE_RADIUS +
        (DAU_DAO_TIP_RADIUS - DAU_DAO_BASE_RADIUS) * (index / last),
    );
    return { base, tip: points[last], outward, points, radii, tipFrom: last - 2 };
  });
}

/**
 * Size and place the ridge ornament from the cited `ridge.ornamentHeight`.
 * The moon's top sits exactly `ornamentHeight` above the ridge; the two
 * dragons are scaled to the same height and reach in from the ridge ends.
 */
export function ridgeOrnamentSpec(spec: RoofSpec): RidgeOrnamentSpec {
  const h = spec.ornamentHeight;
  const moonOuter = h * 0.38;
  const moonInner = h * 0.22;
  const moonCenterY = spec.ridgeY + h - moonOuter;
  const gap = 0.04 * (h / 0.6);
  const reach = Math.max(0.1, spec.ridgeHalf - moonOuter - gap);

  return {
    moonOuter,
    moonInner,
    moonCenterY,
    moonTopY: moonCenterY + moonOuter,
    dragonBaseX: spec.ridgeHalf,
    dragonBaseY: spec.ridgeY + 0.02 * (h / 0.6),
    dragonScaleX: reach / DRAGON_SHAPE_LENGTH,
    dragonScaleY: (h * 0.9) / DRAGON_SHAPE_HEIGHT,
  };
}

/** Radius of one ngói mũi hài tile, in metres. */
export const TILE_RADIUS = 0.07;
/** Individual tiles laid up the slope, from eave to ridge. */
export const TILE_ROWS = 10;
/** Tiles side by side along one eave. */
export const TILES_PER_FACE = 28;
/** Each tile overlaps its neighbour up-slope so no seam opens between rows. */
export const TILE_OVERLAP = 1.16;
/** Rafter tails visible under each eave. */
export const RAFTERS_PER_FACE = 14;
/** Segments used to follow the curved eave with a straight fascia board. */
export const FASCIA_SEGMENTS_PER_FACE = 10;

type Transform = {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  scale: [number, number, number];
};

export type TilePlacement = Transform & {
  /** Roof face index, in `roofFaces` order. */
  face: number;
  /** Slope row: 0 is the eave course, `TILE_ROWS - 1` the ridge course. */
  row: number;
  /** Position along the eave, 0..1. */
  column: number;
  /** Slope parameter at the tile centre (0 eave, 1 ridge). */
  slope: number;
};

/** Orthonormal basis with local +x outward, +y up the slope, +z along it. */
function slopeBasis(
  face: RoofFace,
  s: number,
): { quaternion: [number, number, number, number]; outward: THREE.Vector3 } {
  const eaveDir = face.eaveEnd.clone().sub(face.eaveStart).normalize();
  const eave = face.eaveStart.clone().lerp(face.eaveEnd, s);
  const ridge = face.ridgeStart.clone().lerp(face.ridgeEnd, s);
  const slopeDir = ridge.sub(eave).normalize();
  const outward = new THREE.Vector3()
    .crossVectors(eaveDir, slopeDir)
    .normalize();
  const tangent = new THREE.Vector3()
    .crossVectors(outward, slopeDir)
    .normalize();
  const basis = new THREE.Matrix4().makeBasis(outward, slopeDir, tangent);
  const q = new THREE.Quaternion().setFromRotationMatrix(basis);
  return {
    quaternion: [q.x, q.y, q.z, q.w],
    outward,
  };
}

/**
 * Individual ngói mũi hài tiles, ordered in laying order: eave course first,
 * then row by row up the slope; within a row, face by face around the roof and
 * left to right along each eave. V5c reveals the instanced mesh by raising
 * `count`, so this order is the build animation.
 */
export function roofTileLayout(spec: RoofSpec): TilePlacement[] {
  const faces = roofFaces(spec);
  const placements: TilePlacement[] = [];

  for (let row = 0; row < TILE_ROWS; row += 1) {
    const t0 = row / TILE_ROWS;
    const t1 = (row + 1) / TILE_ROWS;
    for (let face = 0; face < faces.length; face += 1) {
      for (let col = 0; col < TILES_PER_FACE; col += 1) {
        const s = (col + 0.5) / TILES_PER_FACE;
        const low = pointOnFace(faces[face], s, t0, spec.cornerLift);
        const high = pointOnFace(faces[face], s, t1, spec.cornerLift);
        const { quaternion, outward } = slopeBasis(faces[face], s);
        const length = low.distanceTo(high) * TILE_OVERLAP;
        const position = low
          .clone()
          .add(high)
          .multiplyScalar(0.5)
          .addScaledVector(outward, TILE_RADIUS * 0.55);
        placements.push({
          face,
          row,
          column: s,
          slope: (t0 + t1) / 2,
          position: [position.x, position.y, position.z],
          quaternion,
          scale: [1, length, 1],
        });
      }
    }
  }

  return placements;
}

/**
 * The rounded noses that cap the eave course. They are a second instanced
 * mesh with the same laying order as the first row of `roofTileLayout`.
 */
export function roofNoseLayout(spec: RoofSpec): TilePlacement[] {
  return roofTileLayout(spec).filter((tile) => tile.row === 0);
}

export type RafterPlacement = Transform & {
  face: number;
  index: number;
};

/**
 * Rafter tails (rui) under each eave. Each runs from just outside the eave up
 * the slope, tucked beneath the tiles, so the roof reads as a timber frame
 * instead of a single surface.
 */
export function rafterLayout(spec: RoofSpec): RafterPlacement[] {
  const faces = roofFaces(spec);
  const placements: RafterPlacement[] = [];
  for (let face = 0; face < faces.length; face += 1) {
    for (let index = 0; index < RAFTERS_PER_FACE; index += 1) {
      const s = (index + 0.5) / RAFTERS_PER_FACE;
      const low = pointOnFace(faces[face], s, 0.0, spec.cornerLift);
      const high = pointOnFace(faces[face], s, 0.34, spec.cornerLift);
      const { quaternion, outward } = slopeBasis(faces[face], s);
      const length = low.distanceTo(high);
      const position = low
        .clone()
        .add(high)
        .multiplyScalar(0.5)
        .addScaledVector(outward, -0.09);
      placements.push({
        face,
        index,
        position: [position.x, position.y, position.z],
        quaternion,
        scale: [1, length, 1],
      });
    }
  }
  return placements;
}

export type FasciaPlacement = Transform & {
  face: number;
  index: number;
};

/**
 * Fascia boards closing the eave edge. Each face is split into short straight
 * segments so the board follows the upswept eave instead of cutting the corner
 * off with one long box.
 */
export function fasciaLayout(spec: RoofSpec): FasciaPlacement[] {
  const faces = roofFaces(spec);
  const placements: FasciaPlacement[] = [];
  for (let face = 0; face < faces.length; face += 1) {
    for (let index = 0; index < FASCIA_SEGMENTS_PER_FACE; index += 1) {
      const s0 = index / FASCIA_SEGMENTS_PER_FACE;
      const s1 = (index + 1) / FASCIA_SEGMENTS_PER_FACE;
      const a = pointOnFace(faces[face], s0, 0, spec.cornerLift);
      const b = pointOnFace(faces[face], s1, 0, spec.cornerLift);
      const along = b.clone().sub(a);
      const length = along.length();
      const xAxis = along.normalize();
      const { outward } = slopeBasis(faces[face], (s0 + s1) / 2);
      const zAxis = outward;
      const yAxis = new THREE.Vector3()
        .crossVectors(zAxis, xAxis)
        .normalize();
      const xOrtho = new THREE.Vector3()
        .crossVectors(yAxis, zAxis)
        .normalize();
      const basis = new THREE.Matrix4().makeBasis(xOrtho, yAxis, zAxis);
      const q = new THREE.Quaternion().setFromRotationMatrix(basis);
      const position = a
        .clone()
        .add(b)
        .multiplyScalar(0.5)
        .addScaledVector(outward, 0.03);
      position.y -= 0.05;
      placements.push({
        face,
        index,
        position: [position.x, position.y, position.z],
        quaternion: [q.x, q.y, q.z, q.w],
        scale: [length, 1, 1],
      });
    }
  }
  return placements;
}
