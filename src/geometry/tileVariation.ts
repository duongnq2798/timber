import * as THREE from "three";

/**
 * Deterministic per-tile colour variation for the roof tiles.
 *
 * Each roof tile gets an `instanceColor` multiplier around white in linear RGB:
 * value 0.88–1.12, lightness ±0.10, a positive (warmer) hue bias 0.004–0.024
 * and a small saturation range ±0.04, drawn from a seeded PRNG keyed by tile
 * index. The positive hue keeps every tile in the warm terracotta family
 * (never cool grey/blue). No `Math.random` at render time, so the roof is
 * identical on every load. Provenance mode whitens the colours (see
 * `src/scene/partMaterials.ts`).
 */

export const TILE_VARIATION = {
  seed: 0x7a11e5,
  center: "#FFFFFF",
  valueRange: [0.88, 1.12],
  lightnessRange: [-0.1, 0.1],
  hueJitter: [0.004, 0.024],
  saturationJitter: [-0.03, 0.04],
} as const;

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (value: number, low: number, high: number): number =>
  Math.max(low, Math.min(high, value));

/** Linear-RGB multiplier for tile `index`, deterministically seeded. */
export function tileTint(
  index: number,
  seed: number = TILE_VARIATION.seed,
): THREE.Color {
  const rng = mulberry32((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
  const [valueLow, valueHigh] = TILE_VARIATION.valueRange;
  const [lightLow, lightHigh] = TILE_VARIATION.lightnessRange;
  const [hueLow, hueHigh] = TILE_VARIATION.hueJitter;
  const [satLow, satHigh] = TILE_VARIATION.saturationJitter;

  const value = lerp(valueLow, valueHigh, rng());
  const lightness = lerp(lightLow, lightHigh, rng());
  const hue = lerp(hueLow, hueHigh, rng());
  const saturation = lerp(satLow, satHigh, rng());

  const level = value * (1 + lightness * 0.5);
  const r = clamp(level * (1 + saturation * 0.6 + hue * 6), valueLow, valueHigh);
  const g = clamp(level * (1 - saturation * 0.1), valueLow, valueHigh);
  const b = clamp(level * (1 - saturation * 0.6 - hue * 6), valueLow, valueHigh);

  return new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
}

/**
 * Write the seeded per-instance colour into an InstancedMesh (tile courses and
 * tile noses). The layout order is the seed index, so the colours match the
 * tiles' deterministic placement.
 */
export function applyTileVariation(
  mesh: THREE.InstancedMesh,
  seed: number = TILE_VARIATION.seed,
): void {
  const count = mesh.instanceMatrix?.count ?? mesh.count;
  for (let index = 0; index < count; index += 1) {
    mesh.setColorAt(index, tileTint(index, seed));
  }
  if (mesh.instanceColor !== null) {
    mesh.instanceColor.needsUpdate = true;
  }
}
