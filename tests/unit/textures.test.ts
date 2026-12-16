import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  MAX_TEXTURE_SIZE,
  TEXTURE_FILES,
  normalFromHeightMap,
} from "@/geometry/textures";

function makeHeightData(width: number, height: number): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4;
      const value = Math.round(128 + 80 * Math.sin((x / width) * Math.PI * 2) * Math.cos((y / height) * Math.PI * 2));
      data[offset] = value;
      data[offset + 1] = value;
      data[offset + 2] = value;
      data[offset + 3] = 255;
    }
  }
  return data;
}

function heightTexture(width: number, height: number): THREE.DataTexture {
  return new THREE.DataTexture(
    makeHeightData(width, height),
    width,
    height,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
}

describe("normalFromHeightMap", () => {
  it("reads the source dimensions instead of a hard-coded texture size", () => {
    const square = normalFromHeightMap(heightTexture(16, 16), 4);
    expect(square.image.width).toBe(16);
    expect(square.image.height).toBe(16);

    const wide = normalFromHeightMap(heightTexture(32, 8), 4);
    expect(wide.image.width).toBe(32);
    expect(wide.image.height).toBe(8);
    expect((wide.image.data as Uint8Array).length).toBe(32 * 8 * 4);

    const tall = normalFromHeightMap(heightTexture(8, 24), 4);
    expect(tall.image.width).toBe(8);
    expect(tall.image.height).toBe(24);
  });

  it("returns a linear RGBA normal map with unit-length normals", () => {
    const source = heightTexture(16, 16);
    const normal = normalFromHeightMap(source, 5);
    expect(normal.colorSpace).toBe(THREE.NoColorSpace);
    const data = normal.image.data as Uint8Array;
    expect(data.length).toBe(16 * 16 * 4);
    for (let i = 0; i < data.length; i += 4 * 17) {
      expect(data[i + 3]).toBe(255);
      const x = (data[i] / 255) * 2 - 1;
      const y = (data[i + 1] / 255) * 2 - 1;
      const z = (data[i + 2] / 255) * 2 - 1;
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 1);
      expect(z).toBeGreaterThan(0);
    }
  });

  it("does not just copy the source luminance", () => {
    const source = heightTexture(16, 16);
    const normal = normalFromHeightMap(source, 5);
    expect(Array.from(normal.image.data as Uint8Array)).not.toEqual(
      Array.from(source.image.data as Uint8Array),
    );
  });
});

describe("texture registry", () => {
  it("lists unique WebP files under the 1024 px guardrail", () => {
    const files = Object.values(TEXTURE_FILES);
    expect(new Set(files).size).toBe(files.length);
    for (const file of files) {
      expect(file).toMatch(/\.webp$/);
    }
    expect(MAX_TEXTURE_SIZE).toBe(1024);
  });
});
