import { describe, expect, it } from "vitest";
import { getBuilding } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import {
  dauDaoSpec,
  eaveLift,
  ridgeOrnamentSpec,
  roofSpec,
} from "@/geometry/roofCurve";

describe("eaveLift", () => {
  it("is flat at the middle of the eave", () => {
    expect(eaveLift(0, 0.5)).toBe(0);
  });

  it("lifts the eave by exactly the corner lift at the corners", () => {
    expect(eaveLift(1, 0.5)).toBe(0.5);
    expect(eaveLift(-1, 0.5)).toBe(0.5);
  });

  it("is symmetric about the middle of the eave", () => {
    for (let i = 0; i <= 20; i += 1) {
      const u = -1 + i / 10;
      expect(eaveLift(u, 0.5)).toBeCloseTo(eaveLift(-u, 0.5), 12);
    }
  });

  it("increases monotonically in |u|", () => {
    let previous = -Infinity;
    for (let i = 0; i <= 20; i += 1) {
      const u = i / 20;
      const lift = eaveLift(u, 0.5);
      expect(lift).toBeGreaterThanOrEqual(previous);
      previous = lift;
    }
  });

  it("keeps the middle of the eave nearly straight, curling only at the corners", () => {
    expect(eaveLift(0.5, 0.5)).toBeLessThan(0.075);
  });
});

describe("roofSpec", () => {
  it("derives the roof frame from the cited building parameters", () => {
    expect(roofSpec(getBuilding())).toEqual({
      eaveY: 6.9,
      eaveHalf: 2.1,
      ridgeY: 8.5,
      ridgeHalf: 0.6,
      cornerLift: 0.5,
      ornamentHeight: 0.6,
    });
  });
});

describe("dauDaoSpec", () => {
  const spec = roofSpec(getBuilding());

  it("has one piece per roof corner", () => {
    expect(dauDaoSpec(spec)).toHaveLength(4);
  });

  it("grows each piece exactly out of its hip end", () => {
    for (const piece of dauDaoSpec(spec)) {
      const sx = Math.sign(piece.base[0]);
      const sz = Math.sign(piece.base[2]);
      expect(piece.base[0]).toBeCloseTo(sx * spec.eaveHalf, 6);
      expect(piece.base[1]).toBeCloseTo(spec.eaveY + spec.cornerLift, 6);
      expect(piece.base[2]).toBeCloseTo(sz * spec.eaveHalf, 6);
      // The first sweep sample is the base itself.
      expect(piece.points[0]).toEqual(piece.base);
    }
  });

  it("curls each tip above its base", () => {
    for (const piece of dauDaoSpec(spec)) {
      expect(piece.tip[1]).toBeGreaterThan(piece.base[1]);
    }
  });
});

describe("ridgeOrnamentSpec", () => {
  it("tops out exactly ridge.ornamentHeight above the ridge", () => {
    const spec = roofSpec(getBuilding());
    const ornament = ridgeOrnamentSpec(spec);
    expect(ornament.moonTopY).toBeCloseTo(spec.ridgeY + spec.ornamentHeight, 12);
    expect(ornament.moonTopY).toBeCloseTo(9.1, 12);
  });

  it("follows a changed ornamentHeight instead of a hard-coded size", () => {
    const building = getBuilding();
    const taller: Building = {
      ...building,
      params: {
        ...building.params,
        "ridge.ornamentHeight": {
          ...building.params["ridge.ornamentHeight"],
          value: 0.9,
        },
      },
    };
    const spec = roofSpec(taller);
    const ornament = ridgeOrnamentSpec(spec);
    expect(ornament.moonTopY).toBeCloseTo(spec.ridgeY + 0.9, 12);
  });

  it("places the dragons at the ends of the ridge", () => {
    const spec = roofSpec(getBuilding());
    expect(ridgeOrnamentSpec(spec).dragonBaseX).toBe(spec.ridgeHalf);
    expect(ridgeOrnamentSpec(spec).dragonBaseX).toBe(0.6);
  });
});
