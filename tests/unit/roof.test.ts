import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import {
  DAU_DAO_TIP_RADIUS,
  FASCIA_SEGMENTS_PER_FACE,
  RAFTERS_PER_FACE,
  dauDaoSpec,
  eaveLift,
  fasciaLayout,
  gableLayouts,
  hipBandLayout,
  pointOnFace,
  rafterLayout,
  ridgeOrnamentSpec,
  roofFaces,
  roofNoseLayout,
  roofSpec,
  roofTileLayout,
  tileColumnsPerFace,
  tileCourseCounts,
} from "@/geometry/roofCurve";

function withParam(b: Building, key: keyof Building["params"], value: number): Building {
  return {
    ...b,
    params: {
      ...b.params,
      [key]: { ...b.params[key], value },
    },
  };
}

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

  it("curves gently along the whole eave (exponent ~1.5), not only at the corners", () => {
    const corner = 0.4;
    // Half-span lift is ~0.35 of the corner lift (|u|^1.5), far above the old
    // |u|^4 curve which would be only 0.0625.
    expect(eaveLift(0.5, corner)).toBeCloseTo(corner * 0.5 ** 1.5, 12);
    expect(eaveLift(0.5, corner) / corner).toBeGreaterThan(0.3);
    expect(eaveLift(0.5, corner) / corner).toBeLessThan(0.45);
  });
});

describe("roofSpec", () => {
  const spec = roofSpec(getBuilding());

  it("derives the hip-and-gable roof frame from the cited parameters", () => {
    expect(spec.eaveY).toBeCloseTo(6.4, 9);
    expect(spec.eaveHalf).toBeCloseTo(2.1, 9);
    expect(spec.ridgeY).toBeCloseTo(7.9, 9);
    expect(spec.ridgeHalf).toBeCloseTo(1.3, 9);
    expect(spec.cornerLift).toBeCloseTo(0.4, 9);
    expect(spec.gableBaseWidth).toBeCloseTo(2.6, 9);
    expect(spec.ornamentHeight).toBeCloseTo(0.6, 9);
    expect(spec.ornamentLength).toBeCloseTo(2.5, 9);
    expect(spec.moonDiameter).toBeCloseTo(0.3, 9);
  });

  it("places the gable base at eaveY + H*(1 - r/h)", () => {
    const h = p(getBuilding(), "roof.eaveSide") / 2;
    const r = p(getBuilding(), "roof.ridgeLength") / 2;
    const H = p(getBuilding(), "roof.height");
    expect(spec.gableBaseY).toBeCloseTo(
      spec.eaveY + H * (1 - r / h),
      12,
    );
    expect(spec.gableBaseY).toBeCloseTo(6.971428571, 6);
    expect(spec.gableHeight).toBeCloseTo(spec.ridgeY - spec.gableBaseY, 12);
  });
});

