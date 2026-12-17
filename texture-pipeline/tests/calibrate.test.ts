import { describe, expect, it } from "vitest";
import {
  blendEdges,
  buildPhotoCropMaps,
  buildProceduralWaterMaps,
  decodeRgb,
  ensureSeamless,
  meanChannel,
  meanLab,
  remapRoughnessToRange,
  seamDeviation,
  softAoFromLuminance,
  sobelNormalFromLuminance,
  splitArmPixels,
  type DecodedRgb,
} from "../src/calibrate";
import { deltaE, srgb8ToLab } from "../src/color";
import {
  gateAlbedoLuminance,
  gateNormalOpenGl,
  gatePhysicalRoughness,
  gateSeamlessTiling,
} from "../src/eval";
import { horizontalGradient, pngBuffer, solidImage } from "./helpers";

function verticalGradient(width: number, height: number): DecodedRgb {
  const data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    const value = Math.round(60 + (y / Math.max(1, height - 1)) * 160);
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 3;
      data[index] = value;
      data[index + 1] = value;
      data[index + 2] = value;
    }
  }
  return { width, height, data };
}

describe("ARM split (R = AO, G = Roughness)", () => {
  it("writes the red channel to AO and the green channel to roughness", () => {
    const arm = solidImage(4, 4, [100, 180, 255]);
    const { ao, roughness } = splitArmPixels(arm);
    expect(ao.width).toBe(4);
    expect(ao.height).toBe(4);
    for (let pixel = 0; pixel < 16; pixel += 1) {
      expect([ao.data[pixel * 3], ao.data[pixel * 3 + 1], ao.data[pixel * 3 + 2]]).toEqual([
        100, 100, 100,
      ]);
      expect([
        roughness.data[pixel * 3],
        roughness.data[pixel * 3 + 1],
        roughness.data[pixel * 3 + 2],
      ]).toEqual([180, 180, 180]);
    }
  });

  it("splits a per-pixel gradient without swapping channels", () => {
    const width = 8;
    const height = 8;
    const data = new Uint8Array(width * height * 3);
    for (let pixel = 0; pixel < width * height; pixel += 1) {
      data[pixel * 3] = pixel; // AO
      data[pixel * 3 + 1] = 255 - pixel; // roughness
      data[pixel * 3 + 2] = 128; // metalness (unused)
    }
    const { ao, roughness } = splitArmPixels({ width, height, data });
    for (let pixel = 0; pixel < width * height; pixel += 1) {
      expect(ao.data[pixel * 3]).toBe(pixel);
      expect(roughness.data[pixel * 3]).toBe(255 - pixel);
    }
  });
});

describe("roughness linear remap into roughnessRange", () => {
  it("leaves a map whose mean is already inside the range untouched", () => {
    const source = horizontalGradient(8, 8);
    const result = remapRoughnessToRange(source, [0.5, 0.9]);
    expect([...result.data]).toEqual([...source.data]);
  });

  it("moves a too-glossy uniform map to the middle of the range", () => {
    const glossy = solidImage(8, 8, [80, 80, 80]);
    const result = remapRoughnessToRange(glossy, [0.68, 0.88]);
    const mean = meanChannel(result, 0) / 255;
    expect(mean).toBeGreaterThanOrEqual(0.68);
    expect(mean).toBeLessThanOrEqual(0.88);
    expect(mean).toBeCloseTo(0.78, 2);
  });

  it("moves a too-rough map down and preserves micro-contrast", () => {
    const width = 6;
    const data = new Uint8Array(width * 3 * 3);
    const values = [220, 230, 240, 220, 230, 240];
    for (let y = 0; y < 3; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const value = values[x] ?? 0;
        const index = (y * width + x) * 3;
        data[index] = value;
        data[index + 1] = value;
        data[index + 2] = value;
      }
    }
    const result = remapRoughnessToRange({ width, height: 3, data }, [0.68, 0.88]);
    const mean = meanChannel(result, 0) / 255;
    expect(mean).toBeGreaterThanOrEqual(0.68);
    expect(mean).toBeLessThanOrEqual(0.88);
    const row = [0, 1, 2].map((x) => result.data[x * 3] ?? 0);
    expect(row[1]! - row[0]!).toBeGreaterThan(0);
    expect(row[2]! - row[1]!).toBeGreaterThan(0);
    expect(row[2]! - row[0]!).toBeGreaterThanOrEqual(10);
  });

  it("keeps the mean inside range even when bright values would clip", () => {
    const bright = solidImage(8, 8, [250, 250, 250]);
    const result = remapRoughnessToRange(bright, [0.78, 0.92]);
    const mean = meanChannel(result, 0) / 255;
    expect(mean).toBeGreaterThanOrEqual(0.78);
    expect(mean).toBeLessThanOrEqual(0.92);
  });
});

