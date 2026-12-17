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