describe("hip-and-gable geometry invariants", () => {
  const spec = roofSpec(getBuilding());
  const building = getBuilding();
  const gables = gableLayouts(spec);

  it("models two gable triangles at the ridge ends", () => {
    expect(gables).toHaveLength(2);
    expect(gables.map((g) => g.x).sort()).toEqual([-spec.ridgeHalf, spec.ridgeHalf]);
    expect(p(building, "roof.gableCount")).toBe(2);
  });

  it("puts each gable apex at ridgeY and base at gableBaseY", () => {
    for (const gable of gables) {
      expect(gable.apexY).toBeCloseTo(spec.ridgeY, 12);
      expect(gable.baseY).toBeCloseTo(spec.gableBaseY, 12);
      expect(gable.height).toBeCloseTo(spec.gableHeight, 12);
    }
  });

  it("makes the ridge length equal the gable base width", () => {
    const ridgeLength = p(building, "roof.ridgeLength");
    expect(spec.ridgeHalf * 2).toBeCloseTo(ridgeLength, 12);
    for (const gable of gables) {
      expect(gable.baseWidth).toBeCloseTo(ridgeLength, 12);
      expect(gable.baseHalfWidth * 2).toBeCloseTo(ridgeLength, 12);
    }
  });

  it("lifts every eave corner by exactly cornerLift", () => {
    const faces = roofFaces(spec);
    for (const face of faces) {
      for (const s of [0, 1]) {
        const corner = pointOnFace(face, s, 0, spec);
        expect(corner.y).toBeCloseTo(spec.eaveY + spec.cornerLift, 12);
      }
      const mid = pointOnFace(face, 0.5, 0, spec);
      expect(mid.y).toBeCloseTo(spec.eaveY, 12);
    }
  });

  it("orients the gables perpendicular to the stair direction", () => {
    const stairDirection = new THREE.Vector3(0, 0, -1);
    for (const gable of gables) {
      // The gable plane is x = const, so its normal is along x; the gable
      // spans the full ridge width along z, perpendicular to the stair axis.
      const normal = new THREE.Vector3(Math.sign(gable.x), 0, 0);
      expect(normal.dot(stairDirection)).toBeCloseTo(0, 12);
      expect(gable.baseHalfWidth).toBeGreaterThan(0);
    }
    // The main slopes face ±z (the stair arrives under a long-slope side).
    const faces = roofFaces(spec);
    expect(faces.filter((f) => f.kind === "main").map((f) => f.sign).sort()).toEqual([-1, 1]);
    expect(faces.filter((f) => f.kind === "skirt").map((f) => f.sign).sort()).toEqual([-1, 1]);
  });

  it("runs four plaster hip bands from the gable base corners to the eave corners", () => {
    const hips = hipBandLayout(spec);
    expect(hips).toHaveLength(4);
    for (const hip of hips) {
      expect(Math.abs(hip.from[0])).toBeCloseTo(spec.ridgeHalf, 12);
      expect(hip.from[1]).toBeCloseTo(spec.gableBaseY, 12);
      expect(Math.abs(hip.from[2])).toBeCloseTo(spec.ridgeHalf, 12);
      expect(Math.abs(hip.to[0])).toBeCloseTo(spec.eaveHalf, 12);
      expect(hip.to[1]).toBeCloseTo(spec.eaveY + spec.cornerLift, 12);
      expect(Math.abs(hip.to[2])).toBeCloseTo(spec.eaveHalf, 12);
    }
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
      expect(piece.points[0]).toEqual(piece.base);
    }
  });

  it("rises cornerFinialHeight above the corner and reaches cornerFinialReach per axis", () => {
    for (const piece of dauDaoSpec(spec)) {
      expect(piece.tip[1]).toBeGreaterThan(piece.base[1]);
      expect(piece.tip[1] - piece.base[1]).toBeCloseTo(
        spec.cornerFinialHeight,
        6,
      );
      expect(Math.abs(piece.tip[0] - piece.base[0])).toBeCloseTo(
        spec.cornerFinialReach,
        6,
      );
      expect(Math.abs(piece.tip[2] - piece.base[2])).toBeCloseTo(
        spec.cornerFinialReach,
        6,
      );
    }
  });
});

describe("roofTileLayout", () => {
  const spec = roofSpec(getBuilding());
  const tiles = roofTileLayout(spec);
  const counts = tileCourseCounts(spec);
  const columns = tileColumnsPerFace(spec);

  it("lays flat scale tiles in courses on all four faces", () => {
    expect(counts.main).toBeGreaterThanOrEqual(16);
    expect(counts.main).toBeLessThanOrEqual(20);
    expect(counts.skirt).toBeGreaterThan(1);
    expect(columns).toBeGreaterThanOrEqual(30);
    expect(tiles.length).toBeGreaterThan(1000);
  });

  it("orders the instances eave to ridge, course by course", () => {
    let previousRow = -1;
    for (const tile of tiles) {
      expect(tile.row).toBeGreaterThanOrEqual(previousRow);
      previousRow = tile.row;
    }
    expect(tiles[0].row).toBe(0);
    expect(tiles[tiles.length - 1].row).toBe(
      Math.max(counts.main, counts.skirt) - 1,
    );
  });

  it("starts at the eave course and finishes at the top course", () => {
    expect(tiles[0].slope).toBeCloseTo(0.5 / counts.main, 12);
    expect(tiles.every((tile) => tile.position.every(Number.isFinite))).toBe(true);
    expect(tiles.every((tile) => tile.scale[1] > 0)).toBe(true);
    expect(tiles.every((tile) => tile.width === spec.tileModuleWidth)).toBe(true);
  });

  it("staggerers alternating courses by half a tile", () => {
    const even = tiles.filter((t) => t.row === 0 && t.face === 0);
    const odd = tiles.filter((t) => t.row === 1 && t.face === 0);
    expect(even.length).toBeGreaterThan(0);
    expect(odd.length).toBeGreaterThan(0);
    const evenStep = even[1].column - even[0].column;
    const oddStep = odd[1].column - odd[0].column;
    expect(evenStep).toBeCloseTo(oddStep, 12);
    expect(odd[0].column - even[0].column).toBeCloseTo(evenStep / 2, 12);
  });

  it("caps the eave course with rounded noses on every eave face", () => {
    const noses = roofNoseLayout(spec);
    expect(noses).toHaveLength(4 * columns);
    expect(noses.every((nose) => nose.row === 0)).toBe(true);
  });
});

