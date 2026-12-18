import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  CAU_DOI,
  GALLERY_FRIEZE,
  HOANH_PHI,
  KVC_DAU_DAO,
  KVC_DAU_DAO_HOSTS,
  KVC_DAU_DAO_MODEL_URL,
  KVC_DETAIL_HOSTS,
  LANTERN,
  PILLAR_RELIEF,
  cauDoiPlacements,
  galleryFriezeMatrices,
  hoanhPhiPlacements,
  kvcDatums,
  kvcDauDaoMatrices,
  kvcDetailTextureUrls,
  lanternLayout,
  pillarReliefMatrices,
} from "@/geometry/kvcDetails";
import { monumentHasHeritageDecor } from "@/geometry/heritageDecor";
import { getMonumentManifest } from "@/lib/monumentManifest";
import { kvcDetailVisible } from "@/scene/KhueVanCacDetails";

const ROOT = path.resolve(import.meta.dirname, "../..");

function decompose(matrix: THREE.Matrix4): { position: THREE.Vector3; normal: THREE.Vector3 } {
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  matrix.decompose(position, quaternion, new THREE.Vector3());
  return { position, normal: new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion) };
}

describe("Khuê Văn Các CAD datums", () => {
  it("derives the pillar, gallery, wall and roof datums from data/khue-van-cac.json", () => {
    const d = kvcDatums();
    expect(d.pillarCentre).toBeCloseTo(1.825, 6);
    expect(d.panelCentreY).toBeCloseTo(2.145, 6);
    expect(d.panelCutWidth).toBeCloseTo(0.61, 6);
    expect(d.panelCutHeight).toBeCloseTo(2.31, 6);
    expect(d.panelRecessBack).toBeCloseTo(0.405, 6);
    expect(d.beamsTop).toBeCloseTo(3.8, 6);
    expect(d.galleryHalf).toBeCloseTo(2.5, 6);
    expect(d.wallHalf).toBeCloseTo(1.75, 6);
    expect(d.lowerEaveY).toBeCloseTo(6.05, 6);
    expect(d.lowerRoofTopY).toBeCloseTo(6.95, 6);
    expect(d.windowCentreY + d.windowOpening / 2).toBeCloseTo(6.0, 6);
  });
});

describe("pillar relief panels", () => {
  const d = kvcDatums();
  const matrices = pillarReliefMatrices();

  it("places 16 panels, 4 faces on each of the 4 pillars", () => {
    expect(matrices).toHaveLength(16);
    const centres = new Set(
      matrices.map((matrix) => {
        const { position } = decompose(matrix);
        return `${Math.sign(position.x)},${Math.sign(position.z)}`;
      }),
    );
    expect(centres.size).toBe(4);
  });

  it("sits each panel inside its CAD recess, facing out of the pillar", () => {
    for (const matrix of matrices) {
      const { position, normal } = decompose(matrix);
      const cx = Math.sign(position.x) * d.pillarCentre;
      const cz = Math.sign(position.z) * d.pillarCentre;
      const offset = new THREE.Vector3(position.x - cx, 0, position.z - cz);
      expect(offset.length()).toBeCloseTo(PILLAR_RELIEF.offset, 6);
      expect(offset.normalize().dot(normal)).toBeCloseTo(1, 6);
      expect(position.y).toBeCloseTo(2.145, 6);
    }
    expect(PILLAR_RELIEF.offset).toBeGreaterThan(d.panelRecessBack);
    expect(PILLAR_RELIEF.offset).toBeLessThan(d.pillarWidth / 2);
    expect(PILLAR_RELIEF.width).toBeLessThan(d.panelCutWidth);
    expect(PILLAR_RELIEF.height).toBeLessThan(d.panelCutHeight);
  });
});

describe("gallery frieze strips", () => {
  it("runs 4 strips round the deck edge, facing outward", () => {
    const matrices = galleryFriezeMatrices();
    expect(matrices).toHaveLength(4);
    for (const matrix of matrices) {
      const { position, normal } = decompose(matrix);
      const along = Math.abs(normal.x) > 0.5 ? position.x : position.z;
      expect(Math.abs(along)).toBeCloseTo(GALLERY_FRIEZE.offset, 6);
      expect(normal.dot(new THREE.Vector3(position.x, 0, position.z).normalize())).toBeCloseTo(1, 6);
      expect(position.y).toBeCloseTo(3.85, 6);
    }
    expect(GALLERY_FRIEZE.offset).toBeGreaterThan(kvcDatums().galleryHalf + 0.02);
    expect(GALLERY_FRIEZE.width).toBeCloseTo(5.04, 6);
  });
});

