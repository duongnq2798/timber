import { describe, expect, it } from "vitest";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { pavilionSpec } from "@/geometry/pavilion";

const building = getBuilding();
const spec = pavilionSpec(building);

function withColumnCount(value: number): Building {
  return {
    ...building,
    params: {
      ...building.params,
      "pavilion.columns": { ...building.params["pavilion.columns"], value },
    },
  };
}

describe("pavilionSpec", () => {
  it("has four large columns at the corners", () => {
    const large = spec.columns.filter((column) => column.kind === "large");
    expect(large).toHaveLength(4);
    expect(large.every((column) => column.radius === 0.11)).toBe(true);

    const corners = large
      .map((column) => column.pos)
      .map(([x, z]) => `${x},${z}`)
      .sort();
    expect(corners).toEqual(["1.5,1.5", "1.5,-1.5", "-1.5,1.5", "-1.5,-1.5"].sort());
  });

  it("has four secondary columns at the mid-sides", () => {
    const secondary = spec.columns.filter((column) => column.kind === "secondary");
    expect(secondary).toHaveLength(4);
    expect(secondary.every((column) => column.radius === 0.08)).toBe(true);

    const mids = secondary
      .map((column) => column.pos)
      .map(([x, z]) => `${x},${z}`)
      .sort();
    expect(mids).toEqual(["0,1.5", "0,-1.5", "1.5,0", "-1.5,0"].sort());
  });

  it("has as many columns as the cited pavilion.columns value", () => {
    expect(spec.columns).toHaveLength(p(building, "pavilion.columns"));
  });

  it("throws a clear error when pavilion.columns is not 8 or 4", () => {
    expect(() => pavilionSpec(withColumnCount(6))).toThrow(/Unsupported pavilion\.columns value: 6/);
  });

  it("sets baseY to 4.7 and eaveY to 6.9", () => {
    expect(spec.baseY).toBe(4.7);
    expect(spec.eaveY).toBe(6.9);
  });

  it("joins the corner columns with four ring beams at eaveY", () => {
    expect(spec.beams).toHaveLength(4);
    for (const beam of spec.beams) {
      expect(beam.from[1]).toBe(6.9);
      expect(beam.to[1]).toBe(6.9);
      const [x1, , z1] = beam.from;
      const [x2, , z2] = beam.to;
      expect(Math.abs(x1)).toBe(1.5);
      expect(Math.abs(x2)).toBe(1.5);
      expect(Math.abs(z1)).toBe(1.5);
      expect(Math.abs(z2)).toBe(1.5);
    }
  });
});
