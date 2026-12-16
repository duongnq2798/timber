import { describe, expect, it } from "vitest";
import { getBuilding, p } from "@/lib/data/load";
import { derived } from "@/geometry/derived";
import { gateSpec } from "@/geometry/gate";
import { pondLayout } from "@/geometry/pond";
import { POND_COPING_OVERHANG } from "@/geometry/dimensions";
import { stepsLayout } from "@/geometry/steps";

const building = getBuilding();
const d = derived(building);
const gate = gateSpec(building);
const steps = stepsLayout(building);
const pond = pondLayout(building);

type Box = { min: [number, number, number]; max: [number, number, number] };

function segmentBox(segment: {
  position: [number, number, number];
  size: [number, number, number];
}): Box {
  const min = segment.position.map(
    (value, axis) => value - segment.size[axis] / 2,
  ) as [number, number, number];
  const max = segment.position.map(
    (value, axis) => value + segment.size[axis] / 2,
  ) as [number, number, number];
  return { min, max };
}

function overlaps(a: Box, b: Box, epsilon = 1e-6): boolean {
  return (
    a.min[0] < b.max[0] - epsilon &&
    a.max[0] > b.min[0] + epsilon &&
    a.min[1] < b.max[1] - epsilon &&
    a.max[1] > b.min[1] + epsilon &&
    a.min[2] < b.max[2] - epsilon &&
    a.max[2] > b.min[2] + epsilon
  );
}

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
      expect(post.position[1] - post.size[1] / 2).toBeCloseTo(gate.groundY, 12);
      expect(post.finialBaseY).toBeGreaterThan(gate.groundY);
      expect(post.finialHeight).toBeGreaterThan(0);
    }
  });

  it("sits at the stair foot on the walkway outside the pond bank", () => {
    expect(gate.stairStartZ).toBeCloseTo(steps.startZ, 12);
    expect(gate.groundY).toBeCloseTo(d.bankHeight, 12);
    expect(gate.thresholdY).toBeCloseTo(gate.groundY, 12);
    expect(Math.abs(gate.thresholdY - steps.startY)).toBeLessThanOrEqual(0.05);
    const copingOuterZ = -(d.pondHalf + POND_COPING_OVERHANG);
    // Posts stand just outside the coping outer edge, at the stair foot.
    expect(gate.postZ).toBeLessThan(copingOuterZ);
    expect(Math.abs(gate.postZ - steps.startZ)).toBeLessThanOrEqual(1.0);
    for (const leaf of gate.leaves) {
      // The stair occupies z >= startZ above the bank; every open leaf stays
      // on the walkway side (z < startZ) and above the ground.
      expect(leaf.max[2]).toBeLessThan(steps.startZ);
      expect(leaf.min[1]).toBeCloseTo(gate.groundY, 12);
      // Open outward, back along the walkway.
      expect(leaf.rotationY).not.toBe(0);
      if (leaf.sign > 0) {
        expect(leaf.max[0]).toBeGreaterThan(gate.width / 2);
      } else {
        expect(leaf.min[0]).toBeLessThan(-gate.width / 2);
      }
    }
    for (const post of gate.posts) {
      expect(post.position[2] + post.size[2] / 2).toBeLessThan(copingOuterZ);
    }
  });

  it("clears the pond coping, railing, bank and steps", () => {
    const obstacles: { name: string; box: Box }[] = [];
    for (const segment of [
      ...pond.copings,
      ...pond.rails,
      ...pond.panels,
      ...pond.banks,
    ]) {
      obstacles.push({ name: "pond", box: segmentBox(segment) });
    }
    for (const leaf of gate.leaves) {
      const leafBox: Box = { min: leaf.min, max: leaf.max };
      for (const obstacle of obstacles) {
        expect(
          overlaps(leafBox, obstacle.box),
          `leaf ${leaf.sign} intersects ${obstacle.name}`,
        ).toBe(false);
      }
      // The stair body and footing stay clear too.
      expect(leaf.max[2]).toBeLessThan(steps.footing.position[2] - steps.footing.size[2] / 2);
    }
    for (const post of gate.posts) {
      const postBox = segmentBox({ position: post.position, size: post.size });
      for (const obstacle of obstacles) {
        expect(
          overlaps(postBox, obstacle.box),
          `post ${post.sign} intersects ${obstacle.name}`,
        ).toBe(false);
      }
    }
  });

  it("is not hidden behind the -z railing panels from outside the pond", () => {
    const backPanels = pond.panels.filter((panel) => panel.position[2] < 0);
    expect(backPanels.length).toBeGreaterThan(0);
    for (const leaf of gate.leaves) {
      for (const panel of backPanels) {
        const panelBox = segmentBox(panel);
        const xOverlap =
          leaf.min[0] < panelBox.max[0] && leaf.max[0] > panelBox.min[0];
        if (xOverlap) {
          // The leaf sits in front of (more negative z than) the panel.
          expect(leaf.max[2]).toBeLessThan(panelBox.min[2]);
        }
      }
    }
  });

  it("keeps the gate below the floor with its threshold on the stair foot", () => {
    expect(gate.topY).toBeLessThan(d.floorTopY);
    expect(gate.topY).toBeGreaterThan(gate.groundY + gate.height);
    expect(gate.groundY).toBeCloseTo(steps.startY, 12);
    expect(gate.groundY).toBeGreaterThan(d.waterY);
  });
});
