import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import {
  DAU_DAO_TIP_RADIUS,
  FASCIA_SEGMENTS_PER_FACE,
  RAFTERS_PER_FACE,
  TILE_LIFT,
  TILE_OVERLAP,
  TILE_THICKNESS,
  TILE_WIDTH_OVERLAP,
  dauDaoSpec,
  eaveLift,
  fasciaLayout,
  gableLayouts,
  hipBandLayout,
  mainSlopeLift,
  pointOnFace,
  rafterLayout,
  ridgeBaseLayout,
  ridgeOrnamentSpec,
  roofFaces,
  roofSpec,
  roofTileLayout,
  tileColumnsPerFace,
  tileCourseCounts,
} from "@/geometry/roofCurve";
import { stepsLayout } from "@/geometry/steps";

/** Highest world-space corner of one placed tile. */
function tileTopY(tile: {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  scale: [number, number, number];
}): number {
  const quaternion = new THREE.Quaternion(...tile.quaternion);
  const origin = new THREE.Vector3(...tile.position);
  let top = Number.NEGATIVE_INFINITY;
  for (const x of [-0.5, 0.5]) {
    for (const y of [-0.5, 0.5]) {
      for (const z of [-0.5, 0.5]) {
        const corner = new THREE.Vector3(
          x * tile.scale[0],
          y * tile.scale[1],
          z * tile.scale[2],
        )
          .applyQuaternion(quaternion)
          .add(origin);
        top = Math.max(top, corner.y);
      }
    }
  }
  return top;
}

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
    const steps = stepsLayout(building);
    // The stair climbs from the pond bank (+z from startZ) to the floor edge.
    const stairDirection = new THREE.Vector3(0, 0, steps.endZ - steps.startZ).normalize();
    expect(stairDirection.z).toBeGreaterThan(0);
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
      // The band sits proud of the tile tops instead of cutting through them.
      expect(hip.radius).toBeGreaterThan(TILE_LIFT + TILE_THICKNESS);
    }
  });

  it("drives the gable layout from the cited gable parameters", () => {
    expect(gables).toHaveLength(Math.round(p(building, "roof.gableCount")));
    for (const gable of gables) {
      expect(gable.baseWidth).toBeCloseTo(p(building, "roof.gableBaseWidth"), 12);
      expect(gable.baseHalfWidth * 2).toBeCloseTo(
        p(building, "roof.gableBaseWidth"),
        12,
      );
    }
  });

  it("gives the main slope one continuous height field with no seam at |x| = ridgeHalf", () => {
    const mainFaces = roofFaces(spec).filter((face) => face.kind === "main");
    const r = spec.ridgeHalf;
    const h = spec.eaveHalf;
    for (const face of mainFaces) {
      for (const t of [0.1, 0.3, 0.45, 0.6, 0.8, 0.95]) {
        const z = h * (1 - t);
        const halfWidth = Math.max(r, z);
        // Sample either side of the old seam x = ±r, in plan and in height.
        for (const sign of [-1, 1]) {
          const uInside = (sign * (r - 1e-5)) / halfWidth;
          const uOutside = (sign * (r + 1e-5)) / halfWidth;
          const sFor = (u: number) => (face.sign > 0 ? (u + 1) / 2 : (1 - u) / 2);
          const a = pointOnFace(face, sFor(uInside), t, spec);
          const b = pointOnFace(face, sFor(uOutside), t, spec);
          expect(a.x).toBeCloseTo(sign * r, 4);
          expect(b.x).toBeCloseTo(sign * r, 4);
          expect(Math.abs(a.y - b.y)).toBeLessThan(1e-4);
          expect(a.z).toBeCloseTo(b.z, 12);
        }
      }
      // The height field itself is continuous across the gable base line z = r.
      for (const u of [-1, -0.5, 0, 0.5, 1]) {
        expect(mainSlopeLift(u, r - 1e-9, spec)).toBeCloseTo(
          mainSlopeLift(u, r + 1e-9, spec),
          8,
        );
      }
    }
  });

  it("meets the gable base at (±r, gableBaseY, ±r) and the ridge along z = 0", () => {
    for (const face of roofFaces(spec).filter((f) => f.kind === "main")) {
      for (const s of [0, 1]) {
        const gableBaseCorner = pointOnFace(face, s, 1 - spec.ridgeHalf / spec.eaveHalf, spec);
        expect(Math.abs(gableBaseCorner.x)).toBeCloseTo(spec.ridgeHalf, 12);
        expect(Math.abs(gableBaseCorner.z)).toBeCloseTo(spec.ridgeHalf, 12);
        expect(gableBaseCorner.y).toBeCloseTo(spec.gableBaseY, 12);
        // The rake edge follows the straight slope plane up to the ridge end.
        const ridgeEnd = pointOnFace(face, s, 1, spec);
        expect(ridgeEnd.y).toBeCloseTo(spec.ridgeY, 12);
        expect(ridgeEnd.z).toBeCloseTo(0, 12);
        expect(Math.abs(ridgeEnd.x)).toBeCloseTo(spec.ridgeHalf, 12);
      }
      const midEave = pointOnFace(face, 0.5, 0, spec);
      expect(midEave.y).toBeCloseTo(spec.eaveY, 12);
      expect(Math.abs(midEave.z)).toBeCloseTo(spec.eaveHalf, 12);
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

  it("staggers alternating courses by half a tile", () => {
    const even = tiles.filter((t) => t.row === 0 && t.face === 0);
    const odd = tiles.filter((t) => t.row === 1 && t.face === 0);
    expect(even.length).toBeGreaterThan(0);
    expect(odd.length).toBeGreaterThan(0);
    const evenStep = even[1].column - even[0].column;
    const oddStep = odd[1].column - odd[0].column;
    expect(evenStep).toBeCloseTo(oddStep, 12);
    // Compare the tiles nearest the middle of the course, clear of the hip
    // clipping at the outer edges.
    const nearestCentre = (row: typeof even) =>
      row.reduce((best, tile) =>
        Math.abs(tile.column - 0.5) < Math.abs(best.column - 0.5) ? tile : best,
      );
    const evenCentre = nearestCentre(even);
    const oddCentre = nearestCentre(odd);
    expect(Math.abs(oddCentre.column - evenCentre.column)).toBeCloseTo(
      evenStep / 2,
      12,
    );
  });

  it("lays main-slope courses continuously across |x| = ridgeHalf", () => {
    const r = spec.ridgeHalf;
    // Row 3 sits below the gable base line (z > r), so its tiles span the
    // old seam at x = ±r.
    const row = tiles.filter((t) => t.face === 0 && t.row === 3);
    const xs = row.map((t) => t.position[0]).sort((a, b) => a - b);
    expect(xs.some((x) => x < -r)).toBe(true);
    expect(xs.some((x) => x > r)).toBe(true);
    const steps = xs.slice(1).map((x, i) => x - xs[i]);
    // Uniform tile spacing across the whole course, including across x = ±r;
    // the small variation is the outward lift following the curved eave.
    for (const step of steps) {
      expect(step).toBeGreaterThan(spec.tileModuleWidth * 0.94);
      expect(step).toBeLessThan(spec.tileModuleWidth * 1.06);
    }
    // The step that straddles the seam matches its neighbours: no gap or
    // overlap jump at |x| = ridgeHalf.
    for (let i = 0; i < steps.length; i += 1) {
      const straddles =
        (xs[i] < -r && xs[i + 1] > -r) || (xs[i] < r && xs[i + 1] > r);
      if (!straddles) {
        continue;
      }
      const neighbours = [steps[i - 1], steps[i + 1]].filter(
        (value) => value !== undefined,
      );
      const reference =
        neighbours.reduce((sum, value) => sum + value, 0) / neighbours.length;
      expect(Math.abs(steps[i] - reference)).toBeLessThan(0.003);
    }
    // Every tile in the course sits at the same depth z: no step at the seam.
    const zs = row.map((t) => t.position[2]);
    const zMid = (Math.min(...zs) + Math.max(...zs)) / 2;
    for (const z of zs) {
      expect(Math.abs(z - zMid)).toBeLessThan(0.01);
    }
  });

  it("keeps the plaster ridge base visible above the top main-slope tile row", () => {
    const base = ridgeBaseLayout(spec);
    const topRow = tiles.filter(
      (tile) =>
        (tile.face === 0 || tile.face === 1) && tile.row === counts.main - 1,
    );
    expect(topRow.length).toBeGreaterThan(0);
    const tileTop = Math.max(...topRow.map(tileTopY));
    expect(base.topY).toBeGreaterThan(tileTop);
    expect(base.topY).toBeGreaterThan(spec.ridgeY);
  });

  it("clips main-slope tiles that would rise above the gable base at the corner", () => {
    const tileHalf = (spec.tileModuleWidth * TILE_WIDTH_OVERLAP) / 2;
    const nearGableCorner = tiles.filter((tile) => {
      if (tile.face !== 0 && tile.face !== 1) {
        return false;
      }
      const outer = Math.abs(tile.position[0]) + tileHalf;
      return (
        outer >= spec.ridgeHalf - spec.tileModuleWidth &&
        Math.abs(tile.position[2]) >= spec.ridgeHalf &&
        tileTopY(tile) > spec.gableBaseY
      );
    });
    expect(nearGableCorner).toHaveLength(0);
    // The course straddling the gable base line still covers the slope, but
    // stops short of the gable plane so no terracotta sliver shows past the
    // gable base corner.
    const straddlingRow = tiles.filter(
      (tile) =>
        (tile.face === 0 || tile.face === 1) &&
        tile.row ===
          Math.floor(counts.main * (1 - spec.ridgeHalf / spec.eaveHalf)),
    );
    expect(straddlingRow.length).toBeGreaterThan(0);
    for (const tile of straddlingRow) {
      expect(Math.abs(tile.position[0]) + tileHalf).toBeLessThan(
        spec.ridgeHalf - spec.tileModuleWidth,
      );
    }
  });

  it("keeps main-slope tiles inside the hip and rake lines", () => {
    const h = spec.eaveHalf;
    const tileHalf = (spec.tileModuleWidth * TILE_WIDTH_OVERLAP) / 2;
    for (const tile of tiles) {
      if (tile.face !== 0 && tile.face !== 1) {
        continue;
      }
      const z0 = h * (1 - tile.row / counts.main);
      const z1 = h * (1 - (tile.row + 1) / counts.main);
      const zUpper = z0 - (z0 - z1) * TILE_OVERLAP;
      const bound = Math.max(spec.ridgeHalf, zUpper);
      expect(Math.abs(tile.position[0]) + tileHalf).toBeLessThanOrEqual(
        bound + 1e-9,
      );
    }
  });

  it("caps the eave course with rounded noses on every eave face", () => {
    const eaveCourse = tiles.filter((tile) => tile.row === 0);
    for (let face = 0; face < 4; face += 1) {
      const faceTiles = eaveCourse.filter((tile) => tile.face === face);
      // Main-slope eave tiles are clipped at the hip corners (31 vs 35).
      expect(faceTiles.length).toBeGreaterThanOrEqual(columns - 4);
      expect(faceTiles.every((tile) => tile.row === 0)).toBe(true);
    }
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
