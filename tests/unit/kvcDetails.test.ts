import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  BOARD_FACE_GROUP,
  BOARD_LACQUER_GROUP,
  CAU_DOI,
  CAU_DOI_ATLAS_ORDER,
  GALLERY_FRIEZE,
  HOANH_PHI,
  KVC_DAU_DAO,
  KVC_DAU_DAO_HOSTS,
  KVC_DAU_DAO_MODEL_URL,
  KVC_DETAIL_HOSTS,
  LANTERN,
  PILLAR_RELIEF,
  cauDoiAtlasRange,
  cauDoiBoardsGeometry,
  cauDoiPlacements,
  galleryFriezeMatrices,
  galleryFriezeShellGeometry,
  hoanhPhiBoardsGeometry,
  hoanhPhiPlacements,
  kvcDatums,
  kvcDauDaoMatrices,
  kvcDetailTextureUrls,
  kvcHipExit,
  lanternLayout,
  pillarReliefMatrices,
} from "@/geometry/kvcDetails";
import { monumentHasHeritageDecor } from "@/geometry/heritageDecor";
import { getMonumentManifest } from "@/lib/monumentManifest";
import { kvcDetailVisible } from "@/scene/KhueVanCacDetails";
import {
  KVC_BALUSTER_PROFILE,
  KVC_BALUSTER_SEGMENTS,
  KVC_RAIL,
  kvcBalusterGeometry,
  kvcBalusterLayout,
  kvcBalusterMatrices,
} from "@/geometry/kvcBalusters";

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

  it("is a 3-layer pierced shell 25 mm deep in one 6-triangle geometry", () => {
    const geometry = galleryFriezeShellGeometry();
    const position = geometry.getAttribute("position");
    const triangles = (geometry.index?.count ?? position.count) / 3;
    expect(triangles).toBe(6);
    const depths = new Set<number>();
    for (let index = 0; index < position.count; index += 1) {
      depths.add(Math.round(position.getZ(index) * 10000) / 10000);
    }
    expect([...depths].sort((a, b) => a - b)).toEqual([-0.0125, 0, 0.0125]);
    geometry.computeBoundingBox();
    const size = geometry.boundingBox!.getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(GALLERY_FRIEZE.width, 6);
    expect(size.y).toBeCloseTo(GALLERY_FRIEZE.height, 6);
    expect(size.z).toBeCloseTo(0.025, 6);
    expect(geometry.getAttribute("uv").count).toBe(position.count);
    // The shell stays clear of the gallery deck edge it hangs from.
    expect(GALLERY_FRIEZE.offset - GALLERY_FRIEZE.shellDepth / 2).toBeGreaterThan(
      kvcDatums().galleryHalf,
    );
    geometry.dispose();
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

describe("merged gilt boards", () => {
  function groupTriangles(geometry: THREE.BufferGeometry, materialIndex: number): number {
    return geometry.groups
      .filter((group) => group.materialIndex === materialIndex)
      .reduce((sum, group) => sum + group.count / 3, 0);
  }

  it("packs the four couplet lines into equal atlas columns", () => {
    expect(CAU_DOI_ATLAS_ORDER).toEqual(["left", "right", "sideLeft", "sideRight"]);
    expect(CAU_DOI_ATLAS_ORDER.map(cauDoiAtlasRange)).toEqual([
      [0, 0.25],
      [0.25, 0.5],
      [0.5, 0.75],
      [0.75, 1],
    ]);
  });

  it("draws all 8 câu đối in two groups, each face sampling only its own column", () => {
    const placements = cauDoiPlacements();
    const geometry = cauDoiBoardsGeometry(placements);
    expect(geometry.groups.map((group) => group.materialIndex)).toEqual([
      BOARD_FACE_GROUP,
      BOARD_LACQUER_GROUP,
    ]);
    expect(groupTriangles(geometry, BOARD_FACE_GROUP)).toBe(8 * 2);
    expect(groupTriangles(geometry, BOARD_LACQUER_GROUP)).toBe(8 * 10);
    const uv = geometry.getAttribute("uv");
    const normal = geometry.getAttribute("normal");
    const position = geometry.getAttribute("position");
    const faceGroup = geometry.groups[0]!;
    for (let board = 0; board < placements.length; board += 1) {
      const placement = placements[board]!;
      const [u0, u1] = cauDoiAtlasRange(placement.line);
      const outward = new THREE.Vector3(Math.sin(placement.yaw), 0, Math.cos(placement.yaw));
      for (let corner = 0; corner < 6; corner += 1) {
        const index = faceGroup.start + board * 6 + corner;
        expect(uv.getX(index)).toBeGreaterThanOrEqual(u0 - 1e-6);
        expect(uv.getX(index)).toBeLessThanOrEqual(u1 + 1e-6);
        const n = new THREE.Vector3(normal.getX(index), normal.getY(index), normal.getZ(index));
        expect(n.dot(outward)).toBeCloseTo(1, 6);
        expect(position.getY(index)).toBeCloseTo(
          CAU_DOI.centreY + (position.getY(index) > CAU_DOI.centreY ? 1 : -1) * (CAU_DOI.height / 2),
          6,
        );
      }
    }
    geometry.dispose();
  });

  it("draws both hoành phi and their frames in two groups, tilted 7° forward", () => {
    const geometry = hoanhPhiBoardsGeometry();
    expect(geometry.groups.map((group) => group.materialIndex)).toEqual([
      BOARD_FACE_GROUP,
      BOARD_LACQUER_GROUP,
    ]);
    expect(groupTriangles(geometry, BOARD_FACE_GROUP)).toBe(2 * 2);
    expect(groupTriangles(geometry, BOARD_LACQUER_GROUP)).toBe(2 * 10 + 2 * 12);
    const normal = geometry.getAttribute("normal");
    const first = geometry.groups[0]!.start;
    const faceNormal = new THREE.Vector3(normal.getX(first), normal.getY(first), normal.getZ(first));
    const tilt = THREE.MathUtils.radToDeg(Math.asin(-faceNormal.y));
    expect(Math.abs(tilt)).toBeCloseTo(HOANH_PHI.tilt * (180 / Math.PI), 4);
    geometry.dispose();
  });
});

describe("instanced balustrade spindles", () => {
  const d = kvcDatums();
  const layout = kvcBalusterLayout(d);

  it("places 96 con tiện spindles, 24 per side, between the corner posts", () => {
    expect(layout.spots).toHaveLength(96);
    const rail = d.galleryHalf - KVC_RAIL.inset;
    const keys = new Set(layout.spots.map(([x, z]) => `${x.toFixed(4)},${z.toFixed(4)}`));
    expect(keys.size).toBe(96);
    for (const [x, z] of layout.spots) {
      const onX = Math.abs(Math.abs(x) - rail) < 1e-9;
      const onZ = Math.abs(Math.abs(z) - rail) < 1e-9;
      expect(onX !== onZ).toBe(true);
      const along = onX ? z : x;
      expect(Math.abs(along)).toBeLessThan(rail - KVC_RAIL.postSize / 2);
    }
    expect(kvcBalusterMatrices(layout)).toHaveLength(96);
  });

  it("spans from inside the bottom rail to inside the top rail", () => {
    expect(layout.baseY).toBeLessThan(d.galleryTop + KVC_RAIL.height);
    expect(layout.baseY).toBeGreaterThan(d.galleryTop);
    const top = layout.baseY + layout.height;
    expect(top).toBeGreaterThan(d.galleryTop + d.railingHeight - KVC_RAIL.height);
    expect(top).toBeLessThan(d.galleryTop + d.railingHeight);
  });

  it("shares one 10-segment lathe of 100 triangles across all 96 instances", () => {
    const geometry = kvcBalusterGeometry(layout.height);
    expect(KVC_BALUSTER_SEGMENTS).toBe(10);
    const triangles = (geometry.index?.count ?? 0) / 3;
    expect(triangles).toBe((KVC_BALUSTER_PROFILE.length - 1) * KVC_BALUSTER_SEGMENTS * 2);
    expect(geometry.getAttribute("uv")).toBeDefined();
    geometry.computeBoundingBox();
    expect(geometry.boundingBox!.min.y).toBeCloseTo(0, 6);
    expect(geometry.boundingBox!.max.y).toBeCloseTo(layout.height, 6);
    geometry.dispose();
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
  it("ships 12 WebP maps (albedo, normal, ORM per detail) within the 850 KB budget", () => {
    const urls = kvcDetailTextureUrls();
    expect(urls).toHaveLength(12);
    expect(urls.filter((url) => url.endsWith("-orm.webp"))).toHaveLength(4);
    let total = 0;
    for (const url of urls) {
      const file = path.join(ROOT, "public", url);
      expect(existsSync(file), url).toBe(true);
      const header = readFileSync(file).subarray(0, 12).toString("latin1");
      expect(header.slice(0, 4), url).toBe("RIFF");
      expect(header.slice(8, 12), url).toBe("WEBP");
      total += statSync(file).size;
    }
    expect(total).toBeLessThan(850 * 1024);
  });
});

describe("corner đầu đao finials", () => {
  const d = kvcDatums();

  it("places 8 finials on the lifted and flared curved roof corners", () => {
    const matrices = kvcDauDaoMatrices();
    expect(matrices).toHaveLength(8);
    expect(KVC_DAU_DAO_HOSTS).toHaveLength(8);
    const tiers = [
      {
        matrices: matrices.slice(0, 4),
        eaveHalf: d.lowerEaveHalf,
        eaveY: d.lowerEaveY,
        lift: 0.25,
        flare: 0.17,
        scale: KVC_DAU_DAO.lowerScale,
        host: "lowerRoof",
        offset: 0,
      },
      {
        matrices: matrices.slice(4),
        eaveHalf: d.upperEaveHalf,
        eaveY: d.upperEaveY,
        lift: 0.19,
        flare: 0.13,
        scale: KVC_DAU_DAO.upperScale,
        host: "upperRoof",
        offset: 4,
      },
    ];
    for (const tier of tiers) {
      // qǐqiào lift > 0.15 m and chōngchū flare > 0.08 m on both tiers.
      expect(tier.lift).toBeGreaterThan(0.15);
      expect(tier.flare).toBeGreaterThan(0.08);
      for (const [index, matrix] of tier.matrices.entries()) {
        const { position, normal } = decompose(matrix);
        expect(position.y).toBeCloseTo(tier.eaveY + tier.lift, 6);
        expect(Math.abs(position.x)).toBeCloseTo(tier.eaveHalf + tier.flare, 6);
        expect(Math.abs(position.z)).toBeCloseTo(tier.eaveHalf + tier.flare, 6);
        expect(KVC_DAU_DAO_HOSTS[index + tier.offset]).toBe(tier.host);
        expect(normal.length()).toBeCloseTo(1, 6);
      }
    }
  });

  it("sits every finial base above the eave datum, never below the drip tiles", () => {
    // The GLB base lip dips 0.048 below its origin.
    const baseLip = 0.048;
    const matrices = kvcDauDaoMatrices();
    for (const matrix of matrices.slice(0, 4)) {
      const { position } = decompose(matrix);
      expect(position.y - baseLip * KVC_DAU_DAO.lowerScale).toBeGreaterThan(d.lowerEaveY);
    }
    for (const matrix of matrices.slice(4)) {
      const { position } = decompose(matrix);
      expect(position.y - baseLip * KVC_DAU_DAO.upperScale).toBeGreaterThan(d.upperEaveY);
    }
  });

  it("composes yaw and corner hip exit pitch so the finial is G1 (< 5°)", () => {
    const matrices = kvcDauDaoMatrices();
    const signs: [number, number][] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    const cases = [
      { matrices: matrices.slice(0, 4), tier: "lower" as const, scale: KVC_DAU_DAO.lowerScale },
      { matrices: matrices.slice(4), tier: "upper" as const, scale: KVC_DAU_DAO.upperScale },
    ];
    for (const entry of cases) {
      for (const [index, matrix] of entry.matrices.entries()) {
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        matrix.decompose(position, quaternion, scale);
        const [sx, sz] = signs[index] ?? [1, 1];
        const exit = kvcHipExit(entry.tier, sx, sz);
        expect(position.x).toBeCloseTo(exit.position[0], 6);
        expect(position.y).toBeCloseTo(exit.position[1], 6);
        expect(position.z).toBeCloseTo(exit.position[2], 6);
        const tip = new THREE.Vector3(1, 0, 0).applyQuaternion(quaternion);
        const tangent = new THREE.Vector3(...exit.tangent);
        const angle = THREE.MathUtils.radToDeg(tip.angleTo(tangent));
        expect(angle).toBeLessThan(5);
        expect(tip.y).toBeCloseTo(tangent.y, 6);
        expect(scale.x).toBeCloseTo(entry.scale, 6);
        expect(scale.y).toBeCloseTo(entry.scale, 6);
        expect(scale.z).toBeCloseTo(entry.scale, 6);
      }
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
