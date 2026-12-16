import { describe, expect, it } from "vitest";
import { getBuilding, p } from "@/lib/data/load";
import { derived } from "@/geometry/derived";
import { gateSpec } from "@/geometry/gate";
import { stepsLayout } from "@/geometry/steps";

const building = getBuilding();
const d = derived(building);
const gate = gateSpec(building);
const steps = stepsLayout(building);

describe("gateSpec", () => {
  it("models two carved leaves at the stair-foot width and height", () => {
    expect(gate.leafCount).toBe(2);
    expect(gate.leaves).toHaveLength(2);
    expect(gate.width).toBeCloseTo(p(building, "steps.width"), 12);
    expect(gate.width).toBeCloseTo(1.4, 12);
    expect(gate.height).toBeCloseTo(1.6, 12);
    expect(gate.leafWidth).toBeCloseTo(0.68, 2);
    expect(gate.leafHeight).toBeCloseTo(1.6, 12);
  });

  it("spans the stair width with two mirrored leaves hinged at the posts", () => {
    const xs = gate.leaves.map((leaf) => leaf.hinge[0]).sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(-gate.width / 2, 12);
    expect(xs[1]).toBeCloseTo(gate.width / 2, 12);
    // Closed, the two leaves span almost exactly the 1.4 m stair width.
    expect(2 * gate.leafWidth).toBeLessThanOrEqual(gate.width);
    expect(2 * gate.leafWidth).toBeGreaterThanOrEqual(gate.width * 0.95);
    // Posts stand outside the stair width at the same hinges.
    for (const post of gate.posts) {
      expect(Math.abs(post.position[0])).toBeCloseTo(gate.width / 2, 12);
      expect(post.position[1] - post.size[1] / 2).toBeCloseTo(gate.bankTopY, 12);
      expect(post.finialBaseY).toBeGreaterThan(gate.bankTopY);
      expect(post.finialHeight).toBeGreaterThan(0);
    }
  });

  it("sits at the stair foot and leaves the steps clear", () => {
    expect(gate.stairStartZ).toBeCloseTo(steps.startZ, 12);
    expect(Math.abs(gate.hingeZ - steps.startZ)).toBeLessThanOrEqual(0.3);
    for (const leaf of gate.leaves) {
      // The stair occupies z >= startZ above the bank; every open leaf stays
      // on the walkway side (z < startZ) and above the bank top.
      expect(leaf.max[2]).toBeLessThan(steps.startZ);
      expect(leaf.min[1]).toBeCloseTo(gate.bankTopY, 12);
      // Open outward, back along the walkway.
      expect(leaf.rotationY).not.toBe(0);
      if (leaf.sign > 0) {
        expect(leaf.max[0]).toBeGreaterThan(gate.width / 2);
      } else {
        expect(leaf.min[0]).toBeLessThan(-gate.width / 2);
      }
    }
    for (const post of gate.posts) {
      expect(post.position[2] + post.size[2] / 2).toBeLessThan(steps.startZ);
    }
  });

  it("keeps the gate below the floor and above the bank", () => {
    expect(gate.topY).toBeLessThan(d.floorTopY);
    expect(gate.topY).toBeGreaterThan(gate.bankTopY + gate.height);
  });
});
