import { describe, expect, it } from "vitest";
import {
  deltaE,
  deltaE2000,
  deltaE76,
  labToSrgb8,
  linearToSrgb8,
  srgb8ToLab,
  srgb8ToLinear,
  srgb8ToXyz,
  xyzToLab,
  xyzToSrgb8,
} from "../src/color";

describe("sRGB <-> linear <-> XYZ <-> Lab", () => {
  it("converts sRGB channels to linear light and back", () => {
    expect(srgb8ToLinear(0)).toBeCloseTo(0, 6);
    expect(srgb8ToLinear(255)).toBeCloseTo(1, 6);
    expect(srgb8ToLinear(128)).toBeCloseTo(0.21586, 4);
    for (const channel of [0, 32, 128, 200, 255]) {
      expect(linearToSrgb8(srgb8ToLinear(channel))).toBe(channel);
    }
  });

  it("maps white, black and mid grey to the standard Lab values", () => {
    const white = srgb8ToLab([255, 255, 255]);
    expect(white[0]).toBeCloseTo(100, 2);
    expect(white[1]).toBeCloseTo(0, 2);
    expect(white[2]).toBeCloseTo(0, 2);
    expect(srgb8ToLab([0, 0, 0])).toEqual([0, 0, 0]);
    const grey = srgb8ToLab([128, 128, 128]);
    expect(grey[0]).toBeCloseTo(53.585, 2);
    expect(grey[1]).toBeCloseTo(0, 2);
    expect(grey[2]).toBeCloseTo(0, 2);
  });

  it("maps pure red to the D65 Lab reference", () => {
    const red = srgb8ToLab([255, 0, 0]);
    expect(red[0]).toBeCloseTo(53.24, 1);
    expect(red[1]).toBeCloseTo(80.09, 1);
    expect(red[2]).toBeCloseTo(67.2, 1);
  });

  it("round-trips sRGB through XYZ and Lab within one 8-bit step", () => {
    for (const rgb of [
      [32, 26, 21],
      [80, 78, 72],
      [66, 36, 26],
      [30, 52, 42],
      [19, 30, 26],
    ] as [number, number, number][]) {
      const back = labToSrgb8(srgb8ToLab(rgb));
      for (let channel = 0; channel < 3; channel += 1) {
        expect(Math.abs((back[channel] ?? 0) - (rgb[channel] ?? 0))).toBeLessThanOrEqual(1);
      }
      const viaXyz = xyzToSrgb8(srgb8ToXyz(rgb));
      expect(viaXyz).toEqual(back);
    }
    const lab = xyzToLab([0.2, 0.3, 0.4]);
    expect(lab[0]).toBeGreaterThan(0);
  });
});

describe("ΔE colour difference", () => {
  it("computes CIE76 Euclidean distance", () => {
    expect(deltaE76([50, 0, 0], [60, 0, 0])).toBeCloseTo(10, 6);
    expect(deltaE76([50, 10, -5], [50, 10, -5])).toBe(0);
  });

  it("matches the Sharma CIEDE2000 reference pairs", () => {
    const pairs: [number[], number[], number][] = [
      [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
      [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
      [[50, 2.8361, -74.02], [50, 0, -82.7485], 3.4412],
      [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
    ];
    for (const [a, b, expected] of pairs) {
      const labA = a as [number, number, number];
      const labB = b as [number, number, number];
      expect(deltaE2000(labA, labB)).toBeCloseTo(expected, 4);
      expect(deltaE2000(labB, labA)).toBeCloseTo(expected, 4);
    }
    expect(deltaE2000([50, 0, 0], [50, 0, 0])).toBe(0);
  });

  it("selects the formula with deltaE", () => {
    const a: [number, number, number] = [50, 20, 10];
    const b: [number, number, number] = [55, 25, 15];
    expect(deltaE(a, b, "cie76")).toBe(deltaE76(a, b));
    expect(deltaE(a, b)).toBe(deltaE2000(a, b));
  });
});
