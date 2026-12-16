/**
 * Scene material colours consumed by src/geometry/materials.ts and
 * src/geometry/textures.ts. Colour tuning for the Light Studio stage belongs
 * to V8c (material-spec.json); the Option C UI tokens live in
 * src/app/globals.css.
 */
export const SCENE = {
  lacquerRed: "#9E2B25",
  gold: "#D4A24C",
  roofTile: "#5A2E22",
  stone: "#8E8A80",
  moss: "#4F5A3A",
  lawnDeep: "#8FB04A",
  lawnLight: "#A9BF5A",
} as const;

export type SceneToken = keyof typeof SCENE;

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
