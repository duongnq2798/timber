import { describe, expect, it } from "vitest";
import { PARTS } from "@/geometry/parts";
import {
  easeInOutCubic,
  partPosition,
  visibleParts,
} from "@/scene/ChuaMotCot";

describe("scene assembly", () => {
  it("leaves a part at the origin when it is not exploded", () => {
    expect(partPosition("roofTiles", 0)).toEqual([0, 0, 0]);
  });

  it("moves a part by its explode offset at full explosion", () => {
    expect(partPosition("roofTiles", 1)).toEqual(PARTS.roofTiles.explodeOffset);
  });

  it("keeps only the water, stairs, pillar and struts in the destroyed era", () => {
    expect(visibleParts("destroyed")).toEqual([
      "pond",
      "steps",
      "pillar",
      "struts",
    ]);
  });

  it("keeps every part in the intact era", () => {
    expect(visibleParts("intact")).toEqual(
      expect.arrayContaining([
        "pond",
        "steps",
        "pillar",
        "struts",
        "floorFrame",
        "columns",
        "beams",
        "walls",
        "roofFrame",
        "roofTiles",
        "dauDao",
        "ridgeOrnament",
      ]),
    );
  });
});

describe("explode easing", () => {
  it("pins both ends so a jump still lands exactly exploded", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
  });

  it("is symmetric about the midpoint", () => {
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(0.25)).toBeCloseTo(0.0625, 10);
    expect(easeInOutCubic(0.75)).toBeCloseTo(0.9375, 10);
    expect(easeInOutCubic(0.25) + easeInOutCubic(0.75)).toBeCloseTo(1, 10);
  });

  it("eases in and out rather than moving linearly", () => {
    expect(easeInOutCubic(0.1)).toBeLessThan(0.1);
    expect(easeInOutCubic(0.9)).toBeGreaterThan(0.9);
  });

  it("clamps inputs outside 0..1", () => {
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(2)).toBe(1);
  });
});
