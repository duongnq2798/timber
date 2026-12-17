/** CIE colour maths: sRGB (D65) <-> linear <-> XYZ <-> CIE Lab, plus ΔE. */

export type Rgb8 = [number, number, number];
export type Xyz = [number, number, number];
export type Lab = [number, number, number];

/** D65 reference white used by sRGB. */
export const D65_WHITE: Xyz = [0.95047, 1.0, 1.08883];

const EPSILON = 216 / 24389;
const KAPPA = 24389 / 27;
const POW_25_7 = 25 ** 7;

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** Convert one sRGB channel (0..255) to linear light (0..1). */
export function srgb8ToLinear(channel: number): number {
  const value = clamp(channel, 0, 255) / 255;
  return value <= 0.04045
    ? value / 12.92
    : ((value + 0.055) / 1.055) ** 2.4;
}

/** Convert one linear-light channel (0..1) back to sRGB (0..255, rounded). */
export function linearToSrgb8(value: number): number {
  const clamped = clamp(value, 0, 1);
  const encoded =
    clamped <= 0.0031308
      ? clamped * 12.92
      : 1.055 * clamped ** (1 / 2.4) - 0.055;
  return Math.round(clamp(encoded, 0, 1) * 255);
}

/** sRGB (0..255) to CIE XYZ (D65). */
export function srgb8ToXyz(rgb: Rgb8): Xyz {
  const r = srgb8ToLinear(rgb[0]);
  const g = srgb8ToLinear(rgb[1]);
  const b = srgb8ToLinear(rgb[2]);
  return [
    0.4124564 * r + 0.3575761 * g + 0.1804375 * b,
    0.2126729 * r + 0.7151522 * g + 0.072175 * b,
    0.0193339 * r + 0.119192 * g + 0.9503041 * b,
  ];
}

/** CIE XYZ (D65) to linear sRGB (may fall outside 0..1 for out-of-gamut). */
export function xyzToLinearRgb(xyz: Xyz): [number, number, number] {
  const [x, y, z] = xyz;
  return [
    3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
    -0.969266 * x + 1.8760108 * y + 0.041556 * z,
    0.0556434 * x - 0.2040259 * y + 1.0572252 * z,
  ];
}

function labPivot(value: number): number {
  return value > EPSILON ? Math.cbrt(value) : (KAPPA * value + 16) / 116;
}

function labPivotInverse(value: number): number {
  const cubed = value ** 3;
  return cubed > EPSILON ? cubed : (116 * value - 16) / KAPPA;
}

/** CIE XYZ (D65) to CIE Lab. */
export function xyzToLab(xyz: Xyz): Lab {
  const fx = labPivot(xyz[0] / D65_WHITE[0]);
  const fy = labPivot(xyz[1] / D65_WHITE[1]);
  const fz = labPivot(xyz[2] / D65_WHITE[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** CIE Lab to CIE XYZ (D65). */
export function labToXyz(lab: Lab): Xyz {
  const fy = (lab[0] + 16) / 116;
  const fx = fy + lab[1] / 500;
  const fz = fy - lab[2] / 200;
  return [
    labPivotInverse(fx) * D65_WHITE[0],
    labPivotInverse(fy) * D65_WHITE[1],
    labPivotInverse(fz) * D65_WHITE[2],
  ];
}

/** CIE XYZ (D65) to clamped sRGB (0..255). */
export function xyzToSrgb8(xyz: Xyz): Rgb8 {
  const [r, g, b] = xyzToLinearRgb(xyz);
  return [linearToSrgb8(r), linearToSrgb8(g), linearToSrgb8(b)];
}

/** sRGB (0..255) to CIE Lab (D65). */
export function srgb8ToLab(rgb: Rgb8): Lab {
  return xyzToLab(srgb8ToXyz(rgb));
}

/** CIE Lab (D65) to clamped sRGB (0..255). */
export function labToSrgb8(lab: Lab): Rgb8 {
  return xyzToSrgb8(labToXyz(lab));
}

/** CIE76 Euclidean colour difference. */
export function deltaE76(a: Lab, b: Lab): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function hueAngleDegrees(b: number, aPrime: number): number {
  if (b === 0 && aPrime === 0) return 0;
  const angle = (Math.atan2(b, aPrime) * 180) / Math.PI;
  return angle >= 0 ? angle : angle + 360;
}

/** CIEDE2000 colour difference (Sharma et al. formulation). */
export function deltaE2000(a: Lab, b: Lab): number {
  const [l1, a1, b1] = a;
  const [l2, a2, b2] = b;
  const c1 = Math.hypot(a1, b1);
  const c2 = Math.hypot(a2, b2);
  const cBar = (c1 + c2) / 2;
  const cBar7 = cBar ** 7;
  const g = 0.5 * (1 - Math.sqrt(cBar7 / (cBar7 + POW_25_7)));
  const a1p = (1 + g) * a1;
  const a2p = (1 + g) * a2;
  const c1p = Math.hypot(a1p, b1);
  const c2p = Math.hypot(a2p, b2);
  const h1p = hueAngleDegrees(b1, a1p);
  const h2p = hueAngleDegrees(b2, a2p);
  const dLp = l2 - l1;
  const dCp = c2p - c1p;
  let dhp = 0;
  if (c1p * c2p !== 0) {
    if (Math.abs(h2p - h1p) <= 180) dhp = h2p - h1p;
    else if (h2p - h1p > 180) dhp = h2p - h1p - 360;
    else dhp = h2p - h1p + 360;
  }
  const dHp = 2 * Math.sqrt(c1p * c2p) * Math.sin((dhp * Math.PI) / 360);
  const lBarP = (l1 + l2) / 2;
  const cBarP = (c1p + c2p) / 2;
  let hBarP = h1p + h2p;
  if (c1p * c2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hBarP = (h1p + h2p) / 2;
    else if (h1p + h2p < 360) hBarP = (h1p + h2p + 360) / 2;
    else hBarP = (h1p + h2p - 360) / 2;
  }
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const t =
    1 -
    0.17 * Math.cos(rad(hBarP - 30)) +
    0.24 * Math.cos(rad(2 * hBarP)) +
    0.32 * Math.cos(rad(3 * hBarP + 6)) -
    0.2 * Math.cos(rad(4 * hBarP - 63));
  const dTheta = 30 * Math.exp(-(((hBarP - 275) / 25) ** 2));
  const cBarP7 = cBarP ** 7;
  const rC = 2 * Math.sqrt(cBarP7 / (cBarP7 + POW_25_7));
  const sL =
    1 + (0.015 * (lBarP - 50) ** 2) / Math.sqrt(20 + (lBarP - 50) ** 2);
  const sC = 1 + 0.045 * cBarP;
  const sH = 1 + 0.015 * cBarP * t;
  const rT = -Math.sin(rad(2 * dTheta)) * rC;
  return Math.sqrt(
    (dLp / sL) ** 2 +
      (dCp / sC) ** 2 +
      (dHp / sH) ** 2 +
      rT * (dCp / sC) * (dHp / sH),
  );
}

export type DeltaEFormula = "cie76" | "ciede2000";

/** Colour difference with the requested formula (CIEDE2000 by default). */
export function deltaE(
  a: Lab,
  b: Lab,
  formula: DeltaEFormula = "ciede2000",
): number {
  return formula === "cie76" ? deltaE76(a, b) : deltaE2000(a, b);
}