describe("hoành phi and câu đối", () => {
  const d = kvcDatums();

  it("hangs one hoành phi on the front and one on the back wall, tilted 7°", () => {
    const placements = hoanhPhiPlacements();
    expect(placements).toHaveLength(2);
    expect(placements.map((p) => Math.sign(p.position[2]))).toEqual([1, -1]);
    for (const placement of placements) {
      expect(placement.position[0]).toBe(0);
      expect(placement.position[1]).toBeCloseTo(5.83, 6);
      expect(Math.abs(placement.position[2])).toBeCloseTo(1.815, 6);
      expect(THREE.MathUtils.radToDeg(placement.tilt)).toBeCloseTo(7, 6);
    }
    expect(HOANH_PHI.centreY + HOANH_PHI.frameHeight / 2).toBeLessThanOrEqual(d.lowerEaveY);
    expect(HOANH_PHI.offset - HOANH_PHI.depth / 2).toBeGreaterThan(d.wallHalf);
  });

  it("mounts 8 câu đối flush on all four wall faces beside the sun windows", () => {
    const placements = cauDoiPlacements();
    expect(placements).toHaveLength(8);
    const offset = d.wallHalf + CAU_DOI.depth / 2 + 0.001;
    for (const placement of placements) {
      const [x, y, z] = placement.position;
      expect(y).toBeCloseTo(5.3, 6);
      const onZ = Math.abs(z) === offset;
      expect(Math.abs(x) === offset).toBe(!onZ);
      if (onZ) {
        expect(Math.abs(x)).toBeCloseTo(CAU_DOI.centreX, 6);
        expect(Math.abs(z)).toBeCloseTo(offset, 6);
        expect(Math.abs(x) - CAU_DOI.width / 2).toBeGreaterThan(d.windowOpening / 2);
        // +Z faces +Z, -Z faces -Z.
        expect(THREE.MathUtils.radToDeg(placement.yaw)).toBeCloseTo(
          placement.position[2] > 0 ? 0 : 180,
          6,
        );
      } else {
        expect(Math.abs(z)).toBeCloseTo(CAU_DOI.centreX, 6);
        expect(Math.abs(x)).toBeCloseTo(offset, 6);
        expect(Math.abs(z) - CAU_DOI.width / 2).toBeGreaterThan(d.windowOpening / 2);
        // +X faces +X (yaw +90°), -X faces -X (yaw -90°).
        expect(THREE.MathUtils.radToDeg(placement.yaw)).toBeCloseTo(
          placement.position[0] > 0 ? 90 : -90,
          6,
        );
      }
    }
    expect(CAU_DOI.width).toBeCloseTo(0.24, 6);
    expect(CAU_DOI.height).toBeCloseTo(1.12, 6);
    expect(CAU_DOI.centreY - CAU_DOI.height / 2).toBeGreaterThan(4.65);
    // Every face carries one first (right) line and one second (left) line,
    // with the right line on the viewer's right when facing that face.
    const faces: [string, (p: (typeof placements)[number]) => boolean, string[]][] = [
      ["+Z", (p) => p.position[2] > 0 && Math.abs(p.position[0]) === CAU_DOI.centreX, ["left", "right"]],
      ["-Z", (p) => p.position[2] < 0 && Math.abs(p.position[0]) === CAU_DOI.centreX, ["left", "right"]],
      ["+X", (p) => p.position[0] > 0 && Math.abs(p.position[2]) === CAU_DOI.centreX, ["sideLeft", "sideRight"]],
      ["-X", (p) => p.position[0] < 0 && Math.abs(p.position[2]) === CAU_DOI.centreX, ["sideLeft", "sideRight"]],
    ];
    for (const [, matches, expected] of faces) {
      const onFace = placements.filter(matches);
      expect(onFace.map((p) => p.line).sort()).toEqual(expected);
    }
    const front = placements.find((p) => p.position[2] > 0 && p.line === "right");
    expect(front?.position[0]).toBeGreaterThan(0);
    const rightFace = placements.find((p) => p.position[0] > 0 && p.line === "sideRight");
    expect(rightFace?.position[2]).toBeLessThan(0);
    const leftFace = placements.find((p) => p.position[0] < 0 && p.line === "sideRight");
    expect(leftFace?.position[2]).toBeGreaterThan(0);
  });
});

