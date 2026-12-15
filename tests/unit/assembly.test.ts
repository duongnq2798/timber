import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { PARTS, type PartId } from "@/geometry/parts";
import { applyReveal, census } from "@/scene/Assembly";
import {
  BUILD_DURATION_S,
  DROP_FRACTION,
  DROP_HEIGHT_M,
  PART_STAGE,
  STAGES,
  dropOffset,
  dropT,
  easeOutCubic,
  getStage,
  isStageId,
  partLanded,
  progressForStep,
  revealCount,
  shouldAutoplay,
  stageAt,
  stageIndexAt,
  stageLocal,
  stepForProgress,
  type StageId,
} from "@/scene/assembly";
import {
  easeInOutCubic,
  partPosition,
  visibleParts,
} from "@/scene/ChuaMotCot";

describe("scene assembly", () => {
  it("leaves a part at the origin when it is not exploded", () => {
    expect(partPosition("roofTiles", 0)).toEqual([0, 0, 0]);
  });

  it("moves a part by its explode offset at full explosion", () => {
    expect(partPosition("roofTiles", 1)).toEqual(PARTS.roofTiles.explodeOffset);
  });

  it("keeps only the water, stairs, pillar and struts in the destroyed era", () => {
    expect(visibleParts("destroyed")).toEqual([
      "pond",
      "steps",
      "pillar",
      "struts",
    ]);
  });

  it("keeps every part in the intact era", () => {
    expect(visibleParts("intact")).toEqual(
      expect.arrayContaining([
        "pond",
        "steps",
        "pillar",
        "struts",
        "floorFrame",
        "columns",
        "beams",
        "walls",
        "roofFrame",
        "roofTiles",
        "dauDao",
        "ridgeOrnament",
      ]),
    );
  });
});

describe("explode easing", () => {
  it("pins both ends so a jump still lands exactly exploded", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
  });

  it("is symmetric about the midpoint", () => {
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(0.25)).toBeCloseTo(0.0625, 10);
    expect(easeInOutCubic(0.75)).toBeCloseTo(0.9375, 10);
    expect(easeInOutCubic(0.25) + easeInOutCubic(0.75)).toBeCloseTo(1, 10);
  });

  it("eases in and out rather than moving linearly", () => {
    expect(easeInOutCubic(0.1)).toBeLessThan(0.1);
    expect(easeInOutCubic(0.9)).toBeGreaterThan(0.9);
  });

  it("clamps inputs outside 0..1", () => {
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(2)).toBe(1);
  });
});

describe("build ordering", () => {
  it("runs the stages in the brief's order, pond to lanterns", () => {
    expect(STAGES.map((stage) => stage.id)).toEqual([
      "bank",
      "water",
      "pillar",
      "struts",
      "floorFrame",
      "floor",
      "steps",
      "columns",
      "beams",
      "walls",
      "roofFrame",
      "roofTiles",
      "dauDao",
      "ridge",
      "lanterns",
    ]);
  });

  it("gives the stages contiguous windows that cover the whole build", () => {
    expect(STAGES[0].start).toBe(0);
    for (let i = 1; i < STAGES.length; i += 1) {
      const previous = STAGES[i - 1];
      expect(STAGES[i].start).toBeCloseTo(previous.start + previous.duration, 10);
    }
    const last = STAGES[STAGES.length - 1];
    expect(last.start + last.duration).toBeCloseTo(1, 10);
  });

  it("takes about 20 s at 1x", () => {
    expect(BUILD_DURATION_S).toBe(20);
  });

  it("lays the stairs right after the floor, not with the pond bank", () => {
    const order = STAGES.map((stage) => stage.id);
    expect(PART_STAGE.steps).toBe("steps");
    expect(order.indexOf("steps")).toBe(order.indexOf("floor") + 1);
    expect(getStage("bank").parts).not.toContain("steps");
  });

  it("drops every part in exactly one stage", () => {
    const partIds = Object.keys(PARTS) as PartId[];
    for (const id of partIds) {
      const stage = getStage(PART_STAGE[id]);
      expect(stage.parts).toContain(id);
    }
    // Every listed part exists and is mapped to the stage that lists it.
    for (const stage of STAGES) {
      for (const id of stage.parts) {
        expect(PART_STAGE[id]).toBe(stage.id);
      }
    }
  });

  it("maps a progress to the stage whose window contains it", () => {
    expect(stageAt(0).id).toBe("bank");
    expect(stageAt(1).id).toBe("lanterns");
    expect(stageIndexAt(0)).toBe(0);
    expect(stageIndexAt(1)).toBe(STAGES.length - 1);
    for (const stage of STAGES) {
      expect(stageAt(stage.start + stage.duration / 2).id).toBe(stage.id);
      expect(stageLocal(stage.start + stage.duration / 2, stage)).toBeCloseTo(0.5, 10);
    }
    expect(stageLocal(0, getStage("pillar"))).toBe(0);
    expect(stageLocal(1, getStage("pillar"))).toBe(1);
  });

  it("accepts only real stage ids as tags", () => {
    expect(isStageId("roofTiles")).toBe(true);
    expect(isStageId("nope")).toBe(false);
    expect(isStageId(undefined)).toBe(false);
    expect(isStageId(3)).toBe(false);
  });
});