describe("wrap edge blend", () => {
  it("removes a hard left/right and top/bottom seam", () => {
    const broken = solidImage(32, 32, [128, 128, 128]);
    for (let y = 0; y < 32; y += 1) {
      broken.data[y * 32 * 3] = 0;
      broken.data[(y * 32 + 31) * 3] = 255;
    }
    expect(seamDeviation(broken)).toBeGreaterThan(0.06);
    const blended = blendEdges(broken, 6);
    expect(seamDeviation(blended)).toBeLessThan(0.06);
    expect(seamDeviation(blended)).toBeLessThan(0.01);
  });

  it("leaves interior pixels unchanged", () => {
    const gradient = horizontalGradient(32, 32);
    const blended = ensureSeamless(gradient);
    for (let y = 8; y < 24; y += 1) {
      for (let x = 8; x < 24; x += 1) {
        const index = (y * 32 + x) * 3;
        expect(blended.data[index]).toBe(gradient.data[index]);
      }
    }
  });
});

describe("Sobel normal map from luminance", () => {
  it("produces a flat OpenGL +Z normal for a uniform image", () => {
    const normal = sobelNormalFromLuminance(solidImage(8, 8, [128, 128, 128]), 2);
    for (let index = 0; index < normal.data.length; index += 3) {
      expect(normal.data[index]).toBe(128);
      expect(normal.data[index + 1]).toBe(128);
      expect(normal.data[index + 2]).toBe(255);
    }
    expect(gateNormalOpenGl(normal).ok).toBe(true);
  });

  it("tilts red negative when brightness grows to the right", () => {
    const normal = sobelNormalFromLuminance(horizontalGradient(8, 8), 2);
    const center = (4 * 8 + 4) * 3;
    expect(normal.data[center]).toBeLessThan(128);
    expect(normal.data[center + 1]).toBe(128);
  });

  it("tilts green positive (+Y) when brightness grows downward", () => {
    const normal = sobelNormalFromLuminance(verticalGradient(8, 8), 2);
    const center = (4 * 8 + 4) * 3;
    expect(normal.data[center + 1]).toBeGreaterThan(128);
    expect(normal.data[center]).toBe(128);
    expect(gateNormalOpenGl(normal).ok).toBe(true);
  });

  it("keeps unit vectors on a noisy image", () => {
    const noisy = horizontalGradient(16, 16);
    for (let index = 0; index < noisy.data.length; index += 3) {
      noisy.data[index + 1] = (noisy.data[index] ?? 0) ^ 0x5a;
      noisy.data[index + 2] = 255 - (noisy.data[index] ?? 0);
    }
    const gate = gateNormalOpenGl(sobelNormalFromLuminance(noisy, 3));
    expect(gate.ok).toBe(true);
  });
});

describe("soft AO from luminance", () => {
  it("stays inside the soft band and dips on dark pixels", () => {
    const dark = softAoFromLuminance(solidImage(16, 16, [20, 20, 20]));
    const bright = softAoFromLuminance(solidImage(16, 16, [230, 230, 230]));
    expect(meanChannel(dark, 0)).toBeGreaterThanOrEqual(180);
    expect(meanChannel(bright, 0)).toBeLessThanOrEqual(255);
    expect(meanChannel(bright, 0)).toBeGreaterThan(meanChannel(dark, 0));
  });
});

