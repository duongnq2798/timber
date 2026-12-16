import * as THREE from "three";
import { p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { derived } from "./derived";

/**
 * Vertical lift of the eave line at position `u` along one eave.
 *
 * `u` runs from -1 (one corner) to 1 (the other corner), and `cornerLift` is
 * the rise at the corners. The eave curves gently along its whole length
 * (`|u|^1.5`, research §2.4/§8), not only at the last few percent.
 */
export function eaveLift(u: number, cornerLift: number): number {
  const t = Math.min(1, Math.abs(u));
  return cornerLift * t ** 1.5;
}

export type RoofSpec = {
  /** Height of the eave line above the floor. */
  eaveY: number;
  /** Half the width of the eave square. */
  eaveHalf: number;
  /** Height of the roof ridge. */
  ridgeY: number;
  /** Half the length of the ridge along x (the gable base half-width). */
  ridgeHalf: number;
  /** Rise of the eave at the corners. */
  cornerLift: number;
  /** Height of the gable base above the eave line. */
  gableBaseY: number;
  /** Height of the gable triangle (base to apex). */
  gableHeight: number;
  /** Width of the gable triangle base (= ridge length). */
  gableBaseWidth: number;
  /** Width of the carved medallion (ván lá đề) in each gable. */
  gableMedallionWidth: number;
  /** Rise of each đầu đao above its eave corner. */
  cornerFinialHeight: number;
  /** Outward reach of each đầu đao per horizontal axis. */
  cornerFinialReach: number;
  /** Width (and nominal exposed length) of one scale tile. */
  tileModuleWidth: number;
  /** Cited height of the ridge ornament above the ridge line. */
  ornamentHeight: number;
  /** Cited length of the ridge ornament along the ridge. */
  ornamentLength: number;
  /** Diameter of the moon disc (mặt nguyệt). */
  moonDiameter: number;
};

/**
 * Turn the cited building parameters into the numbers the roof geometry needs.
 *
 * The ridge runs along x and the two gables face ±x, so the stair on -z
 * arrives under one of the two long-slope sides (research §8).
 */
export function roofSpec(b: Building): RoofSpec {
  const d = derived(b);
  return {
    eaveY: d.eaveY,
    eaveHalf: d.eaveHalf,
    ridgeY: d.ridgeY,
    ridgeHalf: d.ridgeHalf,
    cornerLift: p(b, "roof.cornerLift"),
    gableBaseY: d.gableBaseY,
    gableHeight: d.gableHeight,
    gableBaseWidth: d.gableBaseWidth,
    gableMedallionWidth: p(b, "roof.gableMedallionWidth"),
    cornerFinialHeight: p(b, "roof.cornerFinialHeight"),
    cornerFinialReach: p(b, "roof.cornerFinialReach"),
    tileModuleWidth: p(b, "roof.tileModuleWidth"),
    ornamentHeight: p(b, "ridge.ornamentHeight"),
    ornamentLength: p(b, "ridge.ornamentLength"),
    moonDiameter: p(b, "ridge.moonDiameter"),
  };
}

export type RoofFaceKind = "main" | "skirt";

export type RoofFace = {
  kind: RoofFaceKind;
  /** Which side of the ridge/plan the face faces: +1 or -1. */
  sign: 1 | -1;
};

/**
 * The four tiled roof planes: two long main slopes facing ±z and two lower
 * hip skirts facing ±x. The gable triangles sit above the skirts at x = ±r.
 */
export function roofFaces(spec: RoofSpec): RoofFace[] {
  void spec;
  return [
    { kind: "main", sign: 1 },
    { kind: "main", sign: -1 },
    { kind: "skirt", sign: 1 },
    { kind: "skirt", sign: -1 },
  ];
}

/**
 * A point on one roof face: `s` runs along the eave (0..1), `t` up the face
 * (0 at the eave, 1 at the ridge / hip line / gable base). The winding of `s`
 * is chosen per face so triangles built in (s, t) order face outwards.
 */
export function pointOnFace(
  face: RoofFace,
  s: number,
  t: number,
  spec: RoofSpec,
): THREE.Vector3 {
  const h = spec.eaveHalf;
  const r = spec.ridgeHalf;
  const cornerY = spec.eaveY + spec.cornerLift;

  if (face.kind === "main") {
    // Reverse s on the -z face so both main slopes wind outwards.
    const x = face.sign > 0 ? -h + 2 * h * s : h - 2 * h * s;
    const u = x / h;
    const eave = new THREE.Vector3(
      x,
      spec.eaveY + eaveLift(u, spec.cornerLift),
      face.sign * h,
    );
    const ax = Math.abs(x);
    let top: THREE.Vector3;
    if (ax <= r) {
      top = new THREE.Vector3(x, spec.ridgeY, 0);
    } else {
      const f = (ax - r) / (h - r);
      top = new THREE.Vector3(
        x,
        spec.gableBaseY + f * (cornerY - spec.gableBaseY),
        face.sign * ax,
      );
    }
    return eave.lerp(top, t);
  }

  // End skirt: s runs along the end eave; reversed on +x so winding faces out.
  const z = face.sign > 0 ? h - 2 * h * s : -h + 2 * h * s;
  const u = z / h;
  const eave = new THREE.Vector3(
    face.sign * h,
    spec.eaveY + eaveLift(u, spec.cornerLift),
    z,
  );
  const top = new THREE.Vector3(face.sign * r, spec.gableBaseY, u * r);
  return eave.lerp(top, t);
}

/** Number of courses on a main slope and on an end skirt. */
export function tileCourseCounts(spec: RoofSpec): {
  main: number;
  skirt: number;
} {
  const exposed = spec.tileModuleWidth * TILE_EXPOSED_FACTOR;
  const mainSlope = Math.hypot(
    spec.eaveHalf,
    spec.ridgeY - spec.eaveY,
  );
  const skirtSlope = Math.hypot(
    spec.eaveHalf - spec.ridgeHalf,
    spec.gableBaseY - spec.eaveY,
  );
  return {
    main: Math.max(1, Math.round(mainSlope / exposed)),
    skirt: Math.max(1, Math.round(skirtSlope / exposed)),
  };
}

/** Number of tile columns across one eave. */
export function tileColumnsPerFace(spec: RoofSpec): number {
  return Math.max(
    1,
    Math.round((spec.eaveHalf * 2) / spec.tileModuleWidth),
  );
}

export type GableSpec = {
  /** Plane x = ±ridgeHalf. */
  x: number;
  sign: 1 | -1;
  baseY: number;
  apexY: number;
  baseHalfWidth: number;
  baseWidth: number;
  height: number;
  /** Width of the white bargeboards along the rake edges. */
  bargeboardWidth: number;
  /** Thickness of the bargeboard boards (proud of the roof plane). */
  bargeboardThickness: number;
  /** Height of the white tie beam closing the gable base. */
  tieBeamHeight: number;
  medallionWidth: number;
  medallionHeight: number;
  medallionCenterY: number;
  medallionTopY: number;
  /** Recess depth of the dark open tympanum behind the gable plane. */
  tympanumInset: number;
};

/**
 * The two vertical gable triangles at the ridge ends (x = ±ridgeHalf),
 * perpendicular to the ridge and to the stair direction (-z).
 */
export function gableLayouts(spec: RoofSpec): GableSpec[] {
  const bargeboardWidth = spec.gableBaseWidth * 0.08;
  const medallionWidth = spec.gableMedallionWidth;
  const medallionHeight = medallionWidth * 0.75;
  const medallionTopY =
    spec.ridgeY - spec.gableHeight * 0.12;
  const medallionCenterY = medallionTopY - medallionHeight / 2;
  return ([1, -1] as const).map((sign) => ({
    x: sign * spec.ridgeHalf,
    sign,
    baseY: spec.gableBaseY,
    apexY: spec.ridgeY,
    baseHalfWidth: spec.ridgeHalf,
    baseWidth: spec.gableBaseWidth,
    height: spec.gableHeight,
    bargeboardWidth,
    bargeboardThickness: 0.06,
    tieBeamHeight: spec.gableBaseWidth * 0.075,
    medallionWidth,
    medallionHeight,
    medallionCenterY,
    medallionTopY,
    tympanumInset: 0.02,
  }));
}

export type HipBand = {
  from: [number, number, number];
  to: [number, number, number];
  radius: number;
};

/** Four plastered hip bands from the gable base corners to the eave corners. */
export function hipBandLayout(spec: RoofSpec): HipBand[] {
  const cornerY = spec.eaveY + spec.cornerLift;
  const signs: [1 | -1, 1 | -1][] = [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ];
  return signs.map(([sx, sz]) => ({
    from: [sx * spec.ridgeHalf, spec.gableBaseY, sz * spec.ridgeHalf],
    to: [sx * spec.eaveHalf, cornerY, sz * spec.eaveHalf],
    radius: spec.tileModuleWidth * 0.55,
  }));
}

/** Local (unscaled) bounds of the extruded dragon silhouette in ridge.tsx. */
export const DRAGON_SHAPE_LENGTH = 1;
export const DRAGON_SHAPE_HEIGHT = 1;

export type RidgeOrnamentSpec = {
  /** Outer radius of the flaming moon disc. */
  moonOuter: number;
  /** Inner radius used for the flame ring. */
  moonInner: number;
  /** Centre height of the moon disc. */
  moonCenterY: number;
  /** Top of the whole ornament (flame peak), `ornamentHeight` above ridge. */
  moonTopY: number;
  /** Height of the flame aureole. */
  flameHeight: number;
  /** Half width of the flame aureole. */
  flameHalfWidth: number;
  /** Base x of each dragon, at the ornament ends of the ridge. */
  dragonBaseX: number;
  /** Base height of each dragon (on the ridge line). */
  dragonBaseY: number;
  /** Length of each dragon along the ridge (from its head to the moon). */
  dragonLength: number;
  /** Height of each dragon above the ridge line. */
  dragonHeight: number;
  /** Scale of the dragon along the ridge. */
  dragonScaleX: number;
  /** Scale of the dragon vertically. */
  dragonScaleY: number;
  /** Overall ornament bounds, used by the tests and framing. */
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

/**
 * Size and place the lưỡng long chầu nguyệt ridge ornament from the cited
 * parameters: a central flaming moon (disc Ø `moonDiameter` inside a flame
 * aureole) and two dragons whose heads sit at the ridge ends facing inward.
 */
export function ridgeOrnamentSpec(spec: RoofSpec): RidgeOrnamentSpec {
  const ornamentHalf = Math.min(
    spec.ridgeHalf,
    spec.ornamentLength / 2,
  );
  const moonOuter = spec.moonDiameter / 2;
  const flameHeight = spec.ornamentHeight;
  const flameHalfWidth = spec.ornamentHeight * 0.75;
  const moonCenterY =
    spec.ridgeY + spec.ornamentHeight * 0.52;
  const moonInner = moonOuter * 0.62;
  const gap = spec.ornamentLength * 0.015;
  const dragonLength = Math.max(
    spec.tileModuleWidth,
    ornamentHalf - flameHalfWidth - gap,
  );
  const dragonHeight = spec.ornamentHeight * 0.92;

  return {
    moonOuter,
    moonInner,
    moonCenterY,
    moonTopY: spec.ridgeY + flameHeight,
    flameHeight,
    flameHalfWidth,
    dragonBaseX: ornamentHalf,
    dragonBaseY: spec.ridgeY,
    dragonLength,
    dragonHeight,
    dragonScaleX: dragonLength / DRAGON_SHAPE_LENGTH,
    dragonScaleY: dragonHeight / DRAGON_SHAPE_HEIGHT,
    minX: -ornamentHalf,
    maxX: ornamentHalf,
    minY: spec.ridgeY,
    maxY: spec.ridgeY + spec.ornamentHeight,
  };
}

/** Radius of an đầu đao dragon head, used for framing bounds. */
export const DAU_DAO_TIP_RADIUS = 0.055;
/** Base radius of an đầu đao sweep at the eave corner. */
export const DAU_DAO_BASE_RADIUS = 0.09;

/** Local sweep of one đầu đao: fractions of (max reach, max height). */
const DAU_DAO_PROFILE: [number, number][] = [
  [0, 0],
  [0.1, 0.08],
  [0.26, 0.2],
  [0.48, 0.36],
  [0.7, 0.55],
  [0.88, 0.78],
  [1, 1],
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
  /** Index of the first sample that belongs to the head/tail. */
  tipFrom: number;
  /** World position of the dragon head. */
  head: [number, number, number];
  /** Yaw so the head's snout points outward along the corner diagonal. */
  headRotationY: number;
  /** World position of the dark timber bracket under the corner. */
  bracket: [number, number, number];
};

const DAU_DAO_SIGNS: [1 | -1, 1 | -1][] = [
  [1, 1],
  [1, -1],
  [-1, -1],
  [-1, 1],
];

/**
 * Place the four đầu đao. Each piece starts at its eave corner
 * (±eaveHalf, eaveY + cornerLift, ±eaveHalf), rises `cornerFinialHeight`
 * and reaches `cornerFinialReach` outward per horizontal axis along the corner
 * diagonal, moulded as a stylised dragon head with a curled tail.
 */
export function dauDaoSpec(spec: RoofSpec): DauDaoPiece[] {
  const baseY = spec.eaveY + spec.cornerLift;
  const root = Math.SQRT1_2;
  const last = DAU_DAO_PROFILE.length - 1;
  // Diagonal reach so the horizontal projection is cornerFinialReach per axis.
  const diagonalReach = spec.cornerFinialReach / root;

  return DAU_DAO_SIGNS.map(([sx, sz]) => {
    const base: [number, number, number] = [
      sx * spec.eaveHalf,
      baseY,
      sz * spec.eaveHalf,
    ];
    const outward: [number, number, number] = [sx * root, 0, sz * root];
    const points: [number, number, number][] = DAU_DAO_PROFILE.map(([d, y]) => [
      base[0] + outward[0] * d * diagonalReach,
      base[1] + y * spec.cornerFinialHeight,
      base[2] + outward[2] * d * diagonalReach,
    ]);
    const radii = DAU_DAO_PROFILE.map((_, index) => {
      const f = index / last;
      return DAU_DAO_BASE_RADIUS + (DAU_DAO_TIP_RADIUS - DAU_DAO_BASE_RADIUS) * f;
    });
    // The head sits at the top of the sweep, snout pointing outward.
    const head = points[last];
    const headRotationY = Math.atan2(-outward[2], outward[0]);
    const bracket: [number, number, number] = [
      base[0] - outward[0] * 0.12,
      base[1] - 0.06,
      base[2] - outward[2] * 0.12,
    ];
    return {
      base,
      tip: head,
      outward,
      points,
      radii,
      tipFrom: last - 2,
      head,
      headRotationY,
      bracket,
    };
  });
}

/** Rafter tails visible under each eave. */
export const RAFTERS_PER_FACE = 16;
/** Segments used to follow the curved eave with a straight fascia board. */
export const FASCIA_SEGMENTS_PER_FACE = 12;
/** Exposed length of a scale tile as a multiple of its module width. */
export const TILE_EXPOSED_FACTOR = 1.1;
/** Overlap of one scale tile up-slope under the next course. */
export const TILE_OVERLAP = 1.2;
/** Side overlap between neighbouring scale tiles. */
export const TILE_WIDTH_OVERLAP = 1.06;
/** Thickness of one scale tile. */
export const TILE_THICKNESS = 0.022;
/** Outward lift of each tile above the roof shell, clear of the tile base. */
export const TILE_LIFT = 0.055;

type Transform = {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  scale: [number, number, number];
};

export type TilePlacement = Transform & {
  /** Roof face index, in `roofFaces` order. */
  face: number;
  /** Slope course: 0 is the eave course. */
  row: number;
  /** Position along the eave, 0..1. */
  column: number;
  /** Slope parameter at the tile centre (0 eave, 1 top). */
  slope: number;
  /** Width of the tile before the slight side overlap. */
  width: number;
};

/** Orthonormal basis with local +x along the eave, +y up the slope, +z out. */
function slopeBasis(
  face: RoofFace,
  s: number,
  t: number,
  spec: RoofSpec,
): { quaternion: [number, number, number, number]; outward: THREE.Vector3 } {
  const delta = 1e-4;
  const sLow = Math.max(0, s - delta);
  const sHigh = Math.min(1, s + delta);
  const eaveDir = pointOnFace(face, sHigh, t, spec)
    .sub(pointOnFace(face, sLow, t, spec))
    .normalize();
  const low = pointOnFace(face, s, Math.max(0, t - delta), spec);
  const high = pointOnFace(face, s, Math.min(1, t + delta), spec);
  const slopeDir = high.sub(low).normalize();
  const outward = new THREE.Vector3()
    .crossVectors(eaveDir, slopeDir)
    .normalize();
  const tangent = new THREE.Vector3()
    .crossVectors(slopeDir, outward)
    .normalize();
  const basis = new THREE.Matrix4().makeBasis(tangent, slopeDir, outward);
  const q = new THREE.Quaternion().setFromRotationMatrix(basis);
  return {
    quaternion: [q.x, q.y, q.z, q.w],
    outward,
  };
}

/**
 * Flat overlapping scale tiles (ngói vảy / ngói mũi hài), laid in courses
 * parallel to each eave, staggered half a tile from course to course. Order:
 * eave course first across all faces, then course by course up the slopes, so
 * the build animation lays tiles from the eave up.
 */
export function roofTileLayout(spec: RoofSpec): TilePlacement[] {
  const faces = roofFaces(spec);
  const counts = tileCourseCounts(spec);
  const maxCourses = Math.max(counts.main, counts.skirt);
  const columns = tileColumnsPerFace(spec);
  const placements: TilePlacement[] = [];

  for (let row = 0; row < maxCourses; row += 1) {
    for (let faceIndex = 0; faceIndex < faces.length; faceIndex += 1) {
      const face = faces[faceIndex];
      const courses = face.kind === "main" ? counts.main : counts.skirt;
      if (row >= courses) {
        continue;
      }
      const t0 = row / courses;
      const t1 = (row + 1) / courses;
      const stagger = row % 2;
      for (let col = 0; col < columns; col += 1) {
        const s = (col + 0.5 + stagger * 0.5) / columns;
        if (s >= 1) {
          continue;
        }
        const low = pointOnFace(face, s, t0, spec);
        const high = pointOnFace(face, s, t1, spec);
        const slopeVector = high.clone().sub(low);
        const courseLength = slopeVector.length();
        const slopeDir = slopeVector.clone().normalize();
        const { quaternion, outward } = slopeBasis(face, s, (t0 + t1) / 2, spec);
        const length = courseLength * TILE_OVERLAP;
        // Anchor the rounded lower edge at the course line, tuck the upper
        // edge under the next course.
        const position = low
          .clone()
          .addScaledVector(slopeDir, length / 2)
          .addScaledVector(outward, TILE_LIFT);
        placements.push({
          face: faceIndex,
          row,
          column: s,
          slope: (t0 + t1) / 2,
          width: spec.tileModuleWidth,
          position: [position.x, position.y, position.z],
          quaternion,
          scale: [
            spec.tileModuleWidth * TILE_WIDTH_OVERLAP,
            length,
            TILE_THICKNESS,
          ],
        });
      }
    }
  }

  return placements;
}

/** The eave-course tiles (row 0), which carry the rounded exposed noses. */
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
  for (let faceIndex = 0; faceIndex < faces.length; faceIndex += 1) {
    const face = faces[faceIndex];
    for (let index = 0; index < RAFTERS_PER_FACE; index += 1) {
      const s = (index + 0.5) / RAFTERS_PER_FACE;
      const low = pointOnFace(face, s, 0.0, spec);
      const high = pointOnFace(face, s, 0.24, spec);
      const { quaternion, outward } = slopeBasis(face, s, 0.12, spec);
      const length = low.distanceTo(high);
      const position = low
        .clone()
        .add(high)
        .multiplyScalar(0.5)
        .addScaledVector(outward, -0.09);
      placements.push({
        face: faceIndex,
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
 * Plastered eave fascia boards closing the eave edge. Each face is split into
 * short straight segments so the board follows the upswept eave instead of
 * cutting the corner off with one long box.
 */
export function fasciaLayout(spec: RoofSpec): FasciaPlacement[] {
  const faces = roofFaces(spec);
  const placements: FasciaPlacement[] = [];
  for (let faceIndex = 0; faceIndex < faces.length; faceIndex += 1) {
    const face = faces[faceIndex];
    for (let index = 0; index < FASCIA_SEGMENTS_PER_FACE; index += 1) {
      const s0 = index / FASCIA_SEGMENTS_PER_FACE;
      const s1 = (index + 1) / FASCIA_SEGMENTS_PER_FACE;
      const a = pointOnFace(face, s0, 0, spec);
      const b = pointOnFace(face, s1, 0, spec);
      const along = b.clone().sub(a);
      const length = along.length();
      const xAxis = along.clone().normalize();
      const { outward } = slopeBasis(face, (s0 + s1) / 2, 0, spec);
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
        face: faceIndex,
        index,
        position: [position.x, position.y, position.z],
        quaternion: [q.x, q.y, q.z, q.w],
        scale: [length, 1, 1],
      });
    }
  }
  return placements;
}
