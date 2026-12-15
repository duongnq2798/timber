import { describe, expect, it } from "vitest";
import { getSource } from "@/lib/data/load";
import { DEFAULT_ERA_ID, getEra, getEras } from "@/lib/timeline";

describe("timeline eras", () => {
  it("lists the eras in year order", () => {
    expect(getEras().map((era) => era.year)).toEqual([
      1049, 1105, 1249, 1665, 1847, 1884, 1954, 1955, 1962, 2026,
    ]);
  });

  it("resolves every source id", () => {
    for (const era of getEras()) {
      expect(era.sourceIds.length).toBeGreaterThan(0);
      for (const id of era.sourceIds) {
        expect(getSource(id).id).toBe(id);
      }
    }
  });

  it("marks the 1954 era as destroyed", () => {
    expect(getEra("destroyed").scene.structure).toBe("destroyed");
  });

  it("uses night lighting for the destroyed era and day for today", () => {
    expect(getEra("destroyed").scene.lighting).toBe("night");
    expect(getEra("today").scene.lighting).toBe("day");
  });

  it("returns a copy that callers cannot use to mutate the cache", () => {
    const eras = getEras();
    eras.length = 0;
    expect(getEras().length).toBe(10);
  });

  it("gives every undocumented era a bilingual form note", () => {
    for (const era of getEras()) {
      if (!era.formDocumented) {
        expect(era.formNote?.vi.trim().length).toBeGreaterThan(0);
        expect(era.formNote?.en.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("does not attribute the 1954 destruction", () => {
    for (const era of getEras()) {
      expect(era.caption.vi).not.toMatch(/French|quân Pháp|thực dân Pháp/);
      expect(era.caption.en).not.toMatch(/French|quân Pháp|thực dân Pháp/);
    }
  });

  it("throws on an unknown era id", () => {
    expect(() => getEra("nope")).toThrow();
  });

  it("defaults to today", () => {
    expect(DEFAULT_ERA_ID).toBe("today");
    expect(getEra(DEFAULT_ERA_ID).id).toBe("today");
  });
});
