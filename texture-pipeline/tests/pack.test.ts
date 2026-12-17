import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { decodeRgb } from "../src/calibrate";
import {
  encodeAlbedoWebp,
  encodeNormalWebp,
  encodeOrmWebp,
  packMaterial,
  packOrm,
  packOrmPixels,
} from "../src/pack";
import { loadMaterialsManifest } from "../src/schema";
import { materialsYamlPath } from "../src/paths";
import { horizontalGradient, pngBuffer, solidImage } from "./helpers";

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
  it("keeps ORM and normal channels byte-exact with lossless WebP", async () => {
    const orm = packOrmPixels(
      solidImage(8, 8, [17, 17, 17]),
      horizontalGradient(8, 8),
      0,
    );
    const ormBuffer = await encodeOrmWebp(orm);
    const decodedOrm = await decodeRgb(ormBuffer);
    expect([...decodedOrm.data]).toEqual([...orm.data]);

    const normal = solidImage(8, 8, [128, 128, 255]);
    const normalBuffer = await encodeNormalWebp(normal);
    const decodedNormal = await decodeRgb(normalBuffer);
    expect([...decodedNormal.data]).toEqual([...normal.data]);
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
