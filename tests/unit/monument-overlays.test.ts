import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  detailSpecTextureUrls,
  getMonumentDetailSpec,
  hasMonumentDetailSpec,
  monumentOverlayGroups,
  worldToScultaPlacement,
  type CoupletsAtlasGroup,
  type FramedPlaquesGroup,
  type InstancedGlbGroup,
  type PlanarPanelsGroup,
} from "@/geometry/detailOverlaySpecs";
import { monumentHasHeritageDecor } from "@/geometry/heritageDecor";
import { placementMatrix } from "@/geometry/kvcDetails";
import { scultaModelRotationY } from "@/geometry/scultaAssets";
import {
  detailEpistemicItems,
  detailItemTitle,
  epistemicTierCounts,
  partEpistemicDetails,
} from "@/lib/epistemicProvenance";

/** Apply the ManifestDetailLayer group rotation to a local matrix. */
function toWorldMatrix(monumentId: string, matrix: THREE.Matrix4): THREE.Matrix4 {
  return new THREE.Matrix4()
    .makeRotationY(scultaModelRotationY(monumentId))
    .multiply(matrix);
}

describe("declarative overlays for all three live monuments", () => {
  it("registers Stage 6.5 detail specs and heritage decor for all three monuments", () => {
    for (const monumentId of ["chua-mot-cot", "khue-van-cac", "thap-rua"]) {
      expect(hasMonumentDetailSpec(monumentId), monumentId).toBe(true);
      expect(getMonumentDetailSpec(monumentId), monumentId).not.toBeNull();
      expect(monumentHasHeritageDecor(monumentId), monumentId).toBe(true);
    }
  });

  it("wires the Chùa Một Cột overlays JSON into four runtime groups", () => {
    const spec = getMonumentDetailSpec("chua-mot-cot");
    expect(spec?.groups.map((group) => group.id)).toEqual([
      "pond-hoa-chanh-panels",
      "stair-cheek-reliefs",
      "hoanh-phi-lien-hoa-dai",
      "cau-doi-front-columns",
    ]);
    expect(spec?.groups.map((group) => group.kind)).toEqual([
      "planar_panels",
      "planar_panels",
      "framed_plaques",
      "couplets_atlas",
    ]);
    expect(spec?.groups.map((group) => group.hostPartId)).toEqual([
      "pond",
      "steps",
      "beams",
      "columns",
    ]);
    const urls = detailSpecTextureUrls(spec!);
    expect(urls).toHaveLength(12);
    for (const url of urls) {
      expect(url).toMatch(/^\/textures\/heritage\/chua-mot-cot\/details\//);
    }
  });

  it("places the Chùa Một Cột overlays in world space after the PI turn", () => {
    const groups = monumentOverlayGroups("chua-mot-cot");
    const pond = groups[0] as PlanarPanelsGroup;
    const pondMatrices = pond.matrices();
    // One textured panel per recessed parapet bay pocket: 9 + 9 + 9 + 8 = 35.
    expect(pondMatrices).toHaveLength(35);
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const world = toWorldMatrix("chua-mot-cot", pondMatrices[0]);
    world.decompose(position, quaternion, scale);
    expect(position.toArray()).toEqual([7.767, 1.3, -6.8889]);
    expect(scale.toArray().map((value) => Math.round(value * 1e6) / 1e6)).toEqual([
      1.2622,
      0.3,
      1,
    ]);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion);
    expect(normal.x).toBeCloseTo(1, 9);

    const plaque = groups[2] as FramedPlaquesGroup;
    const [plaquePlacement] = plaque.placements();
    expect(plaquePlacement?.position).toEqual([0, 6.5, 1.282]);
    // World yaw PI minus the group's PI turn leaves the local board facing +Z.
    expect(plaquePlacement?.yaw).toBeCloseTo(0, 6);
    const plaqueWorld = toWorldMatrix(
      "chua-mot-cot",
      placementMatrix(plaquePlacement!, 0),
    );
    const plaqueNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(
      new THREE.Quaternion().setFromRotationMatrix(plaqueWorld),
    );
    expect(plaqueNormal.z).toBeCloseTo(-1, 6);
    expect(plaque.board).toEqual({ width: 1.2, height: 0.375, depth: 0.04 });
    expect(plaque.frame?.width).toBeCloseTo(1.28, 6);

    const couplets = groups[3] as CoupletsAtlasGroup;
    expect(couplets.atlasColumns).toBe(2);
    const coupletPlacements = couplets.placements();
    expect(coupletPlacements[0]?.position[0]).toBeCloseTo(0.85, 9);
    expect(coupletPlacements[1]?.position[0]).toBeCloseTo(-0.85, 9);
    expect(coupletPlacements.map((p) => p.atlasColumn)).toEqual([0, 1]);
  });

  it("wires the Tháp Rùa overlays JSON into the plaque and dragon groups", () => {
    const spec = getMonumentDetailSpec("thap-rua");
    expect(spec?.groups.map((group) => group.id)).toEqual([
      "quy-son-thap-plaque",
      "roof-finials-ceramic-dragons",
    ]);
    expect(spec?.groups.map((group) => group.kind)).toEqual([
      "framed_plaques",
      "instanced_glb",
    ]);
    const [plaque, dragons] = spec?.groups as [
      FramedPlaquesGroup,
      InstancedGlbGroup,
    ];
    expect(plaque.kind).toBe("framed_plaques");
    expect(plaque.board).toEqual({ width: 0.96, height: 0.427, depth: 0.012 });
    const [placement] = plaque.placements();
    // World placement [0, 7.165, -1.002] rotated Y = PI becomes local
    // [0, 7.165, 1.002] with yaw 0 after the modelRotationY = PI inverse turn.
    expect(placement?.position).toEqual([0, 7.165, 1.002]);
    expect(placement?.yaw).toBeCloseTo(0, 6);
    const world = toWorldMatrix(
      "thap-rua",
      placementMatrix(placement!, placement?.tilt ?? 0),
    );
    const position = new THREE.Vector3().setFromMatrixPosition(world);
    expect(position.x).toBeCloseTo(0, 6);
    expect(position.y).toBeCloseTo(7.165, 6);
    expect(position.z).toBeCloseTo(-1.002, 6);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(
      new THREE.Quaternion().setFromRotationMatrix(world),
    );
    expect(normal.x).toBeCloseTo(0, 6);
    expect(normal.y).toBeCloseTo(0, 6);
    expect(normal.z).toBeCloseTo(-1, 6);

    expect(dragons.kind).toBe("instanced_glb");
    expect(dragons.hostPartId).toBe("roofFinials");
    expect(dragons.epistemicTier).toBe("ai_detail");
    expect(dragons.modelUrl).toBe("/models/thap-rua/heritage/roofDragon.glb");
    expect(dragons.preserveEmbeddedMaterials).toBe(true);
    expect(dragons.matrices()).toHaveLength(4);
    expect(detailSpecTextureUrls(spec!)).toHaveLength(3);
  });

  it("converts world placements into the Sculta frame by inverse Y rotation", () => {
    const local = worldToScultaPlacement(
      { position: [1, 2, 3], rotation: [0, Math.PI / 2, 0] },
      Math.PI,
    );
    expect(local.position.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([
      -1, 2, -3,
    ]);
    expect(local.rotation[1]).toBeCloseTo(-Math.PI / 2, 9);
  });
});

describe("Stage 6.5 detail manifests of all three monuments", () => {
  it("loads detail epistemic items with bilingual titles for Chùa Một Cột", () => {
    const items = detailEpistemicItems("chua-mot-cot");
    expect(items.map((item) => item.id)).toEqual([
      "pond-hoa-chanh-panels",
      "stair-cheek-reliefs",
      "hoanh-phi-lien-hoa-dai",
      "cau-doi-front-columns",
    ]);
    const pond = partEpistemicDetails("chua-mot-cot", "pond")[0];
    expect(pond?.titleVi).toContain("hoa chanh");
    expect(pond?.titleEn).toContain("hoa chanh");
    expect(detailItemTitle(pond!, "en")).toBe(pond?.titleEn);
    expect(detailItemTitle(pond!, "vi")).toBe(pond?.titleVi);
    const counts = epistemicTierCounts("chua-mot-cot");
    expect(counts.observed_geometry).toBe(2);
    expect(counts.architectural_inference).toBe(2);
    expect(counts.ai_detail).toBe(0);
  });

  it("loads Tháp Rùa detail items and keeps ai_detail off Hán-Nôm plaques", () => {
    const items = detailEpistemicItems("thap-rua");
    expect(items.map((item) => item.id)).toEqual([
      "quy-son-thap-plaque",
      "roof-finials-ceramic-dragons",
    ]);
    for (const item of items) {
      if (item.tier === "plaque_decal") {
        expect(item.epistemicProvenance?.tier).not.toBe("ai_detail");
      }
      expect(item.titleEn, item.id).toBeTruthy();
    }
    const counts = epistemicTierCounts("thap-rua");
    expect(counts.observed_geometry).toBe(0);
    expect(counts.architectural_inference).toBe(1);
    expect(counts.ai_detail).toBe(1);
  });
});