describe("photo-crop material maps (glazed_green flow)", () => {
  it("builds calibrated 512 maps that pass the albedo, normal and roughness gates", async () => {
    const source = await pngBuffer(horizontalGradient(64, 64));
    const targetLab: [number, number, number] = [48, 3, 17];
    const range: [number, number] = [0.38, 0.54];
    const maps = await buildPhotoCropMaps(source, {
      resolution: 512,
      roughnessRange: range,
      targetLab,
    });
    expect(maps.albedo.width).toBe(512);
    expect(maps.normal.height).toBe(512);
    expect(gateAlbedoLuminance(maps.albedo).ok).toBe(true);
    expect(deltaE(meanLab(maps.albedo), targetLab)).toBeLessThan(3);
    expect(gateNormalOpenGl(maps.normal).ok).toBe(true);
    const roughnessGate = gatePhysicalRoughness(
      {
        width: 512,
        height: 512,
        data: (() => {
          const data = new Uint8Array(512 * 512 * 3);
          for (let pixel = 0; pixel < 512 * 512; pixel += 1) {
            const value = maps.roughness.data[pixel * 3] ?? 0;
            data[pixel * 3] = 255;
            data[pixel * 3 + 1] = value;
            data[pixel * 3 + 2] = 0;
          }
          return data;
        })(),
      },
      { roughnessRange: range, metalness: 0 },
    );
    expect(roughnessGate.ok).toBe(true);
    expect(meanChannel(maps.ao, 0)).toBeGreaterThanOrEqual(180);
    expect(meanChannel(maps.ao, 0)).toBeLessThanOrEqual(255);
  });

  it("delight-clamps a dark and a blown source into the safe albedo band", async () => {
    const dark = await pngBuffer(solidImage(16, 16, [5, 5, 5]));
    const blown = await pngBuffer(solidImage(16, 16, [254, 254, 254]));
    for (const source of [dark, blown]) {
      const maps = await buildPhotoCropMaps(source, {
        resolution: 512,
        roughnessRange: [0.38, 0.54],
      });
      expect(gateAlbedoLuminance(maps.albedo).ok).toBe(true);
      expect(meanChannel(maps.albedo, 0)).toBeGreaterThanOrEqual(45);
      expect(meanChannel(maps.albedo, 0)).toBeLessThanOrEqual(240);
    }
  });
});

describe("procedural pond water maps", () => {
  const targetLab: [number, number, number] = [28, -8, 2];
  const range: [number, number] = [0.12, 0.22];
  const maps = buildProceduralWaterMaps({
    resolution: 512,
    targetLab,
    roughnessRange: range,
  });

  it("builds moss-green albedo near targetLab inside the safe sRGB band", () => {
    expect(maps.albedo.width).toBe(512);
    expect(gateAlbedoLuminance(maps.albedo).ok).toBe(true);
    let minChannel = 255;
    let maxChannel = 0;
    for (const value of maps.albedo.data) {
      minChannel = Math.min(minChannel, value);
      maxChannel = Math.max(maxChannel, value);
    }
    expect(minChannel).toBeGreaterThanOrEqual(45);
    expect(maxChannel).toBeLessThanOrEqual(240);
    expect(deltaE(meanLab(maps.albedo), targetLab)).toBeLessThan(2);
    expect(srgb8ToLab([65, 76, 70])[0]).toBeLessThan(50);
  });

  it("builds gentle seamless OpenGL +Y wave normals", () => {
    expect(gateNormalOpenGl(maps.normal).ok).toBe(true);
    const center = (256 * 512 + 256) * 3;
    expect(maps.normal.data[center + 2]).toBeGreaterThan(240);
    expect(gateSeamlessTiling(maps.albedo, maps.normal, { tileable: true }).ok).toBe(true);
  });

  it("builds flat AO and seamless roughness inside [0.12, 0.22]", () => {
    expect(meanChannel(maps.ao, 0)).toBe(255);
    const mean = meanChannel(maps.roughness, 0) / 255;
    expect(mean).toBeGreaterThanOrEqual(0.12);
    expect(mean).toBeLessThanOrEqual(0.22);
    expect(seamDeviation(maps.roughness)).toBeLessThan(0.06);
  });

  it("is deterministic for the same options", async () => {
    const again = buildProceduralWaterMaps({
      resolution: 512,
      targetLab,
      roughnessRange: range,
    });
    expect([...again.albedo.data]).toEqual([...maps.albedo.data]);
    expect([...again.normal.data]).toEqual([...maps.normal.data]);
    const decoded = await decodeRgb(await pngBuffer(maps.albedo));
    expect(decoded.width).toBe(512);
  });
});
