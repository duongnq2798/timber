import {
  WOOD_DARK,
  assemblyDimensions,
  fmt,
  materialOp,
  type BuildingData,
  type WoodTone,
} from "../load-data";
import { ridgeOrnamentSpec } from "../roof-curve";

/** Carved ridge ornament board sizes (metres). */
export const RIDGE_BASE_WIDTH = 0.08;
export const RIDGE_BASE_HEIGHT = 0.04;
export const RIDGE_BASE_BEVEL = 0.01;
export const RIDGE_BOARD_THICKNESS = 0.06;
export const RIDGE_BOARD_BEVEL = 0.012;
export const RIDGE_MOON_THICKNESS = 0.1;
export const RIDGE_MOON_SEGMENTS = 32;
/** Flame aureole outline as fractions of (half width, height). */
export const RIDGE_FLAME_PROFILE: [number, number][] = [
  [-1, 0],
  [-0.92, 0.18],
  [-0.78, 0.34],
  [-0.62, 0.5],
  [-0.42, 0.64],
  [-0.2, 0.86],
  [0, 1],
  [0.2, 0.86],
  [0.42, 0.64],
  [0.62, 0.5],
  [0.78, 0.34],
  [0.92, 0.18],
  [1, 0],
];
/** Stylised dragon silhouette as fractions of (length, height), head first. */
export const RIDGE_DRAGON_PROFILE: [number, number][] = [
  [0.0, 0.34],
  [0.05, 0.42],
  [0.1, 0.52],
  [0.07, 0.68],
  [0.16, 0.56],
  [0.24, 0.5],
  [0.4, 0.58],
  [0.58, 0.52],
  [0.76, 0.44],
  [0.9, 0.46],
  [1.0, 0.56],
  [1.0, 0.3],
  [0.86, 0.26],
  [0.7, 0.3],
  [0.54, 0.34],
  [0.38, 0.34],
  [0.26, 0.26],
  [0.26, 0.0],
  [0.08, 0.0],
  [0.08, 0.18],
  [0.0, 0.22],
];

function polygonLiteral(points: [number, number][]): string {
  return `[${points.map(([x, y]) => `(${fmt(x)}, ${fmt(y)})`).join(", ")}]`;
}

/** Sculta-Pipe source for the ridge base, flame-moon relief and two dragons. */
export function ridgeOrnamentScript(
  data: BuildingData,
  tone: WoodTone = WOOD_DARK,
): string {
  const d = assemblyDimensions(data);
  const spec = ridgeOrnamentSpec(d);
  const ridgeZ = d.roofRidgeZ;
  const t = RIDGE_BOARD_THICKNESS;
  const flame = RIDGE_FLAME_PROFILE.map(([fx, fy]): [number, number] => [
    fx * spec.flameHalfWidth,
    fy * spec.flameHeight,
  ]);
  const dragonInnerX = spec.dragonBaseX - spec.dragonLength;
  const dragonPolygon = (sign: 1 | -1): [number, number][] =>
    RIDGE_DRAGON_PROFILE.map(([fu, fv]): [number, number] => [
      sign * (dragonInnerX + fu * spec.dragonLength),
      fv * spec.dragonHeight,
    ]);
  return [
    'units("m")',
    `ridge_z = ${fmt(ridgeZ)}`,
    `ridge_base_h = ${fmt(RIDGE_BASE_HEIGHT)}`,
    `ridge_moon_r = ${fmt(spec.moonOuter)}`,
    `ridge_moon_z = ${fmt(spec.moonCenterZ)}`,
    "",
    "# Carved ridge base board resting on the roof ridge cap.",
    `_orn_base = box(${fmt(2 * spec.halfLength)}, ${fmt(RIDGE_BASE_WIDTH)}, ${fmt(RIDGE_BASE_HEIGHT)}, at=(0, 0, ${fmt(ridgeZ + RIDGE_BASE_HEIGHT / 2)})) | bevel(vertical, ${fmt(RIDGE_BASE_BEVEL)})`,
    "",
    "# Flame aureole board standing on the ridge (apex at ridgeZ + ornamentHeight).",
    `_orn_flame = extrude2d(${polygonLiteral(flame)}, ${fmt(-t / 2)}, ${fmt(t / 2)}) | bevel(vertical, ${fmt(RIDGE_BOARD_BEVEL)}) | rot(90, 0, 0) | move(0, 0, ${fmt(ridgeZ)})`,
    "",
    "# Raised moon disc set into the flame board on both faces.",
    `_orn_moon = cyl(${fmt(spec.moonOuter)}, ${fmt(RIDGE_MOON_THICKNESS)}, segs=${RIDGE_MOON_SEGMENTS}, axis=y) | move(0, 0, ${fmt(spec.moonCenterZ)})`,
    "",
    "# Two stylised flat-carved dragons flanking the moon, tails at ridge ends.",
    `_orn_dragon_p = extrude2d(${polygonLiteral(dragonPolygon(1))}, ${fmt(-t / 2)}, ${fmt(t / 2)}) | bevel(vertical, ${fmt(RIDGE_BOARD_BEVEL)}) | rot(90, 0, 0) | move(0, 0, ${fmt(ridgeZ)})`,
    `_orn_dragon_n = extrude2d(${polygonLiteral(dragonPolygon(-1))}, ${fmt(-t / 2)}, ${fmt(t / 2)}) | bevel(vertical, ${fmt(RIDGE_BOARD_BEVEL)}) | rot(90, 0, 0) | move(0, 0, ${fmt(ridgeZ)})`,
    "",
    "ridgeOrnament = _orn_base",
    "  | add(_orn_flame)",
    "  | add(_orn_moon)",
    "  | add(_orn_dragon_p)",
    "  | add(_orn_dragon_n)",
    "  | unwrap()",
    materialOp(tone),
    "",
  ].join("\n");
}
