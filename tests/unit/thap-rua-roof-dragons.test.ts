import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  getMonumentDetailSpec,
  type InstancedGlbGroup,
} from "@/geometry/detailOverlaySpecs";
import { scultaModelRotationY } from "@/geometry/scultaAssets";

const root = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "..");

const building = JSON.parse(
  readFileSync(path.join(root, "data", "thap-rua.json"), "utf8"),
) as { params: Record<string, { value: number }> };

function param(key: string): number {
  const entry = building.params[key];
  if (entry === undefined) throw new Error(`missing thap-rua param ${key}`);
  return entry.value;
}

// Mirrors model-builder/src/thap-rua/parts/roof.ts and roof-surface.ts.
const EAVE_HALF_X = param("roof.eaveLength") / 2;
const EAVE_HALF_Y = param("roof.eaveWidth") / 2;
const TOP_HALF_X = 0.26;
const TOP_HALF_Y = 0.1;
const SIGMA = 0.2;
const EAVE_Z =
  param("plinth.height") + param("tier1.height") + param("tier2.height") + param("tier3.height");
const SURFACE_TOP_Z = EAVE_Z + param("roof.height") - 0.09;
const CORNER_LIFT = param("roof.cornerLift");
const WING = { deltaFlare: 0.14, betaZ: 0.7, qZ: 2.4, betaR: 0.55, qR: 3 };
const HIP_BAND_RAISE = 0.06;
const HIP_BAND_BASE_RAISE = 0.012;
const HIP_BAND_THICKNESS = 0.045;
const HIP_BAND_TAPER_START = 0.07;
const HIP_BAND_TAPER_END = 0.3;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function hipBandRaise(v: number): number {
  return (
    HIP_BAND_BASE_RAISE +
    (HIP_BAND_RAISE - HIP_BAND_BASE_RAISE) *
      smoothstep(HIP_BAND_TAPER_START, HIP_BAND_TAPER_END, v)
  );
}

/** Sculta-frame hip seam point H(v) (x, y plan, z up). */
function hipPoint(sx: number, sy: number, v: number): [number, number, number] {
  const a = 1 - v;
  const b = v;
  const w = 1.15;
  const denom = a * a + 2 * w * a * b + b * b;
  const control = 2 * w * a * b;
  const rho = (control * 0.45 + b * b) / denom;
  const zeta = (control * (0.45 - SIGMA) + b * b) / denom;
  const rx = EAVE_HALF_X + (TOP_HALF_X - EAVE_HALF_X) * rho;
  const ry = EAVE_HALF_Y + (TOP_HALF_Y - EAVE_HALF_Y) * rho;
  const flare = WING.deltaFlare * (1 - v) ** WING.qR;
  const lift = CORNER_LIFT * (1 - v) ** WING.qZ;
  return [
    sx * (rx + flare),
    sy * (ry + flare),
    EAVE_Z + (SURFACE_TOP_Z - EAVE_Z) * zeta + lift,
  ];
}

/** Sculta (x, y, z-up) -> viewer world after the PI turn: (-x, z, y). */
function toWorld(point: [number, number, number]): THREE.Vector3 {
  return new THREE.Vector3(-point[0], point[2], point[1]);
}

/** Hip band top (world) at hip parameter v of one corner. */
function hipBandTopWorld(sx: number, sy: number, v: number): THREE.Vector3 {
  const point = hipPoint(sx, sy, v);
  return toWorld([
    point[0],
    point[1],
    point[2] + hipBandRaise(v) + HIP_BAND_THICKNESS / 2,
  ]);
}

function dragonGroup(): InstancedGlbGroup {
  const spec = getMonumentDetailSpec("thap-rua");
  const group = spec?.groups.find(
    (candidate): candidate is InstancedGlbGroup =>
      candidate.kind === "instanced_glb",
  );
  if (group === undefined) throw new Error("missing Tháp Rùa instanced GLB group");
  return group;
}

function worldMatrix(monumentId: string, local: THREE.Matrix4): THREE.Matrix4 {
  return new THREE.Matrix4()
    .makeRotationY(scultaModelRotationY(monumentId))
    .multiply(local);
}

