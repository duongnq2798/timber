import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { decodeRgb } from "../src/calibrate";
import {
  encodeAlbedoWebp,
  encodeNormalWebp,
  encodeOrmWebp,
  encodeWebp,
  DATA_MAP_NEAR_LOSSLESS_LEVEL,
  packMaterial,
  packOrm,
  packOrmPixels,
} from "../src/pack";
import { loadMaterialsManifest } from "../src/schema";
import { materialsYamlPath } from "../src/paths";
import { horizontalGradient, noiseImage, pngBuffer, solidImage } from "./helpers";

const spec = loadMaterialsManifest(materialsYamlPath("chua-mot-cot")).materials[0]!;

describe("ORM channel packing (R=AO, G=Roughness, B=Metalness)", () => {
  it("writes each input into its exact channel", () => {
    const ao = solidImage(2, 2, [10, 10, 10]);
    const roughness = solidImage(2, 2, [20, 20, 20]);
    const metalness = solidImage(2, 2, [30, 30, 30]);
    const orm = packOrmPixels(ao, roughness, metalness);
    for (let pixel = 0; pixel < 4; pixel += 1) {
      expect(orm.data[pixel * 3]).toBe(10);
      expect(orm.data[pixel * 3 + 1]).toBe(20);
      expect(orm.data[pixel * 3 + 2]).toBe(30);
    }
  });

  it("fills a constant metalness channel for dielectrics", () => {
    const ao = solidImage(1, 1, [64, 64, 64]);
    const roughness = solidImage(1, 1, [200, 200, 200]);
    expect([...(packOrmPixels(ao, roughness, 0).data)]).toEqual([64, 200, 0]);
    expect([...(packOrmPixels(ao, roughness, 0.5).data)]).toEqual([64, 200, 128]);
    expect([...(packOrmPixels(ao, roughness, 1).data)]).toEqual([64, 200, 255]);
  });

  it("decodes PNG inputs and packs them through sharp", async () => {
    const ao = await pngBuffer(solidImage(4, 4, [12, 12, 12]));
    const roughness = await pngBuffer(horizontalGradient(4, 4));
    const orm = await packOrm({ ao, roughness, metalness: 0 });
    expect(orm.width).toBe(4);
    expect(orm.height).toBe(4);
    for (let pixel = 0; pixel < 16; pixel += 1) {
      expect(orm.data[pixel * 3]).toBe(12);
      expect(orm.data[pixel * 3 + 2]).toBe(0);
    }
    expect(orm.data[1]).toBe(60);
    expect(orm.data[(3) * 3 + 1]).toBe(220);
  });

  it("rejects inputs of different sizes with a clear error", () => {
    const ao = solidImage(4, 4, [1, 1, 1]);
    const roughness = solidImage(2, 2, [1, 1, 1]);
    expect(() => packOrmPixels(ao, roughness, 0)).toThrow(/equal sizes/);
  });
});

describe("WebP export", () => {
  it("keeps ORM channels near-exact and never bleeds into constant metalness", async () => {
    const orm = packOrmPixels(
      noiseImage(64, 64, 7),
      noiseImage(64, 64, 11),
      0,
    );
    const decodedOrm = await decodeRgb(await encodeOrmWebp(orm));
    for (let index = 0; index < orm.data.length; index += 3) {
      expect(Math.abs((decodedOrm.data[index] ?? 0) - (orm.data[index] ?? 0))).toBeLessThanOrEqual(16);
      expect(
        Math.abs((decodedOrm.data[index + 1] ?? 0) - (orm.data[index + 1] ?? 0)),
      ).toBeLessThanOrEqual(16);
      expect(decodedOrm.data[index + 2]).toBe(0);
    }
  });

  it("keeps a flat normal exact and noisy normals within a few degrees", async () => {
    const flat = solidImage(8, 8, [128, 128, 255]);
    const decodedFlat = await decodeRgb(await encodeNormalWebp(flat));
    expect([...decodedFlat.data]).toEqual([...flat.data]);

    const noisy = noiseImage(64, 64, 3);
    const decoded = await decodeRgb(await encodeNormalWebp(noisy));
    for (let index = 0; index < noisy.data.length; index += 1) {
      expect(Math.abs((decoded.data[index] ?? 0) - (noisy.data[index] ?? 0))).toBeLessThanOrEqual(8);
    }
  });

  it("encodes the data maps with the near-lossless (RGB) codec, not lossy YUV", async () => {
    const noisy = noiseImage(64, 64, 5);
    const lossless = await encodeWebp(noisy, { lossless: true });
    const normal = await encodeNormalWebp(noisy);
    expect(normal.length).toBeLessThan(lossless.length);
    expect(DATA_MAP_NEAR_LOSSLESS_LEVEL).toBeLessThan(100);
    // VP8L (lossless bitstream) chunk tag, not VP8 (lossy YUV).
    expect(normal.subarray(12, 16).toString("ascii")).toBe("VP8L");
  });

  it("encodes albedo as WebP close to the calibrated source", async () => {
    const albedo = solidImage(16, 16, [120, 100, 80]);
    const buffer = await encodeAlbedoWebp(albedo);
    const decoded = await decodeRgb(buffer);
    for (let index = 0; index < decoded.data.length; index += 3) {
      expect(Math.abs((decoded.data[index] ?? 0) - 120)).toBeLessThanOrEqual(6);
      expect(Math.abs((decoded.data[index + 1] ?? 0) - 100)).toBeLessThanOrEqual(6);
      expect(Math.abs((decoded.data[index + 2] ?? 0) - 80)).toBeLessThanOrEqual(6);
    }
    const metadata = await sharp(buffer).metadata();
    expect(metadata.format).toBe("webp");
  });

  it("packs a full material into three WebP buffers", async () => {
    const size = 16;
    const packed = await packMaterial(spec, {
      albedo: solidImage(size, size, [90, 70, 50]),
      normal: solidImage(size, size, [128, 128, 255]),
      ao: solidImage(size, size, [230, 230, 230]),
      roughness: solidImage(size, size, [200, 200, 200]),
    });
    const orm = await decodeRgb(packed.orm);
    expect(orm.data[0]).toBe(230);
    expect(orm.data[1]).toBe(200);
    expect(orm.data[2]).toBe(0);
    for (const buffer of [packed.albedo, packed.normal, packed.orm]) {
      expect((await sharp(buffer).metadata()).format).toBe("webp");
    }
  });
});
