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

  it("mounts 4 câu đối flush on the wall bays beside the sun windows", () => {
    const placements = cauDoiPlacements();
    expect(placements).toHaveLength(4);
    for (const placement of placements) {
      const [x, y, z] = placement.position;
      expect(Math.abs(x)).toBeCloseTo(1.26, 6);
      expect(y).toBeCloseTo(5.3, 6);
      expect(Math.abs(z) - CAU_DOI.depth / 2).toBeCloseTo(d.wallHalf + 0.001, 6);
      expect(Math.abs(x) - CAU_DOI.width / 2).toBeGreaterThan(d.windowOpening / 2);
    }
    expect(CAU_DOI.width).toBeCloseTo(0.24, 6);
    expect(CAU_DOI.height).toBeCloseTo(1.12, 6);
    expect(CAU_DOI.centreY - CAU_DOI.height / 2).toBeGreaterThan(4.65);
    // Each face has one first (right) line and one second (left) line.
    for (const side of [1, -1]) {
      const lines = placements
        .filter((p) => Math.sign(p.position[2]) === side)
        .map((p) => p.line)
        .sort();
      expect(lines).toEqual(["left", "right"]);
    }
    const front = placements.find((p) => p.position[2] > 0 && p.line === "right");
    expect(front?.position[0]).toBeGreaterThan(0);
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
  it("ships every WebP map on disk within the 700 KB budget", () => {
    const urls = kvcDetailTextureUrls();
    expect(urls).toHaveLength(16);
    let total = 0;
    for (const url of urls) {
      const file = path.join(ROOT, "public", url);
      expect(existsSync(file), url).toBe(true);
      const header = readFileSync(file).subarray(0, 12).toString("latin1");
      expect(header.slice(0, 4), url).toBe("RIFF");
      expect(header.slice(8, 12), url).toBe("WEBP");
      total += statSync(file).size;
    }
    expect(total).toBeLessThan(700 * 1024);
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
    for (const [index, matrix] of lower.entries()) {
      const { position, normal } = decompose(matrix);
      expect(position.y).toBeCloseTo(d.lowerEaveY + KVC_DAU_DAO.lowerLift, 6);
      expect(Math.abs(position.x)).toBeCloseTo(d.lowerEaveHalf, 6);
      expect(Math.abs(position.z)).toBeCloseTo(d.lowerEaveHalf, 6);
      expect(KVC_DAU_DAO_HOSTS[index]).toBe("lowerRoof");
      expect(normal.length()).toBeCloseTo(1, 6);
    }
    for (const [index, matrix] of upper.entries()) {
      const { position, normal } = decompose(matrix);
      expect(position.y).toBeCloseTo(d.upperEaveY + KVC_DAU_DAO.upperLift, 6);
      expect(Math.abs(position.x)).toBeCloseTo(d.upperEaveHalf, 6);
      expect(Math.abs(position.z)).toBeCloseTo(d.upperEaveHalf, 6);
      expect(KVC_DAU_DAO_HOSTS[index + 4]).toBe("upperRoof");
      expect(normal.length()).toBeCloseTo(1, 6);
    }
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
