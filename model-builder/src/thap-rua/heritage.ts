import { fmt } from "../load-data";
import type { Vec3 } from "../monument";
import { semanticMaterialOp } from "../semantic";
import { CORNER_SIGNS, pt, slab } from "./script";
import { finialPedestal, thapRuaRoofSurface } from "./parts/roof";
import { thapRuaDimensions, type ThapRuaData } from "./data";

/**
 * Higher-detail heritage sculpt of `roofFinials` (heritage finish only):
 * four sweeping dragon-cloud scroll đầu đao finials plus the central ridge
 * apex ornament, exported as one UV-mapped `lime_plaster` GLB in model space.
 */
export function roofFinialsHeritageScript(data: ThapRuaData): string {
  const d = thapRuaDimensions(data);
  const surface = thapRuaRoofSurface(d);
  const pedestal = finialPedestal(surface);
  const top = pedestal.topZ;
  const ridgeTop = d.roof.ridgeCapTopZ;
  const apexRise = d.topZ - ridgeTop;
  const pearlR = Math.min(0.025, apexRise / 2);

  const cornerMembers: string[] = [];
  for (const [sx, sy] of CORNER_SIGNS) {
    const cx = sx * pedestal.x;
    const cy = sy * pedestal.y;
    const ox = sx / Math.SQRT2;
    const oy = sy / Math.SQRT2;
    const at = (out: number, rise: number): Vec3 => [
      cx + ox * out,
      cy + oy * out,
      top + rise,
    ];
    const plate = slab(0.24, 0.24, cx, cy, top, top + 0.08);
    const path: Vec3[] = [
      at(0, 0.06),
      at(0.04, 0.14),
      at(0.11, 0.24),
      at(0.2, 0.36),
      at(0.29, 0.48),
      at(0.34, 0.58),
      at(0.31, 0.66),
      at(0.24, 0.7),
    ];
    const head = path[path.length - 1] ?? at(0, 0.06);
    const cloudPath: Vec3[] = [
      at(0.14, 0.27),
      at(0.21, 0.33),
      at(0.29, 0.34),
      at(0.35, 0.29),
    ];
    const cloudHead = cloudPath[cloudPath.length - 1] ?? cloudPath[0] ?? head;
    cornerMembers.push(
      plate,
      `tube([${path.map(pt).join(", ")}], r=0.05, segs=12)`,
      `sphere(0.075, segs=16, rings=8) | move${pt(head)}`,
      `tube([${cloudPath.map(pt).join(", ")}], r=0.032, segs=10)`,
      `sphere(0.048, segs=14, rings=7) | move${pt(cloudHead)}`,
    );
  }

  const apexPlate = slab(0.28, 0.1, 0, 0, ridgeTop, ridgeTop + 0.02);
  const scrolls = [-1, 1].flatMap((sign) => {
    const path: Vec3[] = [
      [sign * 0.02, 0, ridgeTop + 0.027],
      [sign * 0.08, 0, ridgeTop + 0.032],
      [sign * 0.15, 0, ridgeTop + 0.03],
      [sign * 0.21, 0, ridgeTop + 0.022],
      [sign * 0.25, 0, ridgeTop + 0.015],
    ];
    const tip = path[path.length - 1] ?? [0, 0, ridgeTop];
    return [
      `tube([${path.map(pt).join(", ")}], r=0.013, segs=10)`,
      `sphere(0.02, segs=12, rings=6) | move${pt(tip)}`,
    ];
  });
  const pearl = `sphere(${fmt(pearlR)}, segs=18, rings=10) | move(0, 0, ${fmt(ridgeTop + apexRise - pearlR)})`;

  return [
    'units("m")',
    "roofFinials = union([",
    ...cornerMembers.map((member) => `  ${member},`),
    `  ${apexPlate},`,
    ...scrolls.map((member) => `  ${member},`),
    `  ${pearl},`,
    "])",
    "  | unwrap()",
    semanticMaterialOp("limestone"),
    "",
  ].join("\n");
}
