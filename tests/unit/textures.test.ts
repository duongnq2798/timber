import { describe, expect, it } from "vitest";
import type * as THREE from "three";
import {
  TEXTURE_SIZE,
  brickPattern,
  lacquerGrain,
  lawnCover,
  mossMask,
  normalFromHeightMap,
  stoneMasonry,
  stoneNoise,
  tileAlbedo,
  tileNormal,
  woodGrain,
} from "@/geometry/textures";
import { SCENE } from "@/lib/theme";

function bytes(texture: THREE.DataTexture): Uint8Array {
  return texture.image.data as Uint8Array;
}

function pixel(texture: THREE.DataTexture, index: number): number[] {
  const data = bytes(texture);
  const offset = index * 4;
  return [data[offset], data[offset + 1], data[offset + 2], data[offset + 3]];
}

const generators: { name: string; make: (seed: number) => THREE.DataTexture }[] =
  [
    { name: "woodGrain", make: woodGrain },
    { name: "lacquerGrain", make: lacquerGrain },
    { name: "stoneNoise", make: stoneNoise },
    { name: "stoneMasonry", make: stoneMasonry },
    { name: "brickPattern", make: brickPattern },
    { name: "tileNormal", make: tileNormal },
    { name: "tileAlbedo", make: tileAlbedo },
    { name: "mossMask", make: mossMask },
    { name: "lawnCover", make: lawnCover },
  ];

describe("procedural textures", () => {
  it("uses a power-of-two size of 256 px or less", () => {
    expect(TEXTURE_SIZE).toBeLessThanOrEqual(256);
    expect(Math.log2(TEXTURE_SIZE) % 1).toBe(0);
  });

  for (const { name, make } of generators) {
    describe(name, () => {
      it("is seeded and deterministic", () => {
        const first = bytes(make(42));
        const second = bytes(make(42));
        expect(first.length).toBe(second.length);
        expect(Buffer.compare(Buffer.from(first), Buffer.from(second))).toBe(0);
      });

      it("changes when the seed changes", () => {
        const first = bytes(make(1));
        const second = bytes(make(2));
        expect(Buffer.compare(Buffer.from(first), Buffer.from(second))).not.toBe(
          0,
        );
      });

      it("fills a 256 px RGBA buffer with opaque, in-range values", () => {
        const texture = make(7);
        expect(texture.image.width).toBe(TEXTURE_SIZE);
        expect(texture.image.height).toBe(TEXTURE_SIZE);
        const data = bytes(texture);
        expect(data.length).toBe(TEXTURE_SIZE * TEXTURE_SIZE * 4);
        // Uint8Array is in range by construction; verify the alpha channel is
        // fully opaque and that the buffer is the declared RGBA size.
        let opaque = true;
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] !== 255) {
            opaque = false;
            break;
          }
        }
        expect(opaque).toBe(true);
      });

      it("is not a flat fill", () => {
        const data = bytes(make(9));
        const seen = new Set<number>();
        for (let i = 0; i < data.length && seen.size < 8; i += 4) {
          seen.add(data[i]);
        }
        expect(seen.size).toBeGreaterThan(1);
      });
    });
  }

  it("gives the brick pattern lighter mortar than brick faces", () => {
    const texture = brickPattern(3);
    const data = bytes(texture);
    let light = 0;
    let dark = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 225) {
        light += 1;
      } else if (data[i] < 190) {
        dark += 1;
      }
    }
    expect(light).toBeGreaterThan(0);
    expect(dark).toBeGreaterThan(0);
  });

  it("encodes unit-length normals in tileNormal", () => {
    const texture = tileNormal(5);
    const data = bytes(texture);
    for (let i = 0; i < data.length; i += 4 * 97) {
      const x = (data[i] / 255) * 2 - 1;
      const y = (data[i + 1] / 255) * 2 - 1;
      const z = (data[i + 2] / 255) * 2 - 1;
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 1);
      expect(z).toBeGreaterThan(0);
    }
  });

  it("spreads the moss mask across most of its range", () => {
    const data = bytes(mossMask(11));
    let min = 255;
    let max = 0;
    for (let i = 0; i < data.length; i += 4) {
      min = Math.min(min, data[i]);
      max = Math.max(max, data[i]);
    }
    expect(min).toBeLessThan(40);
    expect(max).toBeGreaterThan(210);
  });

  it("keeps the lawn between the two scene greens", () => {
    const parse = (hex: string) => [
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16),
    ];
    const deep = parse(SCENE.lawnDeep);
    const light = parse(SCENE.lawnLight);
    const data = bytes(lawnCover(17));
    for (let i = 0; i < data.length; i += 4 * 53) {
      // Every pixel is a green with more green than red and more red than blue.
      expect(data[i + 1]).toBeGreaterThan(data[i]);
      expect(data[i]).toBeGreaterThan(data[i + 2]);
      for (let channel = 0; channel < 3; channel += 1) {
        const low = Math.min(deep[channel], light[channel]) - 2;
        const high = Math.max(deep[channel], light[channel]) + 2;
        expect(data[i + channel]).toBeGreaterThanOrEqual(low);
        expect(data[i + channel]).toBeLessThanOrEqual(high);
      }
    }
  });

  it("darkens the tile albedo at the tile edges", () => {
    const size = TEXTURE_SIZE;
    const data = bytes(tileAlbedo(21));
    let edge = 0;
    let middle = 0;
    for (let i = 0; i < 64; i += 1) {
      edge += data[(i * 4 + 0) * 4] + data[(i * 4 + size - 1) * 4];
      middle +=
        data[(i * 4 + size / 2) * 4] +
        data[((size / 2) * size + i * 4) * 4];
    }
    expect(edge).toBeLessThan(middle);
  });

  it("derives a normal map from an existing height map", () => {
    const grain = woodGrain(13);
    const normal = normalFromHeightMap(grain, 6);
    expect(normal.image.width).toBe(TEXTURE_SIZE);
    expect(Array.from(bytes(normal))).not.toEqual(Array.from(bytes(grain)));
    const data = bytes(normal);
    const [r, g, b] = pixel(normal, 0);
    expect(r).toBeGreaterThanOrEqual(0);
    expect(g).toBeGreaterThanOrEqual(0);
    expect(b).toBeGreaterThan(0);
    expect(data.length).toBe(bytes(grain).length);
  });
});
