import { describe, expect, it } from "vitest";
import { getBuilding } from "@/lib/data/load";
import {
  POND_BANK_THICKNESS,
  POND_COPING_HEIGHT,
  POND_RAILING_HEIGHT,
  POND_RAILING_THICKNESS,
  pondLayout,
  pondSpec,
} from "@/geometry/pond";
import { pillarSpec } from "@/geometry/pillar";
import { floorFrameLayout, floorSpec } from "@/geometry/floor";
import { strutsSpec } from "@/geometry/struts";
import { STEP_WALL_HEIGHT, stepsLayout, stepsSpec } from "@/geometry/steps";

const building = getBuilding();

describe("pondSpec", () => {
  it("uses the cited pond side and bank height", () => {
    const spec = pondSpec(building);
    expect(spec.side).toBeCloseTo(16, 6);
    expect(spec.bankHeight).toBeCloseTo(1.0, 6);
  });
});

describe("pondLayout", () => {
  const layout = pondLayout(building);

  it("keeps the cited 16 m pond", () => {
    expect(layout.side).toBe(16);
  });

  it("lowers and slims the railing to 0.6 m by 0.2 m", () => {
    expect(layout.railingHeight).toBeCloseTo(POND_RAILING_HEIGHT, 6);
    expect(layout.railingHeight).toBeCloseTo(0.6, 6);
    expect(layout.rails.length).toBeGreaterThan(0);
    for (const rail of layout.rails) {
      expect(Math.min(rail.size[0], rail.size[2])).toBeCloseTo(
        POND_RAILING_THICKNESS,
        6,
      );
    }
  });

  it("gives the railing a balustrade rhythm of posts and openings", () => {
    expect(layout.posts.length).toBeGreaterThan(layout.rails.length);
    for (const post of layout.posts) {
      expect(post.size[1]).toBeCloseTo(POND_RAILING_HEIGHT, 6);
    }
  });

  it("caps every bank wall with a lighter stone coping", () => {
    expect(layout.copings).toHaveLength(layout.banks.length);
    const bankHeight = pondSpec(building).bankHeight;
    for (const coping of layout.copings) {
      expect(coping.position[1]).toBeCloseTo(
        bankHeight + POND_COPING_HEIGHT / 2,
        6,
      );
      expect(coping.size[1]).toBeCloseTo(POND_COPING_HEIGHT, 6);
    }
  });

  it("keeps the stair gap in the -z railing", () => {
    const backRails = layout.rails.filter((rail) => rail.position[2] < 0);
    expect(backRails).toHaveLength(2);
  });

  it("fills the bays between posts with inset glazed panels", () => {
    expect(layout.panels.length).toBeGreaterThan(0);
    expect(layout.panels.length).toBeLessThan(layout.posts.length);
    for (const panel of layout.panels) {
      expect(panel.size[1]).toBeCloseTo(
        POND_RAILING_HEIGHT - 0.12,
        6,
      );
      expect(Math.min(panel.size[0], panel.size[2])).toBeLessThan(
        POND_RAILING_THICKNESS,
      );
    }
  });
});

describe("stepsLayout", () => {
  const layout = stepsLayout(building);
  const bankHeight = pondSpec(building).bankHeight;

  it("keeps each side wall a constant height above its tread", () => {
    for (const step of layout.steps) {
      expect(layout.sideWallTopY(step.zFront) - step.treadY).toBeCloseTo(
        STEP_WALL_HEIGHT,
        6,
      );
    }
  });

  it("sits on the pond bank, with only the footing below the bank top", () => {
    expect(layout.soffitY(layout.startZ)).toBeCloseTo(bankHeight, 6);
    for (const step of layout.steps) {
      expect(step.treadY).toBeGreaterThanOrEqual(bankHeight);
    }
    for (const z of [layout.startZ, layout.endZ]) {
      expect(layout.soffitY(z)).toBeGreaterThanOrEqual(bankHeight - 1e-9);
      expect(layout.sideWallTopY(z)).toBeGreaterThanOrEqual(bankHeight);
    }
    const footingBottom = layout.footing.position[1] - layout.footing.size[1] / 2;
    expect(footingBottom).toBeLessThan(bankHeight);
  });

  it("follows the stair line instead of dropping to the water", () => {
    // The sloped soffit rises one riser over every tread run.
    expect(layout.soffitY(layout.endZ) - layout.soffitY(layout.startZ)).toBeCloseTo(
      layout.riser * layout.count,
      6,
    );
    expect(Math.min(...layout.steps.map((step) => step.treadY))).toBeGreaterThan(
      bankHeight,
    );
  });

  it("still has thirteen 1.4 m steps", () => {
    expect(layout.count).toBe(13);
    expect(layout.width).toBeCloseTo(1.4, 6);
  });
});

