/**
 * Theme "Đồng lúa": the nine tokens that colour the UI and the scene's
 * surroundings. The building keeps its own material colours (see
 * `src/geometry/materials.ts`); these values are only for everything around it.
 */
export const PALETTE: {
  haze: "#F3F1E4";
  straw: "#EADBB8";
  riceRipe: "#CFC75A";
  riceYoung: "#86B43C";
  bank: "#3E6E2B";
  earth: "#C4865C";
  earthDeep: "#9A5F40";
  plum: "#6A2D5C";
  ink: "#26281C";
} = {
  haze: "#F3F1E4",
  straw: "#EADBB8",
  riceRipe: "#CFC75A",
  riceYoung: "#86B43C",
  bank: "#3E6E2B",
  earth: "#C4865C",
  earthDeep: "#9A5F40",
  plum: "#6A2D5C",
  ink: "#26281C",
};

export type PaletteToken = keyof typeof PALETTE;

/**
 * Scene-only colours derived from the "Đồng lúa" brief: the sky gradient, the
 * sun tints and the "Nắng sớm" grade. Kept next to PALETTE so no scene colour
 * is hard-coded.
 *
 * `sunMorning` is the warm gold highlight of the morning key; `shadowTint` is
 * the cool blue-green that fills the shadows (never black); `hazeWarm` is the
 * warm haze the distance fades into.
 */
export const SCENE: {
  skyHorizon: "#F6E2B8";
  skyZenith: "#A9C6C8";
  sunDay: "#FFF3D6";
  sunDusk: "#FFB86B";
  sunMorning: "#FFD9A0";
  shadowTint: "#3E5A5C";
  hazeWarm: "#EFE3C8";
  lawnDeep: "#8FB04A";
  lawnLight: "#A9BF5A";
  pathEarth: "#C4865C";
  pathEdge: "#A8714E";
} = {
  skyHorizon: "#F6E2B8",
  skyZenith: "#A9C6C8",
  sunDay: "#FFF3D6",
  sunDusk: "#FFB86B",
  sunMorning: "#FFD9A0",
  // Cool teal that fills the shadows — never grey or black.
  shadowTint: "#3E5A5C",
  // Warm cream haze; the distance dissolves into this.
  hazeWarm: "#EFE3C8",
  lawnDeep: "#8FB04A",
  lawnLight: "#A9BF5A",
  pathEarth: "#C4865C",
  pathEdge: "#A8714E",
};

function parseHex(hex: string): [number, number, number] {
  const value = hex.trim().replace(/^#/, "");
  const expanded =
    value.length === 3
      ? value
          .split("")
          .map((digit) => `${digit}${digit}`)
          .join("")
      : value;
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) {
    throw new Error(`Invalid hex colour: ${hex}`);
  }
  return [
    Number.parseInt(expanded.slice(0, 2), 16),
    Number.parseInt(expanded.slice(2, 4), 16),
    Number.parseInt(expanded.slice(4, 6), 16),
  ];
}

/** WCAG 2.x relative luminance of an sRGB hex colour. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio between two sRGB hex colours (1–21). */
export function contrastRatio(a: string, b: string): number {
  const first = relativeLuminance(a);
  const second = relativeLuminance(b);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}