describe("hanging lantern", () => {
  it("hangs on the central axis from the roof neck with 6 ribs", () => {
    const layout = lanternLayout();
    expect(layout.centre).toEqual([0, LANTERN.centreY, 0]);
    expect(layout.ribs).toHaveLength(6);
    expect(layout.rodBottomY).toBeCloseTo(LANTERN.centreY + LANTERN.height / 2, 6);
    expect(layout.rodTopY).toBeCloseTo(kvcDatums().lowerRoofTopY, 6);
    const d = kvcDatums();
    expect(LANTERN.centreY).toBeLessThan(d.windowCentreY + d.windowOpening / 2);
    expect(LANTERN.centreY).toBeGreaterThan(d.windowCentreY - d.windowOpening / 2);
  });
});

describe("build visibility", () => {
  const stages = getMonumentManifest("khue-van-cac").assembly.stages;

  it("ties every detail group to a real Khuê Văn Các part", () => {
    const parts = new Set(stages.flatMap((stage) => stage.parts));
    for (const host of Object.values(KVC_DETAIL_HOSTS)) {
      expect(parts.has(host), host).toBe(true);
    }
  });

  it("shows in overview, hides in explode and waits for the host part in build", () => {
    expect(kvcDetailVisible("lantern", "overview", 0)).toBe(true);
    expect(kvcDetailVisible("lantern", "explode", 1)).toBe(false);
    expect(kvcDetailVisible("pillarReliefs", "build", 0)).toBe(false);
    expect(kvcDetailVisible("pillarReliefs", "build", 1)).toBe(true);
    expect(kvcDetailVisible("lantern", "build", 0.5)).toBe(false);
    expect(kvcDetailVisible("lantern", "build", 1)).toBe(true);
  });

  it("reveals the pillar reliefs before the lantern", () => {
    const progress = Array.from({ length: 101 }, (_, i) => i / 100);
    const first = (group: "pillarReliefs" | "lantern") =>
      progress.find((p) => kvcDetailVisible(group, "build", p)) ?? 2;
    expect(first("pillarReliefs")).toBeLessThan(first("lantern"));
  });

  it("makes captures wait for the details on Khuê Văn Các", () => {
    expect(monumentHasHeritageDecor("khue-van-cac")).toBe(true);
    expect(monumentHasHeritageDecor("chua-mot-cot")).toBe(true);
  });
});

describe("detail texture files", () => {
  it("ships every WebP map on disk within the 900 KB budget", () => {
    const urls = kvcDetailTextureUrls();
    expect(urls).toHaveLength(22);
    let total = 0;
    for (const url of urls) {
      const file = path.join(ROOT, "public", url);
      expect(existsSync(file), url).toBe(true);
      const header = readFileSync(file).subarray(0, 12).toString("latin1");
      expect(header.slice(0, 4), url).toBe("RIFF");
      expect(header.slice(8, 12), url).toBe("WEBP");
      total += statSync(file).size;
    }
    expect(total).toBeLessThan(900 * 1024);
  });
});