describe("pillarSpec", () => {
  it("has a 0.6 m radius and 4 m shaft height", () => {
    const spec = pillarSpec(building);
    expect(spec.radius).toBeCloseTo(0.6, 6);
    expect(spec.height).toBeCloseTo(4, 6);
    expect(spec.baseY).toBeCloseTo(0, 6);
    expect(spec.topY).toBeCloseTo(4, 6);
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

  it("keeps the plinth and capital mouldings within the Ø 1.30 m chamfer", () => {
    const spec = pillarSpec(building);
    expect(spec.plinthHeight).toBeCloseTo(0.24, 6);
    expect(spec.capitalHeight).toBeCloseTo(0.2, 6);
    expect(2 * (spec.radius + spec.plinthProjection)).toBeLessThanOrEqual(1.3 + 1e-9);
    expect(2 * (spec.radius + spec.capitalProjection)).toBeLessThanOrEqual(1.3 + 1e-9);
    // The capital sits inside the frame-beam zone, flush with the pillar top.
    expect(spec.topY - spec.capitalHeight).toBeGreaterThanOrEqual(
      floorSpec(building).beamBottomY - 1e-9,
    );
    expect(spec.topY).toBeCloseTo(floorSpec(building).beamTopY, 6);
  });
});

describe("floorSpec", () => {
  it("sits on the pillar head at 4.2 m top, 3.0 m square", () => {
    const spec = floorSpec(building);
    expect(spec.topY).toBeCloseTo(4.2, 6);
    expect(spec.side).toBeCloseTo(3.0, 6);
    expect(spec.thickness).toBeCloseTo(0.2, 6);
  });

  it("has beams locking around the pillar head (3.76–4.0) and a ring underside at 3.56", () => {
    const spec = floorSpec(building);
    expect(spec.beamTopY).toBeCloseTo(4.0, 6);
    expect(spec.beamBottomY).toBeCloseTo(3.76, 6);
    expect(spec.ringUndersideY).toBeCloseTo(3.56, 6);
    expect(spec.postBottomY).toBeCloseTo(3.56, 6);
  });

  it("builds a # tie-beam grid, eight hanging posts and a ring", () => {
    const layout = floorFrameLayout(building);
    const spec = floorSpec(building);
    // Four perimeter beams + four grid beams.
    expect(layout.beams).toHaveLength(8);
    const gridBeams = layout.beams.filter((beam) => {
      const [x, , z] = beam.position;
      const long = Math.max(beam.size[0], beam.size[2]);
      return (
        Math.abs(long - (spec.side - 2 * spec.beamWidth)) < 1e-6 &&
        (Math.abs(Math.abs(x) - spec.gridOffset) < 1e-6 ||
          Math.abs(Math.abs(z) - spec.gridOffset) < 1e-6)
      );
    });
    expect(gridBeams).toHaveLength(4);
    // The beam grid's top is the deck underside; its bottom wraps the pillar.
    for (const beam of layout.beams) {
      expect(beam.position[1] + beam.size[1] / 2).toBeCloseTo(spec.beamTopY, 6);
      expect(beam.position[1] - beam.size[1] / 2).toBeCloseTo(spec.beamBottomY, 6);
    }
    // Corners and mid-sides: eight posts at the outer edge.
    expect(layout.posts).toHaveLength(8);
    const postEdge = spec.side / 2 - spec.postSize / 2;
    for (const post of layout.posts) {
      const [x, y, z] = post.position;
      expect(Math.max(Math.abs(x), Math.abs(z))).toBeCloseTo(postEdge, 6);
      expect(y - post.size[1] / 2).toBeCloseTo(spec.ringUndersideY, 6);
      expect(y + post.size[1] / 2).toBeCloseTo(spec.beamBottomY, 6);
    }
    expect(layout.ring).toHaveLength(8);
    for (const beam of layout.ring) {
      expect(beam.position[1] - beam.size[1] / 2).toBeCloseTo(
        spec.ringUndersideY,
        6,
      );
    }
  });
});

describe("strut, pillar and floor contact", () => {
  it("meets the pillar top and the floor-frame underside within 1 mm", () => {
    const pillar = pillarSpec(building);
    const floor = floorSpec(building);
    expect(Math.abs(pillar.topY - floor.beamTopY)).toBeLessThanOrEqual(0.001);
  });

  it("seats every strut root within 2 cm of the pillar surface", () => {
    const pillar = pillarSpec(building);
    const { roots } = strutsSpec(building);
    expect(roots).toHaveLength(8);
    for (const [x, y, z] of roots) {
      const surfaceDistance = Math.abs(Math.hypot(x, z) - pillar.radius);
      expect(surfaceDistance).toBeLessThanOrEqual(0.02);
      // On the shaft, below the capital.
      expect(Math.hypot(x, z)).toBeCloseTo(pillar.radius, 6);
      expect(y).toBeLessThan(pillar.topY - pillar.capitalHeight);
    }
  });

  it("ends every strut tip within 2 cm of the floor-frame underside", () => {
    const floor = floorSpec(building);
    const { tips } = strutsSpec(building);
    const postEdge = floor.side / 2 - floor.postSize / 2;
    expect(tips).toHaveLength(8);
    for (const [x, y, z] of tips) {
      expect(Math.abs(y - floor.beamTopY)).toBeLessThanOrEqual(0.02);
      // The tip is inside the footprint of a perimeter beam and hanging post.
      const onPost =
        Math.abs(Math.abs(x) - postEdge) < 1e-6 ||
        Math.abs(Math.abs(z) - postEdge) < 1e-6;
      expect(onPost).toBe(true);
      expect(Math.max(Math.abs(x), Math.abs(z))).toBeCloseTo(postEdge, 6);
      expect(Math.max(Math.abs(x), Math.abs(z))).toBeGreaterThanOrEqual(
        floor.side / 2 - floor.beamWidth,
      );
      expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThanOrEqual(
        floor.side / 2,
      );
    }
  });
});

describe("strutsSpec", () => {
  it("has eight roots on the pillar surface at y = 3.2", () => {
    const { roots, rootRadius, rootY } = strutsSpec(building);
    const pillar = pillarSpec(building);
    expect(roots).toHaveLength(8);
    expect(rootRadius).toBeCloseTo(pillar.radius, 6);
    expect(rootY).toBeCloseTo(3.2, 6);
    for (const root of roots) {
      expect(Math.hypot(root[0], root[2])).toBeCloseTo(
        pillar.radius,
        6,
      );
      expect(root[1]).toBeCloseTo(3.2, 6);
    }
  });

  it("has eight tips at the outer frame corners and mid-sides", () => {
    const { tips } = strutsSpec(building);
    const floor = floorSpec(building);
    const edge = floor.side / 2 - floor.postSize / 2;
    expect(tips).toHaveLength(8);

    const corners = tips.filter(
      ([x, , z]) =>
        Math.abs(Math.abs(x) - edge) < 1e-6 && Math.abs(Math.abs(z) - edge) < 1e-6,
    );
    const midSides = tips.filter(
      ([x, , z]) =>
        (Math.abs(x) < 1e-6 && Math.abs(Math.abs(z) - edge) < 1e-6) ||
        (Math.abs(z) < 1e-6 && Math.abs(Math.abs(x) - edge) < 1e-6),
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
    expect(spec.riser).toBeCloseTo((4.2 - 1.0) / 13, 6);
    // The top step's inner edge lands at the floor edge, z = -1.5.
    expect(spec.startZ + spec.count * spec.tread).toBeCloseTo(-1.5, 6);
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
