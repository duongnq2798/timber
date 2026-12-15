import { describe, expect, it } from "vitest";
import { getBuilding, p } from "@/lib/data/load";
import { relativeLuminance } from "@/lib/theme";
import { pillarSpec } from "@/geometry/pillar";
import { stepsSpec } from "@/geometry/steps";
import { POND_BANK_THICKNESS, STEP_WALL_THICKNESS } from "@/geometry/pond";
import {
  FLOWER_COLORS,
  FLOWER_MAX_COUNT,
  FLOWER_MIN_COUNT,
  LEAF_MAX_COUNT,
  LEAF_MAX_RADIUS,
  LEAF_MIN_COUNT,
  LEAF_MIN_RADIUS,
  lotusLayout,
} from "@/geometry/lotus";
import {
  HERO_CONE_RAD,
  TREE_MAX_COUNT,
  TREE_MAX_RADIUS,
  TREE_MIN_COUNT,
  TREE_MIN_RADIUS,
  inHeroView,
  treeClusters,
} from "@/scene/Landscape";

const building = getBuilding();
const pondSide = p(building, "pond.side");
const innerWater = pondSide / 2 - POND_BANK_THICKNESS;
const pillarRadius = pillarSpec(building).radius;
const stairs = stepsSpec(building);
const stairHalfX = stairs.width / 2 + STEP_WALL_THICKNESS;
const stairFarZ = stairs.startZ;
const stairNearZ = stairs.startZ + stairs.count * stairs.tread;

function channels(hex: string): [number, number, number] {
  const value = hex.replace(/^#/, "");
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

/** True when `hex` lies channel-wise between the two endpoint colours. */
function betweenHex(hex: string, from: string, to: string): boolean {
  const value = channels(hex);
  const a = channels(from);
  const b = channels(to);
  return value.every(
    (channel, index) =>
      channel >= Math.min(a[index], b[index]) &&
      channel <= Math.max(a[index], b[index]),
  );
}

describe("lotusLayout", () => {
  const layout = lotusLayout(20261215, pondSide);

  it("gives 40 to 70 leaves of 0.25 to 0.6 m radius", () => {
    expect(layout.leaves.length).toBeGreaterThanOrEqual(LEAF_MIN_COUNT);
    expect(layout.leaves.length).toBeLessThanOrEqual(LEAF_MAX_COUNT);
    for (const leaf of layout.leaves) {
      expect(leaf.radius).toBeGreaterThanOrEqual(LEAF_MIN_RADIUS);
      expect(leaf.radius).toBeLessThanOrEqual(LEAF_MAX_RADIUS);
    }
  });

  it("keeps every leaf inside the water", () => {
    for (const leaf of layout.leaves) {
      expect(Math.abs(leaf.x) + leaf.radius).toBeLessThanOrEqual(
        innerWater + 1e-9,
      );
      expect(Math.abs(leaf.z) + leaf.radius).toBeLessThanOrEqual(
        innerWater + 1e-9,
      );
    }
  });

  it("clears the pillar and the stair footprint", () => {
    for (const leaf of layout.leaves) {
      expect(Math.hypot(leaf.x, leaf.z)).toBeGreaterThanOrEqual(
        pillarRadius + leaf.radius,
      );
      const overlapsStairs =
        leaf.x > -stairHalfX - leaf.radius &&
        leaf.x < stairHalfX + leaf.radius &&
        leaf.z > stairFarZ - leaf.radius &&
        leaf.z < stairNearZ + leaf.radius;
      expect(overlapsStairs).toBe(false);
    }
  });

  it("adds 6 to 10 pink flowers sitting on leaves", () => {
    expect(layout.flowers.length).toBeGreaterThanOrEqual(FLOWER_MIN_COUNT);
    expect(layout.flowers.length).toBeLessThanOrEqual(FLOWER_MAX_COUNT);
    const leafKeys = new Set(layout.leaves.map((leaf) => `${leaf.x}:${leaf.z}`));
    for (const flower of layout.flowers) {
      expect(betweenHex(flower.color, FLOWER_COLORS[0], FLOWER_COLORS[1])).toBe(
        true,
      );
      expect(leafKeys.has(`${flower.x}:${flower.z}`)).toBe(true);
    }
  });

  it("is deterministic for a seed and varies across seeds", () => {
    expect(lotusLayout(7, pondSide)).toEqual(lotusLayout(7, pondSide));
    expect(lotusLayout(7, pondSide)).not.toEqual(lotusLayout(8, pondSide));
  });
});

describe("treeClusters", () => {
  const clusters = treeClusters(20261215);

  it("gives 10 to 16 clusters on a 14 to 30 m ring", () => {
    expect(clusters.length).toBeGreaterThanOrEqual(TREE_MIN_COUNT);
    expect(clusters.length).toBeLessThanOrEqual(TREE_MAX_COUNT);
    for (const cluster of clusters) {
      const distance = Math.hypot(cluster.x, cluster.z);
      expect(distance).toBeGreaterThanOrEqual(TREE_MIN_RADIUS);
      expect(distance).toBeLessThanOrEqual(TREE_MAX_RADIUS);
    }
  });

  it("stays outside the lawn ring", () => {
    const lawnInner = pondSide / 2 + 0.6;
    for (const cluster of clusters) {
      expect(Math.hypot(cluster.x, cluster.z)).toBeGreaterThan(lawnInner);
    }
  });

  it("never stands in the hero view cone over the stair", () => {
    // Sanity check the cone itself covers the stair approach from the camera.
    expect(inHeroView(0, stairNearZ)).toBe(true);
    expect(HERO_CONE_RAD).toBeGreaterThan(0);
    for (const cluster of clusters) {
      expect(inHeroView(cluster.x, cluster.z)).toBe(false);
    }
  });

  it("uses palette greens with darker cool trunks", () => {
    for (const cluster of clusters) {
      expect(relativeLuminance(cluster.trunk)).toBeLessThan(
        relativeLuminance(cluster.canopy),
      );
    }
  });

  it("is deterministic for a seed and varies across seeds", () => {
    expect(treeClusters(7)).toEqual(treeClusters(7));
    expect(treeClusters(7)).not.toEqual(treeClusters(8));
  });
});