describe("drop timing", () => {
  const stage = getStage("roofTiles");

  it("starts a part 1.5 m above and lands it at zero", () => {
    expect(DROP_HEIGHT_M).toBe(1.5);
    expect(dropOffset(stage.start, stage)).toBe(DROP_HEIGHT_M);
    const landedAt = stage.start + stage.duration * DROP_FRACTION;
    expect(partLanded(landedAt, stage)).toBe(true);
    expect(dropOffset(landedAt, stage)).toBeLessThan(0.05);
    expect(dropOffset(stage.start + stage.duration, stage)).toBeCloseTo(0, 6);
  });

  it("falls monotonically until the settle begins", () => {
    let previous = Number.POSITIVE_INFINITY;
    for (let i = 0; i <= 7; i += 1) {
      const offset = dropOffset(
        stage.start + (stage.duration * DROP_FRACTION * i) / 10,
        stage,
      );
      expect(offset).toBeLessThanOrEqual(previous + 1e-9);
      previous = offset;
    }
  });

  it("dips a few millimetres and returns, the tiny settle", () => {
    const settleT = 0.85;
    const offset = dropOffset(
      stage.start + stage.duration * DROP_FRACTION * settleT,
      stage,
    );
    expect(offset).toBeLessThan(0);
    expect(offset).toBeGreaterThan(-0.05);
  });

  it("keeps a part hidden before its stage opens", () => {
    expect(dropT(0, stage)).toBe(0);
    expect(partLanded(0, stage)).toBe(false);
  });
});

describe("instanced reveal and scrubbing", () => {
  it("reveals ordered instances from none to all", () => {
    expect(revealCount(120, 0)).toBe(0);
    expect(revealCount(120, 0.5)).toBe(60);
    expect(revealCount(120, 1)).toBe(120);
    expect(revealCount(0, 1)).toBe(0);
  });

  it("reveals at least one instance as soon as a stage opens", () => {
    expect(revealCount(120, 0.0001)).toBe(1);
  });

  it("is monotonic, so tiles never un-lay", () => {
    let previous = 0;
    for (let i = 0; i <= 20; i += 1) {
      const count = revealCount(120, i / 20);
      expect(count).toBeGreaterThanOrEqual(previous);
      previous = count;
    }
  });

  it("scrubs to any step and back", () => {
    const total = 1640;
    expect(progressForStep(0, total)).toBe(0);
    expect(progressForStep(total, total)).toBe(1);
    for (const step of [1, 412, 800, 1639]) {
      expect(stepForProgress(progressForStep(step, total), total)).toBe(step);
    }
    expect(stepForProgress(0.5, total)).toBe(820);
    expect(progressForStep(5, 0)).toBe(1);
  });

  it("clamps out-of-range steps", () => {
    expect(progressForStep(-10, 100)).toBe(0);
    expect(progressForStep(500, 100)).toBe(1);
  });
});

