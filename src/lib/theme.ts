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
 * Scene-only colours. The default direction is now "Đêm rằm": Chùa Một Cột on
 * a full-moon evening, warm red lacquer and gold against deep indigo. The
 * daylight "Nắng sớm" tokens are kept because the old lighting presets stay
 * in code (and `textures.ts` still reads the lawn tones).
 */
export const SCENE: {
  // Đêm rằm palette (exact, brief V5).
  nightZenith: "#0B1230";
  nightHorizon: "#2A2D58";
  duskGlow: "#6E4A6A";
  moon: "#FFF1D0";
  moonLight: "#9FB4E6";
  fog: "#161A36";
  lantern: "#FFB45A";
  interiorGlow: "#FFC77A";
  lacquerRed: "#9E2B25";
  gold: "#D4A24C";
  roofTile: "#5A2E22";
  stone: "#8E8A80";
  moss: "#4F5A3A";
  waterDark: "#07121A";
  groundNight: "#1A2216";
  silhouette: "#121828";
  // Retained daylight tokens (old presets kept in code).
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
  nightZenith: "#0B1230",
  nightHorizon: "#2A2D58",
  duskGlow: "#6E4A6A",
  moon: "#FFF1D0",
  moonLight: "#9FB4E6",
  fog: "#161A36",
  lantern: "#FFB45A",
  interiorGlow: "#FFC77A",
  lacquerRed: "#9E2B25",
  gold: "#D4A24C",
  roofTile: "#5A2E22",
  stone: "#8E8A80",
  moss: "#4F5A3A",
  waterDark: "#07121A",
  groundNight: "#1A2216",
  silhouette: "#121828",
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
