import { describe, expect, it } from "vitest";
import { PARTS } from "@/geometry/parts";
import { partPosition, visibleParts } from "@/scene/ChuaMotCot";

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
