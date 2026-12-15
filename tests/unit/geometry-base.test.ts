import { describe, expect, it } from "vitest";
import { getBuilding } from "@/lib/data/load";
import { POND_BANK_THICKNESS, pondSpec } from "@/geometry/pond";
import { pillarSpec } from "@/geometry/pillar";
import { floorSpec } from "@/geometry/floor";
import { strutsSpec } from "@/geometry/struts";
import { stepsSpec } from "@/geometry/steps";

const building = getBuilding();

describe("pondSpec", () => {
  it("uses the cited pond side and bank height", () => {
    const spec = pondSpec(building);
    expect(spec.side).toBeCloseTo(16, 6);
    expect(spec.bankHeight).toBeCloseTo(1.0, 6);
  });
});

describe("pillarSpec", () => {
  it("has a 0.6 m radius and 4 m height", () => {
    const spec = pillarSpec(building);
    expect(spec.radius).toBeCloseTo(0.6, 6);
    expect(spec.height).toBeCloseTo(4, 6);
  });

  it("stacks two blocks that cover [0, 4] without a gap", () => {
    const spec = pillarSpec(building);
    expect(spec.blocks).toHaveLength(2);
    expect(spec.blocks[0].y0).toBeCloseTo(0, 6);
    expect(spec.blocks[spec.blocks.length - 1].y1).toBeCloseTo(4, 6);
    for (let i = 1; i < spec.blocks.length; i += 1) {
      expect(spec.blocks[i].y0).toBeCloseTo(spec.blocks[i - 1].y1, 6);
    }
  });
});

describe("floorSpec", () => {
  it("sits at pillar height plus the floor zone, 3.6 m square", () => {
    const spec = floorSpec(building);
    expect(spec.topY).toBeCloseTo(4.7, 6);
    expect(spec.side).toBeCloseTo(3.6, 6);
  });
});

describe("strutsSpec", () => {
  it("has eight roots on the pillar surface at y = 3.1", () => {
    const { roots } = strutsSpec(building);
    expect(roots).toHaveLength(8);
    for (const root of roots) {
      expect(Math.hypot(root[0], root[2])).toBeCloseTo(0.6, 6);
      expect(root[1]).toBeCloseTo(3.1, 6);
    }
  });

  it("has eight tips under the floor on the 3 m column grid", () => {
    const { tips } = strutsSpec(building);
    const floor = floorSpec(building);
    const tipY = floor.topY - floor.thickness;
    expect(tips).toHaveLength(8);
    for (const tip of tips) {
      expect(tip[1]).toBeCloseTo(tipY, 6);
    }

    const half = 1.5;
    const corners = tips.filter(
      ([x, , z]) =>
        Math.abs(Math.abs(x) - half) < 1e-6 && Math.abs(Math.abs(z) - half) < 1e-6,
    );
    const midSides = tips.filter(
      ([x, , z]) =>
        (Math.abs(x) < 1e-6 && Math.abs(Math.abs(z) - half) < 1e-6) ||
        (Math.abs(z) < 1e-6 && Math.abs(Math.abs(x) - half) < 1e-6),
    );
    expect(corners).toHaveLength(4);
    expect(midSides).toHaveLength(4);
  });
});

describe("stepsSpec", () => {
  it("has thirteen 1.4 m steps rising to the floor edge", () => {
    const spec = stepsSpec(building);
    const floor = floorSpec(building);
    expect(spec.count).toBe(13);
    expect(spec.width).toBeCloseTo(1.4, 6);
    expect(spec.riser).toBeCloseTo((4.7 - 1.0) / 13, 6);
    // The top step's inner edge lands at the floor edge, z = -1.8.
    expect(spec.startZ + spec.count * spec.tread).toBeCloseTo(-1.8, 6);
    expect(spec.startZ + spec.count * spec.tread).toBeCloseTo(-floor.side / 2, 6);
  });

  it("lands its lowest step on the pond bank", () => {
    const spec = stepsSpec(building);
    const bankInnerZ = pondSpec(building).side / 2 - POND_BANK_THICKNESS;
    expect(spec.startZ).toBeCloseTo(-bankInnerZ, 6);
    expect(spec.tread).toBeCloseTo(
      (bankInnerZ - floorSpec(building).side / 2) / spec.count,
      6,
    );
  });
});
