import sharp from "sharp";
import type { DecodedRgb } from "../src/calibrate";

/** Build a uniform RGB image from one sRGB colour. */
export function solidImage(
  width: number,
  height: number,
  rgb: [number, number, number],
): DecodedRgb {
  const data = new Uint8Array(width * height * 3);
  for (let index = 0; index < data.length; index += 3) {
    data[index] = rgb[0];
    data[index + 1] = rgb[1];
    data[index + 2] = rgb[2];
  }
  return { width, height, data };
}

/** Encode decoded pixels to PNG so sharp-backed APIs can decode them. */
export async function pngBuffer(image: DecodedRgb): Promise<Buffer> {
  return sharp(Buffer.from(image.data), {
    raw: { width: image.width, height: image.height, channels: 3 },
  })
    .png()
    .toBuffer();
}

/** Build a smooth left-to-right gradient image (deterministic synthetic data). */
export function horizontalGradient(
  width: number,
  height: number,
): DecodedRgb {
  const data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = Math.round(60 + (x / Math.max(1, width - 1)) * 160);
      const index = (y * width + x) * 3;
      data[index] = value;
      data[index + 1] = value;
      data[index + 2] = value;
    }
  }
  return { width, height, data };
}

/**
 * Deterministic textured image: a diagonal gradient plus seeded grain of
 * +/-24 per channel, like a calibrated data map (compressible, not flat).
 */
export function noiseImage(width: number, height: number, seed: number): DecodedRgb {
  const data = new Uint8Array(width * height * 3);
  let state = seed >>> 0;
  const next = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const base = 64 + ((x + y) / Math.max(1, width + height - 2)) * 128;
      const index = (y * width + x) * 3;
      for (let channel = 0; channel < 3; channel += 1) {
        data[index + channel] = Math.round(Math.min(255, Math.max(0, base + (next() - 0.5) * 48)));
      }
    }
  }
  return { width, height, data };
}
