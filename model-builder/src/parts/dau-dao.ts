import {
  WOOD_DARK,
  assemblyDimensions,
  fmt,
  materialOp,
  type AssemblyDimensions,
  type BuildingData,
  type WoodTone,
} from "../load-data";
import {
  DAU_DAO_BASE_RADIUS,
  DAU_DAO_PROFILE,
  DAU_DAO_TIP_RADIUS,
  type Vec3,
} from "../roof-curve";
import {
  ROOF_CORNER_CAP_INSET,
  ROOF_CORNER_CAP_RISE,
  ROOF_CORNER_CAP_SIZE,
} from "./roof-tiles";

/**
 * Seat block and swept horn sizes of the four đầu đao (metres). The compact
 * seat block stays inside the heritage sculpt's base footprint so no CAD nub
 * pokes through the Meshy finial.
 */
export const DAU_DAO_BLOCK_SIZE = 0.2;
export const DAU_DAO_BLOCK_HEIGHT = 0.14;
export const DAU_DAO_BLOCK_BEVEL = 0.02;
export const DAU_DAO_PROFILE_SIDES = 8;
export const DAU_DAO_PATH_SEGMENTS = 16;
export const DAU_DAO_SWEEP_CLEARANCE = 0.03;
export const DAU_DAO_BLOCK_CLEARANCE = 0;

type DauDaoLayout = {
  sx: 1 | -1;
  sy: 1 | -1;
  centreX: number;
  centreY: number;
  capTopZ: number;
  blockCentreZ: number;
  path: Vec3[];
  profile: [number, number][];
  scaleEnd: number;
};

/** Pure layout of one đầu đao: seat block centre, cap datum and sweep path. */
export function dauDaoLayouts(d: AssemblyDimensions): DauDaoLayout[] {
  const capTopZ = d.eaveZ + d.roofCornerLift + ROOF_CORNER_CAP_RISE;
  const centre = d.roofEaveHalf - ROOF_CORNER_CAP_INSET;
  const blockBottom = capTopZ + DAU_DAO_BLOCK_CLEARANCE;
  const first = DAU_DAO_PROFILE[0];
  const second = DAU_DAO_PROFILE[1];
  if (first === undefined || second === undefined) {
    throw new Error("DAU_DAO_PROFILE needs at least two points");
  }
  const dz = (second[1] - first[1]) * d.roofCornerFinialHeight;
  const dh = (second[0] - first[0]) * d.roofCornerFinialReach * Math.SQRT2;
  const tilt = Math.atan2(dz, dh);
  const startZ =
    blockBottom +
    DAU_DAO_BASE_RADIUS * Math.cos(tilt) +
    DAU_DAO_SWEEP_CLEARANCE;
  const profile: [number, number][] = Array.from(
    { length: DAU_DAO_PROFILE_SIDES },
    (_, i) => {
      const a = (2 * Math.PI * i) / DAU_DAO_PROFILE_SIDES;
      return [
        DAU_DAO_BASE_RADIUS * Math.cos(a),
        DAU_DAO_BASE_RADIUS * Math.sin(a),
      ];
    },
  );
  const corners: [1 | -1, 1 | -1][] = [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ];
  const count = Math.max(1, d.roofCornerCount);
  return corners.slice(0, count).map(([sx, sy]) => ({
    sx,
    sy,
    centreX: sx * centre,
    centreY: sy * centre,
    capTopZ,
    blockCentreZ: blockBottom + DAU_DAO_BLOCK_HEIGHT / 2,
    path: DAU_DAO_PROFILE.map(([reach, rise]): Vec3 => [
      sx * (centre + reach * d.roofCornerFinialReach),
      sy * (centre + reach * d.roofCornerFinialReach),
      startZ + rise * d.roofCornerFinialHeight,
    ]),
    profile,
    scaleEnd: DAU_DAO_TIP_RADIUS / DAU_DAO_BASE_RADIUS,
  }));
}

function pathLiteral(points: Vec3[]): string {
  return `[${points.map(([x, y, z]) => `(${fmt(x)}, ${fmt(y)}, ${fmt(z)})`).join(", ")}]`;
}

function profileLiteral(points: [number, number][]): string {
  return `[${points.map(([x, y]) => `(${fmt(x)}, ${fmt(y)})`).join(", ")}]`;
}

/** Sculta-Pipe source for the four curved đầu đao finials on the eave corners. */
export function dauDaoScript(
  data: BuildingData,
  tone: WoodTone = WOOD_DARK,
): string {
  const d = assemblyDimensions(data);
  const layouts = dauDaoLayouts(d);
  const blocks: string[] = [];
  const horns: string[] = [];
  layouts.forEach((l, i) => {
    blocks.push(
      `_daudao_block_${i} = box(${fmt(DAU_DAO_BLOCK_SIZE)}, ${fmt(DAU_DAO_BLOCK_SIZE)}, ${fmt(DAU_DAO_BLOCK_HEIGHT)}, at=(${fmt(l.centreX)}, ${fmt(l.centreY)}, ${fmt(l.blockCentreZ)})) | bevel(vertical, ${fmt(DAU_DAO_BLOCK_BEVEL)})`,
    );
    horns.push(
      `_daudao_horn_${i} = sweep(daudao_profile, nurbs(${pathLiteral(l.path)}, degree=3, segs=${DAU_DAO_PATH_SEGMENTS}), scale_end=${fmt(l.scaleEnd)})`,
    );
  });
  const first = layouts[0];
  return [
    'units("m")',
    `daudao_profile = ${profileLiteral(first?.profile ?? [])}`,
    `daudao_cap_size = ${fmt(ROOF_CORNER_CAP_SIZE)}`,
    "",
    "# Flat-topped seat blocks on the eave corner caps (FlushContact roofTiles).",
    ...blocks,
    "",
    "# Tapered carved horns swept along a smooth NURBS path.",
    ...horns,
    "",
    "dauDao = _daudao_block_0",
    `  | add([${layouts.map((_, i) => `_daudao_block_${i}`).join(", ")}])`,
    `  | add([${layouts.map((_, i) => `_daudao_horn_${i}`).join(", ")}])`,
    "  | unwrap()",
    materialOp(tone),
    "",
  ].join("\n");
}