describe("Tháp Rùa ceramic-mosaic roof dragons", () => {
  const group = dragonGroup();
  const matrices = group.matrices().map((local) => worldMatrix("thap-rua", local));

  it("instances the Meshy ceramic GLB four times on the roofFinials host", () => {
    expect(group.modelUrl).toBe("/models/thap-rua/heritage/roofDragon.glb");
    expect(group.preserveEmbeddedMaterials).toBe(true);
    expect(group.hostPartId).toBe("roofFinials");
    expect(group.epistemicTier).toBe("ai_detail");
    expect(matrices).toHaveLength(4);
  });

  it("scales every dragon to an authentic 1.05–1.15 m length", () => {
    for (const matrix of matrices) {
      const scale = new THREE.Vector3();
      matrix.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
      expect(scale.x).toBeCloseTo(scale.y, 9);
      expect(scale.y).toBeCloseTo(scale.z, 9);
      const length = 1.902 * scale.x;
      expect(length).toBeGreaterThanOrEqual(1.05);
      expect(length).toBeLessThanOrEqual(1.15);
    }
  });

  it("seats every dragon on a hip with its head outward and upward at the corner", () => {
    for (const matrix of matrices) {
      const position = new THREE.Vector3().setFromMatrixPosition(matrix);
      const axisX = new THREE.Vector3(1, 0, 0).transformDirection(matrix);
      const axisY = new THREE.Vector3(0, 1, 0).transformDirection(matrix);
      const sx = position.x > 0 ? -1 : 1;
      const sy = position.z > 0 ? 1 : -1;
      // Local +X points inward up the hip: azimuth along the diagonal, pitch up.
      const yawDeg = THREE.MathUtils.radToDeg(Math.atan2(-axisX.z, axisX.x));
      const expectedYaw = THREE.MathUtils.radToDeg(Math.atan2(sy, sx));
      expect(Math.abs(yawDeg - expectedYaw)).toBeLessThan(1);
      const pitchDeg = THREE.MathUtils.radToDeg(Math.asin(axisX.y));
      expect(pitchDeg).toBeGreaterThan(5);
      expect(pitchDeg).toBeLessThan(10);
      expect(axisY.y).toBeGreaterThan(0.98);

      const scale = new THREE.Vector3().setFromMatrixScale(matrix);
      const headTip = new THREE.Vector3(-0.956, 0, 0).applyMatrix4(matrix);
      expect(scale.x).toBeGreaterThan(0.5);
      const tailTip = new THREE.Vector3(0.946, 0, 0).applyMatrix4(matrix);
      const headRadius = Math.hypot(headTip.x, headTip.z);
      const tailRadius = Math.hypot(tailTip.x, tailTip.z);
      // Head at the upturned eave corner, tail toward the summit gourd.
      expect(headRadius).toBeGreaterThan(tailRadius + 0.4);
      expect(headRadius).toBeGreaterThan(2.0);
      // Head silhouette rises above the eave corner (7.76 m) toward the apex (8.8 m).
      const headTop = new THREE.Vector3(-0.7, 0.468, 0).applyMatrix4(matrix);
      expect(headTop.y).toBeGreaterThan(8.2);
      expect(headTop.y).toBeLessThan(8.6);

      // Saddle base seated in the hip band: no floating gap, no deep burial
      // (the 2.5 cm deeper tuck allows up to ~9.4 cm embed at the up-slope tail).
      for (const localX of [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9]) {
        const bottom = new THREE.Vector3(localX, -0.464, 0).applyMatrix4(matrix);
        const scultaX = -bottom.x;
        const scultaY = bottom.z;
        const cornerSx = scultaX >= 0 ? 1 : -1;
        const cornerSy = scultaY >= 0 ? 1 : -1;
        let bestV = 0;
        let bestDistance = Infinity;
        for (let step = 0; step <= 400; step += 1) {
          const v = step / 400;
          const hip = hipPoint(cornerSx, cornerSy, v);
          const distance = Math.hypot(hip[0] - scultaX, hip[1] - scultaY);
          if (distance < bestDistance) {
            bestDistance = distance;
            bestV = v;
          }
        }
        expect(bestDistance, `localX ${localX}`).toBeLessThan(0.06);
        const bandTop = hipBandTopWorld(cornerSx, cornerSy, bestV);
        const embed = bandTop.y - bottom.y;
        expect(embed, `localX ${localX} floating`).toBeGreaterThanOrEqual(-0.002);
        expect(embed, `localX ${localX} buried`).toBeLessThan(0.105);
      }
    }
  });

  it("places the four dragons symmetrically on the four roof corners", () => {
    const positions = matrices.map((matrix) =>
      new THREE.Vector3().setFromMatrixPosition(matrix).toArray(),
    );
    const radiusX = Math.abs(positions[0]?.[0] ?? 0);
    const radiusZ = Math.abs(positions[0]?.[2] ?? 0);
    for (const position of positions) {
      expect(Math.abs(Math.abs(position[0] ?? 0) - radiusX)).toBeLessThan(1e-6);
      expect(Math.abs(Math.abs(position[2] ?? 0) - radiusZ)).toBeLessThan(1e-6);
      expect(position[1] ?? 0).toBeCloseTo(positions[0]?.[1] ?? 0, 6);
    }
    expect(new Set(positions.map((p) => `${Math.sign(p[0] ?? 0)},${Math.sign(p[2] ?? 0)}`)).size).toBe(4);
  });
});
