import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { kvcDimensions, loadKvcData } from "../src/khue-van-cac/data";
import {
  DAU_DAO_HEAD_RADIUS,
  DAU_DAO_PATH,
  DAU_DAO_RADIUS,
  UPPER_DAU_DAO_SCALE,
  dauDaoPath,
  roofTierReach,
} from "../src/khue-van-cac/parts/roof";
import {
  JUZHE_SIGMA_LOWER,
  JUZHE_SIGMA_UPPER,
  LOWER_WING,
  ROOF_CORNERS,
  SLOPE_IDS,
  UPPER_WING,
  cornerFlare,
  eaveArcSamples,
  eaveLift,
  hipCurve,
  hipExitTangent,
  hipPoint,
  juzheProfile,
  slopeGrid,
  slopeNormal,
  slopePoint,
  symmetryRmse,
  type RoofSurfaceParams,
  type SlopeId,
} from "../src/roof-surface";

const d = kvcDimensions(loadKvcData());

const LOWER: RoofSurfaceParams = {
  eaveHalfX: d.lowerEaveHalf,
  eaveHalfY: d.lowerEaveHalf,
  topHalfX: d.neckHalf,
  topHalfY: d.neckHalf,
  eaveZ: d.lowerEaveZ,
  topZ: d.lowerRoofTop,
  sigma: JUZHE_SIGMA_LOWER,
  wing: LOWER_WING,
};

const UPPER: RoofSurfaceParams = {
  eaveHalfX: d.upperEaveHalf,
  eaveHalfY: d.upperEaveHalf,
  topHalfX: d.ridgeHalf,
  topHalfY: 0.12,
  eaveZ: d.upperEaveZ,
  topZ: d.ridgeZ - 0.1,
  sigma: JUZHE_SIGMA_UPPER,
  wing: UPPER_WING,
};

