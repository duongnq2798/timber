import { describe, expect, it } from "vitest";
import { PARAM_KEYS } from "@/lib/data/schema";
import { EXPLODE_ORDER, PARTS, type PartId } from "@/geometry/parts";

const ALL_PART_IDS: PartId[] = [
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
];

describe("building parts", () => {
  it("defines all twelve part ids", () => {
    expect(Object.keys(PARTS).sort()).toEqual([...ALL_PART_IDS].sort());
  });

  it("references only real ParamKeys from each part", () => {
    const valid = new Set<string>(PARAM_KEYS);
    for (const part of Object.values(PARTS)) {
      for (const key of part.paramKeys) {
        expect(valid.has(key)).toBe(true);
      }
    }
  });

  it("orders explode offsets bottom to top with strictly increasing height", () => {
    let previousY = -Infinity;
    for (const id of EXPLODE_ORDER) {
      const y = PARTS[id].explodeOffset[1];
      expect(y).toBeGreaterThan(previousY);
      previousY = y;
    }
  });

  it("covers all twelve parts in EXPLODE_ORDER", () => {
    expect(EXPLODE_ORDER).toHaveLength(ALL_PART_IDS.length);
    expect([...EXPLODE_ORDER].sort()).toEqual([...ALL_PART_IDS].sort());
    expect(new Set(EXPLODE_ORDER).size).toBe(ALL_PART_IDS.length);
  });

  it("keeps the pond as the base and lifts the steps too", () => {
    expect(PARTS.pond.explodeOffset).toEqual([0, 0, 0]);
    expect(PARTS.steps.explodeOffset[1]).toBeGreaterThan(0);
    for (const id of ALL_PART_IDS) {
      if (id === "pond") continue;
      expect(PARTS[id].explodeOffset[1], id).toBeGreaterThan(0);
    }
  });
});