describe("roof timber detail", () => {
  const spec = roofSpec(getBuilding());

  it("instances visible rafters under every eave", () => {
    const rafters = rafterLayout(spec);
    expect(rafters).toHaveLength(4 * RAFTERS_PER_FACE);
    for (const rafter of rafters) {
      expect(rafter.scale[1]).toBeGreaterThan(0.01);
      expect(rafter.position.every(Number.isFinite)).toBe(true);
    }
  });

  it("follows each curved eave with short fascia segments", () => {
    const fascia = fasciaLayout(spec);
    expect(fascia).toHaveLength(4 * FASCIA_SEGMENTS_PER_FACE);
    for (const segment of fascia) {
      expect(segment.scale[0]).toBeGreaterThan(0);
    }
  });
});

describe("ridgeOrnamentSpec", () => {
  it("tops out exactly ridge.ornamentHeight above the ridge", () => {
    const spec = roofSpec(getBuilding());
    const ornament = ridgeOrnamentSpec(spec);
    expect(ornament.moonTopY).toBeCloseTo(spec.ridgeY + spec.ornamentHeight, 12);
    expect(ornament.moonTopY).toBeCloseTo(8.5, 12);
  });

  it("keeps the ornament bounds within the ridge", () => {
    const spec = roofSpec(getBuilding());
    const ornament = ridgeOrnamentSpec(spec);
    expect(ornament.minX).toBeGreaterThanOrEqual(-spec.ridgeHalf);
    expect(ornament.maxX).toBeLessThanOrEqual(spec.ridgeHalf);
    expect(ornament.maxX - ornament.minX).toBeLessThanOrEqual(
      spec.ornamentLength + 1e-9,
    );
    expect(ornament.maxX - ornament.minX).toBeLessThanOrEqual(
      spec.ridgeHalf * 2,
    );
    expect(ornament.minY).toBeGreaterThanOrEqual(spec.ridgeY);
    expect(ornament.maxY - ornament.minY).toBeLessThanOrEqual(
      spec.ornamentHeight + 1e-9,
    );
    // The moon disc is Ø moonDiameter and the dragon heads rise above it.
    expect(ornament.moonOuter * 2).toBeCloseTo(spec.moonDiameter, 12);
    expect(ornament.dragonBaseX).toBeCloseTo(ornament.maxX, 12);
    expect(ornament.dragonHeight).toBeLessThanOrEqual(spec.ornamentHeight);
  });

  it("follows a changed ornamentHeight instead of a hard-coded size", () => {
    const taller = withParam(getBuilding(), "ridge.ornamentHeight", 0.9);
    const spec = roofSpec(taller);
    const ornament = ridgeOrnamentSpec(spec);
    expect(ornament.moonTopY).toBeCloseTo(spec.ridgeY + 0.9, 12);
  });

  it("places the dragons at the ornament ends of the ridge", () => {
    const spec = roofSpec(getBuilding());
    const ornament = ridgeOrnamentSpec(spec);
    expect(ornament.dragonBaseX).toBeCloseTo(1.25, 12);
    expect(ornament.dragonBaseX).toBeLessThanOrEqual(spec.ridgeHalf);
    // Framing bounds use the tip radius.
    expect(DAU_DAO_TIP_RADIUS).toBeGreaterThan(0);
  });
});
