import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  DETAIL_LACQUER,
  KVC_DETAIL_SPEC,
  boardTierPlan,
  detailSceneOverlays,
  detailSpecTextureUrls,
  detailTextureUrl,
  getMonumentDetailSpec,
  groupEpistemicTier,
  hasMonumentDetailSpec,
  overlayPlacementMatrix,
  parseSceneOverlays,
  placementEpistemicTier,
  registerMonumentDetailSpec,
  sceneOverlayToGroup,
  type CoupletsAtlasGroup,
  type FramedPlaquesGroup,
  type InstancedGlbGroup,
  type PiercedFriezeGroup,
  type PlanarPanelsGroup,
  type ProceduralLanternGroup,
} from "@/geometry/detailOverlaySpecs";
import {
  CAU_DOI_ATLAS_ORDER,
  KVC_DETAIL_HOSTS,
  cauDoiPlacements,
  galleryFriezeMatrices,
  hoanhPhiPlacements,
  kvcDauDaoMatrices,
  pillarReliefMatrices,
} from "@/geometry/kvcDetails";
import { registerDetailManifest } from "@/lib/epistemicProvenance";

describe("Khuê Văn Các declarative detail spec", () => {
  it("is registered under khue-van-cac with all six overlay primitives", () => {
    expect(hasMonumentDetailSpec("khue-van-cac")).toBe(true);
    const spec = getMonumentDetailSpec("khue-van-cac");
    expect(spec).not.toBeNull();
    expect(spec?.groups.map((group) => group.kind)).toEqual([
      "planar_panels",
      "pierced_frieze",
      "framed_plaques",
      "couplets_atlas",
      "instanced_glb",
      "procedural_lantern",
    ]);
    expect(spec?.groups.map((group) => group.hostPartId)).toEqual([
      "pillars",
      "galleryFloor",
      "upperWalls",
      "upperWalls",
      "lowerRoof",
      "sunWindows",
    ]);
  });

  it("reuses the calibrated kvcDetails transforms exactly", () => {
    const [panels, frieze, plaques, couplets, glb, lantern] =
      KVC_DETAIL_SPEC.groups as [
        PlanarPanelsGroup,
        PiercedFriezeGroup,
        FramedPlaquesGroup,
        CoupletsAtlasGroup,
        InstancedGlbGroup,
        ProceduralLanternGroup,
      ];

    const relief = panels.matrices();
    const expectedRelief = pillarReliefMatrices();
    expect(relief).toHaveLength(16);
    relief.forEach((matrix, index) => {
      expect(matrix.equals(expectedRelief[index])).toBe(true);
    });

    const strips = frieze.matrices();
    const expectedStrips = galleryFriezeMatrices();
    expect(strips).toHaveLength(4);
    strips.forEach((matrix, index) => {
      expect(matrix.equals(expectedStrips[index])).toBe(true);
    });
    expect(frieze.strip.repeatU).toBe(3);

    const plaquePlacements = plaques.placements();
    expect(plaquePlacements).toHaveLength(hoanhPhiPlacements().length);
    plaquePlacements.forEach((placement, index) => {
      expect(placement.position).toEqual(hoanhPhiPlacements()[index].position);
      expect(placement.yaw).toBe(hoanhPhiPlacements()[index].yaw);
      expect(placement.tilt).toBe(hoanhPhiPlacements()[index].tilt);
      expect(placement.epistemicTier).toBeUndefined();
    });

    const coupletPlacements = couplets.placements();
    expect(coupletPlacements).toHaveLength(cauDoiPlacements().length);
    expect(couplets.atlasColumns).toBe(CAU_DOI_ATLAS_ORDER.length);
    for (const [index, placement] of coupletPlacements.entries()) {
      const source = cauDoiPlacements()[index];
      expect(placement.position).toEqual(source.position);
      expect(placement.yaw).toBe(source.yaw);
      expect(placement.atlasColumn).toBe(CAU_DOI_ATLAS_ORDER.indexOf(source.line));
    }

    const finials = glb.matrices();
    const expectedFinials = kvcDauDaoMatrices();
    expect(finials).toHaveLength(8);
    finials.forEach((matrix, index) => {
      expect(matrix.equals(expectedFinials[index])).toBe(true);
    });
    expect(glb.instanceHostPartIds).toHaveLength(8);

    expect(lantern.lantern.rodTopY()).toBeGreaterThan(lantern.lantern.centreY);
  });

  it("ties every KVC detail host to a real part id", () => {
    const hosts = new Set(Object.values(KVC_DETAIL_HOSTS));
    for (const group of KVC_DETAIL_SPEC.groups) {
      expect(hosts.has(group.hostPartId as (typeof KVC_DETAIL_HOSTS)[keyof typeof KVC_DETAIL_HOSTS])).toBe(
        true,
      );
    }
  });
});

