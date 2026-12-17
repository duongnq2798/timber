import { describe, expect, it } from "vitest";
import { assemblyDimensions, loadBuildingData } from "../src/load-data";
import {
  DAU_DAO_PROFILE,
  gableSpecs,
  mainSlopePoint,
  skirtPoint,
  ridgeOrnamentSpec,
} from "../src/roof-curve";

const data = loadBuildingData();
const d = assemblyDimensions(data);

describe("roof surface", () => {
  it("passes through the ridge and eave datums", () => {
    expect(mainSlopePoint(0, 0, 1, d)[2]).toBeCloseTo(d.roofRidgeZ, 6);
    expect(mainSlopePoint(0, d.roofEaveHalf, 1, d)[2]).toBeCloseTo(d.eaveZ, 6);
    expect(mainSlopePoint(1, d.roofEaveHalf, 1, d)[2]).toBeCloseTo(
      d.eaveZ + d.roofCornerLift,
      6,
    );
    expect(skirtPoint(0, 0, 1, d)[2]).toBeCloseTo(d.eaveZ, 6);
    expect(skirtPoint(0, 1, 1, d)[2]).toBeCloseTo(d.roofGableBaseZ, 6);
  });

  it("meets the gable base at the rake line and the skirt top", () => {
    const main = mainSlopePoint(1, d.roofRidgeHalf, 1, d);
    const skirt = skirtPoint(1, 1, 1, d);
    expect(main[0]).toBeCloseTo(d.roofRidgeHalf, 6);
    expect(main[2]).toBeCloseTo(d.roofGableBaseZ, 6);
    expect(skirt[0]).toBeCloseTo(d.roofRidgeHalf, 6);
    expect(skirt[1]).toBeCloseTo(d.roofRidgeHalf, 6);
    expect(skirt[2]).toBeCloseTo(d.roofGableBaseZ, 6);
  });

  it("matches the hip line between the main slope and the end skirt", () => {
    const t = 0.5;
    const depth = d.roofRidgeHalf + (d.roofEaveHalf - d.roofRidgeHalf) * t;
    const main = mainSlopePoint(1, depth, 1, d);
    const skirt = skirtPoint(1, t, 1, d);
    expect(main[0]).toBeCloseTo(depth, 6);
    expect(main[1]).toBeCloseTo(depth, 6);
    expect(main[2]).toBeCloseTo(skirt[2], 6);
  });

  it("builds two gable specs with the medallion below the apex", () => {
    const gables = gableSpecs(d);
    expect(gables).toHaveLength(2);
    expect(gables.map((g) => g.sign).sort()).toEqual([-1, 1]);
    for (const gable of gables) {
      expect(gable.baseZ).toBeCloseTo(d.roofGableBaseZ, 6);
      expect(gable.apexZ).toBeCloseTo(d.roofRidgeZ, 6);
      expect(gable.medallionCenterZ).toBeLessThan(gable.apexZ);
      expect(gable.medallionCenterZ).toBeGreaterThan(gable.baseZ);
    }
  });

  it("derives the ridge ornament sizes from the cited parameters", () => {
    const spec = ridgeOrnamentSpec(d);
    expect(spec.halfLength).toBeCloseTo(d.ridgeOrnamentLength / 2, 6);
    expect(spec.moonOuter).toBeCloseTo(d.ridgeMoonDiameter / 2, 6);
    expect(spec.flameHeight).toBeCloseTo(d.ridgeOrnamentHeight, 6);
    expect(spec.moonCenterZ + spec.moonOuter).toBeLessThanOrEqual(
      d.roofRidgeZ + d.ridgeOrnamentHeight,
    );
    expect(spec.dragonBaseX - spec.dragonLength).toBeGreaterThan(spec.flameHalfWidth);
  });

  it("keeps the đầu đao profile rising monotonically", () => {
    for (let i = 1; i < DAU_DAO_PROFILE.length; i += 1) {
      const prev = DAU_DAO_PROFILE[i - 1];
      const next = DAU_DAO_PROFILE[i];
      expect(prev).toBeDefined();
      expect(next).toBeDefined();
      if (prev === undefined || next === undefined) continue;
      expect(next[0]).toBeGreaterThanOrEqual(prev[0]);
      expect(next[1]).toBeGreaterThanOrEqual(prev[1]);
    }
  });
});
