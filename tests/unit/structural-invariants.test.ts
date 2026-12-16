import { describe, expect, it } from "vitest";
import { getBuilding, p } from "@/lib/data/load";
import { derived } from "@/geometry/derived";
import { floorSpec } from "@/geometry/floor";
import { gateSpec } from "@/geometry/gate";
import { balusterLayout, pavilionSpec, railingSpec } from "@/geometry/pavilion";
import { pillarSpec } from "@/geometry/pillar";
import { STEP_WALL_THICKNESS } from "@/geometry/dimensions";
import { stepsLayout } from "@/geometry/steps";
import { strutsSpec } from "@/geometry/struts";

const building = getBuilding();
const d = derived(building);
const steps = stepsLayout(building);
const gate = gateSpec(building);
const floor = floorSpec(building);
const pillar = pillarSpec(building);

describe("v0.2.5 structural invariants", () => {
  it("steps: the solid stair mass reaches the water (no floating soffit)", () => {
    expect(steps.undersideY).toBeLessThanOrEqual(d.waterY);
    expect(steps.undersideY).toBeCloseTo(d.waterY, 9);
    // Every tread is carried by masonry that starts at the waterline.
    for (const step of steps.steps) {
      expect(step.treadY).toBeGreaterThan(steps.undersideY);
    }
    // The footing under the stair foot sits on the waterline, not on the bank.
    const footingTop = steps.footing.position[1] + steps.footing.size[1] / 2;
    expect(footingTop).toBeLessThanOrEqual(d.waterY + 1e-9);
    expect(steps.startY).toBeCloseTo(d.bankHeight, 9);
  });

  it("gate: the threshold shares the stair-foot datum (no 1 m step)", () => {
    expect(Math.abs(gate.thresholdY - steps.startY)).toBeLessThanOrEqual(0.05);
    expect(gate.groundY).toBeCloseTo(gate.thresholdY, 12);
    expect(gate.groundY).toBeCloseTo(steps.startY, 12);
  });

  it("walls: the railing opening fits the stair width and the rail is 0.70–0.80 m", () => {
    const railing = railingSpec(building);
    expect(railing.openingWidth).toBeGreaterThanOrEqual(p(building, "steps.width"));
    expect(railing.height).toBeGreaterThanOrEqual(0.65);
    expect(railing.height).toBeGreaterThanOrEqual(0.7);
    expect(railing.height).toBeLessThanOrEqual(0.8);
    // No baluster stands inside the stair head (stair width plus both walls).
    const stairHalf = p(building, "steps.width") / 2 + STEP_WALL_THICKNESS;
    const balusters = balusterLayout(building, railing.half, pavilionSpec(building).baseY);
    for (const baluster of balusters) {
      if (Math.abs(baluster.position[2] + railing.half) > 1e-6) {
        continue;
      }
      expect(Math.abs(baluster.position[0])).toBeGreaterThanOrEqual(stairHalf);
    }
  });

  it("struts: eight straight square-section struts seat into the pillar and frame", () => {
    const spec = strutsSpec(building);
    expect(spec.members).toHaveLength(8);
    expect(spec.section).toBeCloseTo(2 * p(building, "struts.radius"), 6);
    for (const member of spec.members) {
      const seatedRadius = Math.hypot(member.root[0], member.root[2]);
      expect(seatedRadius).toBeLessThanOrEqual(pillar.radius + 1e-9);
      expect(seatedRadius).toBeGreaterThanOrEqual(pillar.radius - spec.seatDepth - 1e-6);
      expect(member.root[1]).toBeLessThan(pillar.topY - pillar.capitalHeight);
      expect(member.tip[1]).toBeCloseTo(floor.beamTopY, 6);
      const outer = Math.max(Math.abs(member.tip[0]), Math.abs(member.tip[2]));
      expect(outer).toBeGreaterThanOrEqual(floor.side / 2 - floor.beamWidth);
      expect(outer).toBeLessThanOrEqual(floor.side / 2);
      // A straight member: the tip lies on the ray from the seated foot.
      const reach = Math.hypot(
        member.tip[0] - member.root[0],
        member.tip[1] - member.root[1],
        member.tip[2] - member.root[2],
      );
      expect(reach).toBeCloseTo(member.length, 9);
    }
  });

  it("struts: eight horizontal ties touch the pillar face and the floor frame", () => {
    const spec = strutsSpec(building);
    expect(spec.ties).toHaveLength(8);
    spec.ties.forEach((tie, index) => {
      const innerRadius = Math.hypot(tie.from[0], tie.from[2]);
      expect(innerRadius).toBeCloseTo(pillar.radius - spec.seatDepth, 6);
      expect(innerRadius).toBeLessThan(pillar.radius);
      // Top face flush with the floor-frame underside.
      expect(tie.center[1] + tie.height / 2).toBeCloseTo(floor.beamTopY, 6);
      // Outer end reaches under the frame edge.
      const outer = Math.hypot(tie.to[0], tie.to[2]);
      expect(outer).toBeCloseTo(
        Math.hypot(spec.tips[index][0], spec.tips[index][2]),
        6,
      );
      expect(tie.length).toBeCloseTo(outer - innerRadius, 6);
    });
  });

  it("beams: interior cross beams carry the frame between the mid-side columns", () => {
    const spec = pavilionSpec(building);
    expect(spec.interiorBeams).toHaveLength(2);
    const mids = spec.columns
      .filter((column) => column.kind === "secondary")
      .map((column) => `${column.pos[0]},${column.pos[1]}`);
    expect(mids).toHaveLength(4);
    for (const beam of spec.interiorBeams) {
      const fromKey = `${beam.from[0]},${beam.from[2]}`;
      const toKey = `${beam.to[0]},${beam.to[2]}`;
      expect(mids).toContain(fromKey);
      expect(mids).toContain(toKey);
      // The beam passes through the centre of the pavilion along one axis.
      const alongZ = beam.from[0] === 0 && beam.to[0] === 0;
      const alongX = beam.from[2] === 0 && beam.to[2] === 0;
      expect(alongZ !== alongX).toBe(true);
    }
  });

  it("keeps all twelve sourced parameters unchanged", () => {
    const sourced: [string, number][] = [
      ["pillar.diameter", 1.2],
      ["pillar.height", 4],
      ["pillar.blocks", 2],
      ["pavilion.side", 3],
      ["pavilion.floorToEave", 2.2],
      ["pavilion.columns", 8],
      ["struts.count", 8],
      ["roof.slopes", 4],
      ["roof.cornerCount", 4],
      ["steps.count", 13],
      ["steps.width", 1.4],
      ["pond.side", 16],
    ];
    for (const [key, value] of sourced) {
      const param = building.params[key as keyof typeof building.params];
      expect(param.status, key).toBe("sourced");
      expect(param.value, key).toBe(value);
    }
  });
});