describe("reduced motion", () => {
  it("skips the autoplay for a first visit when reduced motion is set", () => {
    expect(shouldAutoplay(false, false)).toBe(true);
    expect(shouldAutoplay(false, true)).toBe(false);
    expect(shouldAutoplay(true, false)).toBe(false);
    expect(shouldAutoplay(true, true)).toBe(false);
  });

  it("snaps the ease to its endpoints", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
  });
});

describe("census and reveal driver", () => {
  type PartScene = {
    group: THREE.Group;
    instanced: THREE.InstancedMesh;
  };

  function buildPart(
    stage: StageId,
    allocated: number,
    current: number,
    extraMeshes = 2,
  ): PartScene {
    const group = new THREE.Group();
    const instanced = new THREE.InstancedMesh(
      new THREE.BoxGeometry(),
      new THREE.MeshBasicMaterial(),
      allocated,
    );
    instanced.userData.assembly = { stage, ordered: true };
    instanced.count = current;
    group.add(instanced);
    for (let i = 0; i < extraMeshes; i += 1) {
      group.add(
        new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()),
      );
    }
    return { group, instanced };
  }

  it("uses the allocated instance maximum even when count is zero", () => {
    const { group } = buildPart("roofTiles", 12, 0);
    const result = census(new Map<PartId, THREE.Group>([["roofTiles", group]]));

    expect(result.total).toBe(14);
    const instanced = result.units.find((unit) => unit.kind === "instanced");
    expect(instanced?.kind === "instanced" ? instanced.max : null).toBe(12);
  });

  it("counts an untagged instanced mesh as static pieces of its part", () => {
    const group = new THREE.Group();
    group.add(
      new THREE.InstancedMesh(
        new THREE.BoxGeometry(),
        new THREE.MeshBasicMaterial(),
        7,
      ),
    );
    const result = census(new Map<PartId, THREE.Group>([["columns", group]]));

    expect(result.total).toBe(7);
    expect(result.units).toEqual([
      { kind: "static", part: "columns", stage: "columns", count: 7 },
    ]);
  });

  it("reveals ordered instances through the stage and restores them at 1", () => {
    const { group, instanced } = buildPart("roofTiles", 12, 0);
    const result = census(new Map<PartId, THREE.Group>([["roofTiles", group]]));
    const stage = getStage("roofTiles");

    expect(applyReveal(result.units, 0, false)).toBe(0);
    expect(instanced.count).toBe(0);

    const half = stage.start + stage.duration / 2;
    applyReveal(result.units, half, false);
    expect(instanced.count).toBeGreaterThan(0);
    expect(instanced.count).toBeLessThan(12);

    // A scrub back down lowers count again, then progress 1 restores the max.
    applyReveal(result.units, stage.start + stage.duration * 0.1, false);
    expect(instanced.count).toBeLessThan(12);
    expect(applyReveal(result.units, 1, false)).toBe(14);
    expect(instanced.count).toBe(12);
  });

  it("reveals instantly when reduced motion is on", () => {
    const { group, instanced } = buildPart("roofTiles", 12, 0);
    const result = census(new Map<PartId, THREE.Group>([["roofTiles", group]]));
    const stage = getStage("roofTiles");

    applyReveal(result.units, stage.start + stage.duration * 0.01, true);
    expect(instanced.count).toBe(12);
  });

  it("counts static pieces the moment their part appears", () => {
    const group = new THREE.Group();
    const tagged = new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshBasicMaterial(),
    );
    tagged.userData.assembly = { stage: "water" };
    group.add(tagged);
    group.add(
      new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()),
    );

    const result = census(new Map<PartId, THREE.Group>([["pond", group]]));
    expect(result.total).toBe(2);

    expect(applyReveal(result.units, 0, false)).toBe(0);
    expect(tagged.visible).toBe(false);

    // The wrapper shows the pond at the first frame of the bank stage, so its
    // piece counts immediately — no lag until the drop lands.
    const bank = getStage("bank");
    expect(applyReveal(result.units, bank.start + bank.duration * 0.01, false)).toBe(1);

    const water = getStage("water");
    expect(applyReveal(result.units, water.start + water.duration * 0.5, false)).toBe(2);
    expect(tagged.visible).toBe(true);

    expect(applyReveal(result.units, 1, false)).toBe(2);
  });
});
