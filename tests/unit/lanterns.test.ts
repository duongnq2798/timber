import { describe, expect, it } from "vitest";
import { getBuilding, p } from "@/lib/data/load";
import { POND_BANK_THICKNESS } from "@/geometry/pond";
import { dauDaoSpec, roofSpec } from "@/geometry/roofCurve";
import {
  FLOATING_LANTERN_COUNT,
  floatingLanterns,
  hangingLanterns,
  hangingLanternsVisible,
  lanternLightFactor,
} from "@/scene/Lanterns";

describe("hangingLanterns", () => {
  it("hangs one at each đầu đao tip plus one at the stair head", () => {
    const lanterns = hangingLanterns();
    const tips = dauDaoSpec(roofSpec(getBuilding()));
    expect(lanterns).toHaveLength(tips.length + 1);
    for (let i = 0; i < tips.length; i += 1) {
      expect(lanterns[i].position[1]).toBeLessThan(tips[i].tip[1]);
      expect(lanterns[i].position[0]).toBeCloseTo(tips[i].tip[0] * 1.02, 5);
    }
  });

  it("puts a real point light on exactly the two camera-side lanterns", () => {
    const lanterns = hangingLanterns();
    const lit = lanterns.filter((lantern) => lantern.pointLight);
    expect(lit).toHaveLength(2);
    for (const lantern of lit) {
      expect(lantern.position[0]).toBeGreaterThan(0);
    }
  });
});

describe("hangingLanternsVisible", () => {
  it("keeps the hanging lanterns only while the roof exists", () => {
    expect(hangingLanternsVisible("intact")).toBe(true);
    expect(hangingLanternsVisible("destroyed")).toBe(false);
  });
});

describe("floatingLanterns", () => {
  const pondSide = p(getBuilding(), "pond.side");
  const innerWater = pondSide / 2 - POND_BANK_THICKNESS;
  const lanterns = floatingLanterns(20261215);

  it("places twelve hoa đăng on the pond", () => {
    expect(lanterns).toHaveLength(FLOATING_LANTERN_COUNT);
    for (const lantern of lanterns) {
      expect(Math.abs(lantern.x)).toBeLessThan(innerWater);
      expect(Math.abs(lantern.z)).toBeLessThan(innerWater);
    }
  });

  it("is deterministic for a seed", () => {
    expect(floatingLanterns(7)).toEqual(floatingLanterns(7));
    expect(floatingLanterns(7)).not.toEqual(floatingLanterns(8));
  });
});

describe("lanternLightFactor", () => {
  it("is dark before the finale and fully lit at progress 1", () => {
    expect(lanternLightFactor(0.9, 0, 5)).toBe(0);
    expect(lanternLightFactor(0.95, 4, 5)).toBe(0);
    expect(lanternLightFactor(1, 0, 5)).toBe(1);
    expect(lanternLightFactor(1, 4, 5)).toBe(1);
  });

  it("lights the lanterns one by one", () => {
    const early = lanternLightFactor(0.97, 0, 12);
    const late = lanternLightFactor(0.97, 11, 12);
    expect(early).toBeGreaterThan(late);
    expect(late).toBe(0);
  });

  it("clamps outside the finale", () => {
    expect(lanternLightFactor(-1, 0, 5)).toBe(0);
    expect(lanternLightFactor(2, 0, 5)).toBe(1);
  });
});