describe("JSON sceneOverlays parsing", () => {
  it("normalises texture URLs to public paths", () => {
    expect(detailTextureUrl("public/textures/x/albedo.webp")).toBe(
      "/textures/x/albedo.webp",
    );
    expect(detailTextureUrl("/textures/x/normal.webp")).toBe(
      "/textures/x/normal.webp",
    );
    expect(detailTextureUrl("textures/x/orm.webp")).toBe(
      "/textures/x/orm.webp",
    );
  });

  it("builds a planar_panels group with scaled placement matrices", () => {
    const raw = {
      kind: "planar_panels",
      id: "pond-hoa-chanh-panels",
      hostPartId: "pond",
      epistemicTier: "ai_detail",
      textures: {
        albedo: "public/textures/heritage/chua-mot-cot/details/pond-albedo.webp",
        normal: "public/textures/heritage/chua-mot-cot/details/pond-normal.webp",
        orm: "public/textures/heritage/chua-mot-cot/details/pond-orm.webp",
      },
      normalScale: 1.4,
      roughness: 0.7,
      placements: [
        { position: [0.5, 0.2, -1], size: [0.8, 0.3, 0.02] },
        {
          position: [-0.5, 0.2, -1],
          rotation: [0, Math.PI, 0],
          size: [0.8, 0.3, 0.02],
        },
      ],
    };
    const group = sceneOverlayToGroup(
      raw as Parameters<typeof sceneOverlayToGroup>[0],
      0,
    );
    expect(group.kind).toBe("planar_panels");
    expect(group.id).toBe("pond-hoa-chanh-panels");
    expect(group.hostPartId).toBe("pond");
    if (group.kind !== "planar_panels") return;
    expect(group.textures.albedo).toBe(
      "/textures/heritage/chua-mot-cot/details/pond-albedo.webp",
    );
    expect(group.normalScale).toBe(1.4);
    expect(group.roughness).toBe(0.7);
    expect(group.plane).toEqual({ width: 1, height: 1 });

    const matrices = group.matrices();
    expect(matrices).toHaveLength(2);
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    matrices[0].decompose(position, quaternion, scale);
    expect(position.toArray()).toEqual([0.5, 0.2, -1]);
    expect(scale.toArray()).toEqual([0.8, 0.3, 1]);
    matrices[1].decompose(position, quaternion, scale);
    expect(position.toArray()).toEqual([-0.5, 0.2, -1]);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion);
    expect(normal.z).toBeCloseTo(-1, 9);
  });

  it("builds framed_plaques and couplets_atlas board placements from euler rotations", () => {
    const framed = sceneOverlayToGroup(
      {
        kind: "framed_plaques",
        hostPartId: "walls",
        epistemicTier: "observed_geometry",
        textures: { albedo: "/a.webp", normal: "/n.webp", orm: "/o.webp" },
        placements: [
          {
            position: [0, 4.2, 1.3],
            rotation: [0.12, 0, 0],
            size: [1.3, 0.4, 0.04],
          },
        ],
      },
      0,
    );
    expect(framed.kind).toBe("framed_plaques");
    expect(framed.id).toBe("framed_plaques-0");
    if (framed.kind !== "framed_plaques") return;
    expect(framed.board).toEqual({ width: 1.3, height: 0.4, depth: 0.04 });
    const [plaque] = framed.placements();
    expect(plaque.position).toEqual([0, 4.2, 1.3]);
    expect(plaque.yaw).toBe(0);
    expect(plaque.tilt).toBeCloseTo(0.12, 9);
    expect(placementEpistemicTier(framed, plaque)).toBe("observed_geometry");

    const couplets = sceneOverlayToGroup(
      {
        kind: "couplets_atlas",
        id: "cau-doi",
        hostPartId: "walls",
        textures: { albedo: "/ca.webp", normal: "/cn.webp", orm: "/co.webp" },
        placements: [
          { position: [1, 4.2, 1.3], rotation: [0, 0.4, 0], size: [0.24, 1.1, 0.02] },
          { position: [-1, 4.2, 1.3], rotation: [0, -0.4, 0], size: [0.24, 1.1, 0.02] },
        ],
      },
      3,
    );
    expect(couplets.kind).toBe("couplets_atlas");
    expect(couplets.id).toBe("cau-doi");
    if (couplets.kind !== "couplets_atlas") return;
    expect(couplets.atlasColumns).toBe(2);
    const placements = couplets.placements();
    expect(placements.map((p) => p.atlasColumn)).toEqual([0, 1]);
    expect(placements.map((p) => p.yaw)).toEqual([0.4, -0.4]);
    // No group tier means AI-synthesized detail.
    expect(placementEpistemicTier(couplets, placements[0])).toBe("ai_detail");
  });

  it("rejects malformed sceneOverlays", () => {
    expect(() =>
      parseSceneOverlays([{ kind: "planar_panels", hostPartId: "pond" }]),
    ).toThrow();
    expect(() =>
      parseSceneOverlays([
        {
          kind: "nope",
          hostPartId: "pond",
          textures: { albedo: "/a", normal: "/n", orm: "/o" },
          placements: [{ position: [0, 0, 0], size: [1, 1, 1] }],
        },
      ]),
    ).toThrow();
  });

  it("renders detail manifests' sceneOverlays automatically with no extra code", () => {
    registerDetailManifest("test-monument", {
      items: [],
      sceneOverlays: [
        {
          kind: "planar_panels",
          id: "arch-pilaster-reliefs",
          hostPartId: "tier1Arcade",
          epistemicTier: "ai_detail",
          textures: { albedo: "/a.webp", normal: "/n.webp", orm: "/o.webp" },
          placements: [{ position: [1, 2, 3], size: [0.4, 2, 0.02] }],
        },
      ],
    });
    expect(hasMonumentDetailSpec("test-monument")).toBe(true);
    const spec = getMonumentDetailSpec("test-monument");
    expect(spec?.monumentId).toBe("test-monument");
    expect(spec?.groups.map((group) => group.id)).toEqual([
      "arch-pilaster-reliefs",
    ]);
    expect(detailSceneOverlays("test-monument")).toHaveLength(1);
    expect(detailSpecTextureUrls(spec!)).toEqual(["/a.webp", "/n.webp", "/o.webp"]);
    expect(groupEpistemicTier(spec!.groups[0])).toBe("ai_detail");
  });

  it("merges a registered code spec with JSON sceneOverlays", () => {
    registerMonumentDetailSpec({
      monumentId: "merge-monument",
      groups: [
        {
          kind: "procedural_lantern",
          id: "lantern",
          hostPartId: "sunWindows",
          lantern: {
            centreY: 5,
            height: 0.4,
            radius: 0.14,
            sides: 6,
            capHeight: 0.06,
            rodTopY: () => 6,
          },
        },
      ],
    });
    registerDetailManifest("merge-monument", {
      items: [],
      sceneOverlays: [
        {
          kind: "framed_plaques",
          id: "quy-son-thap-plaque",
          hostPartId: "tier3Chamber",
          epistemicTier: "observed_geometry",
          textures: { albedo: "/q-a.webp", normal: "/q-n.webp", orm: "/q-o.webp" },
          placements: [
            { position: [0, 9, 1], rotation: [0.1, 0, 0], size: [0.9, 0.32, 0.03] },
          ],
        },
      ],
    });
    const spec = getMonumentDetailSpec("merge-monument");
    expect(spec?.groups.map((group) => group.id)).toEqual([
      "lantern",
      "quy-son-thap-plaque",
    ]);
    expect(spec?.groups[1]?.kind).toBe("framed_plaques");
    expect(detailSpecTextureUrls(spec!)).toEqual(["/q-a.webp", "/q-n.webp", "/q-o.webp"]);
  });
});

