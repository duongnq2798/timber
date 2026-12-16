import { describe, expect, it } from "vitest";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import {
  balusterLayout,
  bracketLayout,
  pavilionSpec,
  railingHalf,
  railingSpec,
} from "@/geometry/pavilion";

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
    expect(corners).toEqual(["1.2,1.2", "1.2,-1.2", "-1.2,1.2", "-1.2,-1.2"].sort());
  });

  it("has four secondary columns at the mid-sides", () => {
    const secondary = spec.columns.filter((column) => column.kind === "secondary");
    expect(secondary).toHaveLength(4);
    expect(secondary.every((column) => column.radius === 0.08)).toBe(true);

    const mids = secondary
      .map((column) => column.pos)
      .map(([x, z]) => `${x},${z}`)
      .sort();
    expect(mids).toEqual(["0,1.2", "0,-1.2", "1.2,0", "-1.2,0"].sort());
  });

  it("has as many columns as the cited pavilion.columns value", () => {
    expect(spec.columns).toHaveLength(p(building, "pavilion.columns"));
  });

  it("throws a clear error when pavilion.columns is not 8 or 4", () => {
    expect(() => pavilionSpec(withColumnCount(6))).toThrow(/Unsupported pavilion\.columns value: 6/);
  });

  it("sets baseY to 4.2 and eaveY to 6.4", () => {
    expect(spec.baseY).toBe(4.2);
    expect(spec.eaveY).toBe(6.4);
  });

  it("adds two interior cross beams joining the mid-side columns", () => {
    expect(spec.interiorBeams).toHaveLength(2);
    const alongZ = spec.interiorBeams.find(
      (beam) => beam.from[0] === 0 && beam.to[0] === 0,
    );
    const alongX = spec.interiorBeams.find(
      (beam) => beam.from[2] === 0 && beam.to[2] === 0,
    );
    expect(alongZ).toBeDefined();
    expect(alongX).toBeDefined();
    expect(alongZ!.from[2]).toBeCloseTo(-1.2, 6);
    expect(alongZ!.to[2]).toBeCloseTo(1.2, 6);
    expect(alongX!.from[0]).toBeCloseTo(-1.2, 6);
    expect(alongX!.to[0]).toBeCloseTo(1.2, 6);
    // Both span the centre of the pavilion, not the perimeter.
    expect(alongZ!.from[0]).toBe(0);
    expect(alongX!.from[2]).toBe(0);
  });

  it("joins the corner columns with four ring beams at eaveY", () => {
    expect(spec.beams).toHaveLength(4);
    for (const beam of spec.beams) {
      expect(beam.from[1]).toBe(6.4);
      expect(beam.to[1]).toBe(6.4);
      const [x1, , z1] = beam.from;
      const [x2, , z2] = beam.to;
      expect(Math.abs(x1)).toBe(1.2);
      expect(Math.abs(x2)).toBe(1.2);
      expect(Math.abs(z1)).toBe(1.2);
      expect(Math.abs(z2)).toBe(1.2);
    }
  });
});

describe("bracketLayout", () => {
  it("puts one carved bracket at every column head", () => {
    const brackets = bracketLayout(spec);
    expect(brackets).toHaveLength(spec.columns.length);
    expect(brackets).toHaveLength(8);
  });

  it("points each bracket radially away from the centre", () => {
    for (const bracket of bracketLayout(spec)) {
      expect(Math.hypot(...bracket.outward)).toBeCloseTo(1, 6);
      expect(Number.isFinite(bracket.rotationY)).toBe(true);
      expect(bracket.position[1]).toBeCloseTo(spec.eaveY - 0.06, 6);
      // A Y rotation of theta sends local +x to (cos, 0, -sin).
      expect(Math.cos(bracket.rotationY)).toBeCloseTo(bracket.outward[0], 6);
      expect(-Math.sin(bracket.rotationY)).toBeCloseTo(bracket.outward[1], 6);
    }
  });
});

describe("balusterLayout", () => {
  const half = railingHalf(building);
  const baseY = spec.baseY;
  const balusters = balusterLayout(building, half, baseY);

  it("replaces the box posts with many turned balusters", () => {
    expect(balusters.length).toBeGreaterThan(30);
    expect(balusters.length).toBeGreaterThan(8);
  });

  it("stands every baluster on the floor at the railing height", () => {
    const { height } = railingSpec(building);
    expect(height).toBeCloseTo(p(building, "walls.railingHeight"), 6);
    for (const baluster of balusters) {
      expect(baluster.position[1]).toBe(baseY);
      expect(baluster.scale[1]).toBeCloseTo(height, 6);
    }
  });

  it("opens the entrance side wide enough for the whole stair head", () => {
    const { openingWidth } = railingSpec(building);
    expect(openingWidth).toBeGreaterThanOrEqual(p(building, "steps.width"));
    const entrance = balusters.filter(
      (baluster) =>
        Math.abs(baluster.position[2] + half) < 1e-6 &&
        Math.abs(baluster.position[0]) < openingWidth / 2,
    );
    expect(entrance).toHaveLength(0);
  });
});

describe("railingSpec", () => {
  it("keeps the balustrade at a realistic 0.70–0.80 m and the opening >= stair width", () => {
    const railing = railingSpec(building);
    expect(railing.height).toBeGreaterThanOrEqual(0.65);
    expect(railing.height).toBeGreaterThanOrEqual(0.7);
    expect(railing.height).toBeLessThanOrEqual(0.8);
    expect(railing.openingWidth).toBeGreaterThanOrEqual(p(building, "steps.width"));
    expect(railing.openingWidth).toBeGreaterThanOrEqual(1.4);
  });
});
