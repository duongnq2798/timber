import { describe, expect, it } from "vitest";
import { BuildingSchema, PARAM_KEYS } from "@/lib/data/schema";
import { getBuilding, getSources, getSource, p } from "@/lib/data/load";
import buildingJson from "../../data/chua-mot-cot.json";

describe("data contracts", () => {
  it("getBuilding() parses against BuildingSchema", () => {
    expect(() => getBuilding()).not.toThrow();
  });

  it("every ParamKey is present on the building", () => {
    const b = getBuilding();
    expect(Object.keys(b.params).sort()).toEqual([...PARAM_KEYS].sort());
  });

  it("carries the exact cited values from the plan", () => {
    const b = getBuilding();
    expect(p(b, "pillar.diameter")).toBe(1.2);
    expect(p(b, "pillar.height")).toBe(4);
    expect(p(b, "pavilion.side")).toBe(3);
    expect(p(b, "steps.count")).toBe(13);
    expect(p(b, "steps.width")).toBe(1.4);
    expect(p(b, "pond.side")).toBe(16);
    expect(p(b, "pavilion.columns")).toBe(8);
    expect(p(b, "struts.count")).toBe(8);
  });

  it("gives every parameter at least one source id that resolves", () => {
    const b = getBuilding();
    for (const key of PARAM_KEYS) {
      const param = b.params[key];
      expect(param.sourceIds.length).toBeGreaterThan(0);
      for (const id of param.sourceIds) {
        expect(() => getSource(id)).not.toThrow();
        expect(getSource(id).id).toBe(id);
      }
    }
  });

  it("loads a non-empty bibliography", () => {
    const sources = getSources();
    expect(sources.length).toBeGreaterThanOrEqual(11);
    expect(sources.map((s) => s.id)).toContain("nhandan-2010");
    expect(sources.map((s) => s.id)).toContain("hocquard-1884");
  });

  it("throws when asked for an unknown source id", () => {
    expect(() => getSource("does-not-exist")).toThrow();
  });

  it("requires a bilingual note on every estimated parameter", () => {
    const b = getBuilding();
    for (const key of PARAM_KEYS) {
      const param = b.params[key];
      if (param.status === "estimated") {
        expect(param.note?.vi.trim().length).toBeGreaterThan(0);
        expect(param.note?.en.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("rejects a building whose estimated parameter lacks a note", () => {
    const clone = structuredClone(buildingJson) as unknown as {
      params: Record<string, Record<string, unknown>>;
    };
    delete clone.params["roof.eaveSide"].note;
    expect(() => BuildingSchema.parse(clone)).toThrow();
  });
});