describe("provenance material resolution", () => {
  const couplets = KVC_DETAIL_SPEC.groups.find(
    (group): group is CoupletsAtlasGroup => group.kind === "couplets_atlas",
  )!;

  it("splits the KVC couplets into observed front and inferred side boards", () => {
    const placements = couplets.placements();
    const plan = boardTierPlan(couplets, placements);
    expect(plan.map((entry) => entry.tier)).toEqual([
      "observed_geometry",
      "architectural_inference",
    ]);
    expect(plan[0].placements).toHaveLength(4);
    expect(plan[1].placements).toHaveLength(4);
    expect(
      plan[0].placements.every(
        (placement) => placementEpistemicTier(couplets, placement) === "observed_geometry",
      ),
    ).toBe(true);
    // Every placement survives the split exactly once.
    expect(plan.flatMap((entry) => entry.placements)).toHaveLength(
      placements.length,
    );
  });

  it("resolves the KVC hoành phi to observed geometry and reliefs to AI detail", () => {
    const plaques = KVC_DETAIL_SPEC.groups.find(
      (group): group is FramedPlaquesGroup => group.kind === "framed_plaques",
    )!;
    const plan = boardTierPlan(plaques, plaques.placements());
    expect(plan.map((entry) => entry.tier)).toEqual(["observed_geometry"]);

    const reliefs = KVC_DETAIL_SPEC.groups.find(
      (group): group is PlanarPanelsGroup => group.kind === "planar_panels",
    )!;
    expect(groupEpistemicTier(reliefs)).toBe("ai_detail");
  });

  it("defaults placement tiers to the group tier, then to ai_detail", () => {
    const group = {
      kind: "framed_plaques" as const,
      id: "g",
      hostPartId: "walls",
      textures: { albedo: "/a", normal: "/n", orm: "/o" },
      board: { width: 1, height: 1, depth: 0.03 },
      placements: () => [],
    };
    expect(groupEpistemicTier(group)).toBe("ai_detail");
    expect(
      placementEpistemicTier(group, { position: [0, 0, 0], yaw: 0 }),
    ).toBe("ai_detail");
    expect(
      placementEpistemicTier(
        { ...group, epistemicTier: "architectural_inference" },
        { position: [0, 0, 0], yaw: 0 },
      ),
    ).toBe("architectural_inference");
    expect(
      placementEpistemicTier(
        { ...group, epistemicTier: "architectural_inference" },
        { position: [0, 0, 0], yaw: 0, epistemicTier: "observed_geometry" },
      ),
    ).toBe("observed_geometry");
  });

  it("keeps the lacquer backing shared with the KVC detail frame", () => {
    expect(DETAIL_LACQUER.color).toBe("#3E0F0D");
    expect(DETAIL_LACQUER.roughness).toBe(0.45);
  });

  it("places JSON overlay rotations through the shared matrix helper", () => {
    const matrix = overlayPlacementMatrix(
      { position: [1, 2, 3], rotation: [0, Math.PI / 2, 0], size: [1, 1, 1] },
      [2, 3, 1],
    );
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    matrix.decompose(position, quaternion, scale);
    expect(position.toArray()).toEqual([1, 2, 3]);
    expect(scale.toArray()).toEqual([2, 3, 1]);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(quaternion);
    expect(normal.x).toBeCloseTo(1, 9);
  });
});