describe("corner đầu đao finials", () => {
  const d = kvcDatums();

  it("places 8 finials on the 4 lower and 4 upper roof corners", () => {
    const matrices = kvcDauDaoMatrices();
    expect(matrices).toHaveLength(8);
    expect(KVC_DAU_DAO_HOSTS).toHaveLength(8);
    const lower = matrices.slice(0, 4);
    const upper = matrices.slice(4);
    const lowerPlan = d.lowerEaveHalf - KVC_DAU_DAO.lowerInset / Math.SQRT2;
    const upperPlan = d.upperEaveHalf - KVC_DAU_DAO.upperInset / Math.SQRT2;
    for (const [index, matrix] of lower.entries()) {
      const { position, normal } = decompose(matrix);
      expect(position.y).toBeCloseTo(d.lowerEaveY + KVC_DAU_DAO.lowerLift, 6);
      expect(Math.abs(position.x)).toBeCloseTo(lowerPlan, 6);
      expect(Math.abs(position.z)).toBeCloseTo(lowerPlan, 6);
      expect(KVC_DAU_DAO_HOSTS[index]).toBe("lowerRoof");
      expect(normal.length()).toBeCloseTo(1, 6);
    }
    for (const [index, matrix] of upper.entries()) {
      const { position, normal } = decompose(matrix);
      expect(position.y).toBeCloseTo(d.upperEaveY + KVC_DAU_DAO.upperLift, 6);
      expect(Math.abs(position.x)).toBeCloseTo(upperPlan, 6);
      expect(Math.abs(position.z)).toBeCloseTo(upperPlan, 6);
      expect(KVC_DAU_DAO_HOSTS[index + 4]).toBe("upperRoof");
      expect(normal.length()).toBeCloseTo(1, 6);
    }
  });

  it("seats every finial base on the eave top, never below the drip tiles", () => {
    // Fascia heights in model-builder/src/khue-van-cac/parts/roof.ts.
    const [lowerFascia, upperFascia] = [0.12, 0.1];
    // The GLB base lip dips 0.048 below its origin.
    const baseLip = 0.048;
    expect(KVC_DAU_DAO.lowerLift).toBeGreaterThanOrEqual(lowerFascia);
    expect(KVC_DAU_DAO.upperLift).toBeGreaterThanOrEqual(upperFascia);
    expect(KVC_DAU_DAO.lowerLift - baseLip * KVC_DAU_DAO.lowerScale).toBeGreaterThanOrEqual(
      lowerFascia - 0.01,
    );
    expect(KVC_DAU_DAO.upperLift - baseLip * KVC_DAU_DAO.upperScale).toBeGreaterThanOrEqual(
      upperFascia - 0.01,
    );
    expect(KVC_DAU_DAO.lowerInset).toBeGreaterThanOrEqual(0.32);
    expect(KVC_DAU_DAO.lowerInset).toBeLessThanOrEqual(0.38);
    expect(KVC_DAU_DAO.upperInset).toBeGreaterThanOrEqual(0.25);
    expect(KVC_DAU_DAO.upperInset).toBeLessThanOrEqual(0.3);
    // The sculpt sheathes the CAD corner tube head: its outer tip (1 m long
    // model) must reach past the head sphere at 0.2232 + 0.058 m (0.85x on the
    // upper tier) beyond the eave corner.
    expect(KVC_DAU_DAO.lowerScale - KVC_DAU_DAO.lowerInset).toBeGreaterThan(0.2232 + 0.058);
    expect(KVC_DAU_DAO.upperScale - KVC_DAU_DAO.upperInset).toBeGreaterThan(
      (0.2232 + 0.058) * 0.85,
    );
  });

  it("sweeps every finial's +X tip out along its roof corner diagonal", () => {
    const matrices = kvcDauDaoMatrices();
    for (const matrix of matrices) {
      const position = new THREE.Vector3();
      const quaternion = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      matrix.decompose(position, quaternion, scale);
      const tip = new THREE.Vector3(1, 0, 0).applyQuaternion(quaternion);
      const diagonal = new THREE.Vector3(
        Math.sign(position.x),
        0,
        Math.sign(position.z),
      ).normalize();
      expect(tip.x).toBeCloseTo(diagonal.x, 6);
      expect(tip.z).toBeCloseTo(diagonal.z, 6);
      expect(tip.y).toBeCloseTo(0, 6);
      expect(scale.x).toBeCloseTo(scale.z, 6);
      const expected =
        position.y < d.upperEaveY ? KVC_DAU_DAO.lowerScale : KVC_DAU_DAO.upperScale;
      expect(scale.x).toBeCloseTo(expected, 6);
    }
  });

  it("ships the normalized heritage roof sculpts on disk within their budgets", () => {
    expect(KVC_DAU_DAO_MODEL_URL).toBe("/models/khue-van-cac/heritage/dauDao.glb");
    const dauDao = path.join(ROOT, "public", KVC_DAU_DAO_MODEL_URL);
    const roofOrnaments = path.join(
      ROOT,
      "public",
      "models",
      "khue-van-cac",
      "heritage",
      "roofOrnaments.glb",
    );
    for (const [file, maxBytes] of [
      [dauDao, 150 * 1024],
      [roofOrnaments, 450 * 1024],
    ] as const) {
      expect(existsSync(file), file).toBe(true);
      expect(statSync(file).size, file).toBeGreaterThan(0);
      expect(statSync(file).size, file).toBeLessThanOrEqual(maxBytes);
      const header = readFileSync(file).subarray(0, 4).toString("latin1");
      expect(header, file).toBe("glTF");
    }
  });
});