function distance(a: [number, number, number], b: [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function angleDegrees(a: [number, number, number], b: [number, number, number]): number {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const length = Math.hypot(...a) * Math.hypot(...b);
  return (Math.acos(Math.min(1, Math.max(-1, dot / length))) * 180) / Math.PI;
}

describe("jǔzhé asymmetric rational Bézier profile", () => {
  it("keeps the exact endpoint datums on both tiers", () => {
    for (const sigma of [JUZHE_SIGMA_LOWER, JUZHE_SIGMA_UPPER]) {
      expect(juzheProfile(0, sigma)).toEqual({ rho: 0, zeta: 0 });
      expect(juzheProfile(1, sigma)).toEqual({ rho: 1, zeta: 1 });
    }
  });

  it("sags below the straight chord between the eave and the top", () => {
    for (const sigma of [JUZHE_SIGMA_LOWER, JUZHE_SIGMA_UPPER]) {
      for (const v of [0.1, 0.25, 0.5, 0.75, 0.9]) {
        const { rho, zeta } = juzheProfile(v, sigma);
        expect(zeta).toBeLessThan(rho);
      }
    }
  });

  it("is asymmetric: the lower tier sags more than the upper tier", () => {
    expect(juzheProfile(0.5, JUZHE_SIGMA_LOWER).zeta).toBeLessThan(
      juzheProfile(0.5, JUZHE_SIGMA_UPPER).zeta,
    );
  });
});

describe("qǐqiào vertical lift and chōngchū corner flare", () => {
  it("lifts the corner more than 0.15 m on both tiers with zero lift mid-eave", () => {
    expect(eaveLift(1, LOWER_WING)).toBeCloseTo(0.25, 12);
    expect(eaveLift(1, UPPER_WING)).toBeCloseTo(0.19, 12);
    expect(eaveLift(1, LOWER_WING)).toBeGreaterThan(0.15);
    expect(eaveLift(1, UPPER_WING)).toBeGreaterThan(0.15);
    expect(eaveLift(0, LOWER_WING)).toBe(0);
    expect(eaveLift(0, UPPER_WING)).toBe(0);
  });

  it("flares the corner more than 0.08 m horizontally on both tiers", () => {
    expect(cornerFlare(1, LOWER_WING)).toBeCloseTo(0.17, 12);
    expect(cornerFlare(1, UPPER_WING)).toBeCloseTo(0.13, 12);
    expect(cornerFlare(1, LOWER_WING)).toBeGreaterThan(0.08);
    expect(cornerFlare(1, UPPER_WING)).toBeGreaterThan(0.08);
    expect(cornerFlare(0, LOWER_WING)).toBe(0);
  });

  it("is even, monotone in |u| and finite-curved at u = 0", () => {
    for (const wing of [LOWER_WING, UPPER_WING]) {
      for (const u of [0.1, 0.3, 0.5, 0.7, 0.9, 1]) {
        expect(eaveLift(-u, wing)).toBeCloseTo(eaveLift(u, wing), 12);
        expect(cornerFlare(-u, wing)).toBeCloseTo(cornerFlare(u, wing), 12);
        expect(eaveLift(u, wing)).toBeGreaterThan(eaveLift(u - 0.01, wing));
      }
      const eps = 1e-3;
      const second =
        (eaveLift(eps, wing) - 2 * eaveLift(0, wing) + eaveLift(-eps, wing)) / (eps * eps);
      expect(Number.isFinite(second)).toBe(true);
      expect(Math.abs(second)).toBeLessThan(2);
    }
  });
});

describe("coupled double-curved roof surface", () => {
  it("meets along exact hip seams on all four corners for both tiers", () => {
    for (const surface of [LOWER, UPPER]) {
      for (const v of [0, 0.2, 0.5, 0.8, 1]) {
        for (const [sx, sy] of ROOF_CORNERS) {
          const slope: SlopeId = sy >= 0 ? "+Y" : "-Y";
          const other: SlopeId = sx >= 0 ? "+X" : "-X";
          const p = slopePoint(surface, slope, sx, v);
          const q = slopePoint(surface, other, sy, v);
          expect(distance(p, q)).toBeLessThan(1e-9);
        }
      }
    }
  });

  it("is symmetric across X = 0 and Y = 0 with RMSE below 1 mm", () => {
    expect(symmetryRmse(LOWER)).toBeLessThan(1e-3);
    expect(symmetryRmse(UPPER)).toBeLessThan(1e-3);
  });

  it("hits the lifted and flared corner datums", () => {
    for (const [surface, lift, flare] of [
      [LOWER, 0.25, 0.17],
      [UPPER, 0.19, 0.13],
    ] as [RoofSurfaceParams, number, number][]) {
      const corner = hipPoint(surface, 1, 1, 0);
      expect(corner[0]).toBeCloseTo(surface.eaveHalfX + flare, 9);
      expect(corner[1]).toBeCloseTo(surface.eaveHalfY + flare, 9);
      expect(corner[2]).toBeCloseTo(surface.eaveZ + lift, 9);
      const top = hipPoint(surface, 1, 1, 1);
      expect(top[2]).toBeCloseTo(surface.topZ, 9);
    }
  });

  it("builds unit outward normals and grid rows along the slope", () => {
    const grid = slopeGrid(LOWER, "+Y", 8, 6, 0.02);
    expect(grid).toHaveLength(7);
    expect(grid[0]).toHaveLength(9);
    for (const slope of SLOPE_IDS) {
      const normal = slopeNormal(LOWER, slope, 0.3, 0.4);
      expect(Math.hypot(...normal)).toBeCloseTo(1, 9);
      expect(normal[2]).toBeGreaterThan(0);
    }
  });

  it("samples the curved eave at uniform arc length with a unit downslope vector", () => {
    const samples = eaveArcSamples(LOWER, "+Y", 0.22, 0.14);
    expect(samples.length).toBeGreaterThan(10);
    const spacings = samples
      .slice(1)
      .map((sample, i) => distance(sample.point, samples[i]?.point ?? sample.point));
    for (const spacing of spacings) {
      expect(spacing).toBeCloseTo(spacings[0] ?? 0, 3);
    }
    for (const sample of samples) {
      expect(Math.hypot(...sample.downslope)).toBeCloseTo(1, 9);
      expect(sample.downslope[1]).toBeGreaterThan(0);
      expect(Number.isFinite(sample.downslope[2])).toBe(true);
    }
  });

  it("gives a unit hip exit tangent pointing out and slightly up", () => {
    for (const surface of [LOWER, UPPER]) {
      for (const [sx, sy] of ROOF_CORNERS) {
        const tangent = hipExitTangent(surface, sx, sy);
        expect(Math.hypot(...tangent)).toBeCloseTo(1, 9);
        expect(tangent[0] * sx).toBeGreaterThan(0);
        expect(tangent[1] * sy).toBeGreaterThan(0);
        expect(Math.abs(tangent[2])).toBeLessThan(0.1);
      }
    }
  });

  it("samples hip curves from the corner to the roof top", () => {
    const curve = hipCurve(LOWER, 1, 1, 6);
    expect(curve).toHaveLength(6);
    expect(curve[0]).toEqual(hipPoint(LOWER, 1, 1, 0));
    expect(curve[5]).toEqual(hipPoint(LOWER, 1, 1, 1));
  });
});

describe("G1 hip-to-đầu-đao tangent continuity", () => {
  it("launches every CAD đầu đao along the hip exit tangent within 5°", () => {
    for (const [surface, scale] of [
      [LOWER, 1],
      [UPPER, 0.85],
    ] as [RoofSurfaceParams, number][]) {
      for (const [sx, sy] of ROOF_CORNERS) {
        const path = dauDaoPath(surface, sx, sy, scale);
        const launch: [number, number, number] = [
          (path[1]?.[0] ?? 0) - (path[0]?.[0] ?? 0),
          (path[1]?.[1] ?? 0) - (path[0]?.[1] ?? 0),
          (path[1]?.[2] ?? 0) - (path[0]?.[2] ?? 0),
        ];
        const tangent = hipExitTangent(surface, sx, sy);
        expect(angleDegrees(launch, tangent)).toBeLessThan(5);
      }
    }
  });

  it("reports a roof reach larger than the corner flare on both tiers", () => {
    expect(roofTierReach(d, "lower")).toBeGreaterThan(0.17);
    expect(roofTierReach(d, "upper")).toBeGreaterThan(0.13);
  });

  it("keeps the CAD đầu đao tucked inside the sculpted heritage dauDao.glb envelope", () => {
    const glb = readFileSync(
      path.resolve(import.meta.dirname, "../../public/models/khue-van-cac/heritage/dauDao.glb"),
    );
    const jsonLength = glb.readUInt32LE(12);
    const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString("utf8")) as {
      meshes: { primitives: { attributes: { POSITION: number } }[] }[];
      accessors: {
        bufferView: number;
        byteOffset?: number;
        count: number;
        componentType: number;
        normalized?: boolean;
      }[];
      bufferViews: { byteOffset?: number; byteStride?: number }[];
      nodes: { translation?: number[]; scale?: number[] }[];
    };
    const binaryStart = 20 + jsonLength + 8;
    const primitive = json.meshes[0]!.primitives[0]!;
    const accessor = json.accessors[primitive.attributes.POSITION]!;
    const view = json.bufferViews[accessor.bufferView]!;
    const stride = view.byteStride ?? 6;
    const base = binaryStart + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const node = json.nodes[0]!;
    const translation = node.translation ?? [0, 0, 0];
    const scale = node.scale ?? [1, 1, 1];
    const yMaxByBin = new Map<number, number>();
    for (let i = 0; i < accessor.count; i += 1) {
      const read = (k: number) => {
        const raw = accessor.componentType === 5122
          ? glb.readInt16LE(base + i * stride + k * 2)
          : glb.readFloatLE(base + i * stride + k * 4);
        const value = accessor.normalized === true
          ? Math.max(raw / (accessor.componentType === 5122 ? 32767 : 65535), -1)
          : raw;
        return value * (scale[k] ?? 1) + (translation[k] ?? 0);
      };
      const x = read(0);
      const y = read(1);
      const key = Math.floor(x / 0.02);
      yMaxByBin.set(key, Math.max(yMaxByBin.get(key) ?? -Infinity, y));
    }
    const envelope = (x: number) => {
      const key = Math.floor(x / 0.02);
      let best = -Infinity;
      for (let k = key - 1; k <= key + 1; k += 1) {
        best = Math.max(best, yMaxByBin.get(k) ?? -Infinity);
      }
      return best;
    };
    for (const [cadScale, instanceScale] of [
      [1, 0.64],
      [UPPER_DAU_DAO_SCALE, 0.52],
    ] as const) {
      DAU_DAO_PATH.forEach(([ahead, rise], index) => {
        // The root is embedded inside the roof corner; the visible curl must
        // stay below the sculpt silhouette so no red CAD nub pokes through.
        if (index < 2) return;
        const radius = (index === DAU_DAO_PATH.length - 2 ? DAU_DAO_HEAD_RADIUS : DAU_DAO_RADIUS) * cadScale;
        const localX = (ahead * cadScale) / instanceScale;
        const localTop = ((rise * cadScale) + radius) / instanceScale;
        expect(localTop).toBeLessThan(envelope(localX) - 0.02);
      });
    }
    // Tube segments must be long enough for the miter joints.
    for (let i = 1; i < DAU_DAO_PATH.length; i += 1) {
      const [ax, ay] = DAU_DAO_PATH[i - 1]!;
      const [bx, by] = DAU_DAO_PATH[i]!;
      expect(Math.hypot(bx - ax, by - ay)).toBeGreaterThan(2 * DAU_DAO_RADIUS);
    }
  });
});
