import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import {
  HERITAGE_AO_INTENSITY,
  HERITAGE_MATERIAL_SPECS,
  HERITAGE_TEXTURE_DIR,
  LACQUER_RED_FALLBACK_COLOR,
  POND_WATER_ENV_INTENSITY,
  SEMANTIC_MATERIAL_IDS,
  disposeHeritageMaterials,
  getHeritageMaterials,
  heritageMaterial,
  heritageMaterialForMesh,
  heritageTextureDir,
  preloadHeritageMaterials,
  type SemanticMaterialId,
} from "@/geometry/heritageMaterials";
import { PARTS, type PartId } from "@/geometry/parts";
import {
  applyProvenance,
  applyFinish,
  clearProvenance,
  disposePartMaterials,
  highlightPart,
  isHighlighted,
  restorePart,
} from "@/scene/partMaterials";
import { mergeStaticSubtree } from "@/scene/mergeStatic";
import { disposeWoodMaterials, woodenMaterialForPart } from "@/geometry/woodenMaterials";

const PART_IDS = Object.keys(PARTS) as PartId[];
const loadedUrls: string[] = [];

beforeEach(() => {
  loadedUrls.length = 0;
  vi.spyOn(THREE.TextureLoader.prototype, "load").mockImplementation(
    (
      url: string,
      onLoad?: (data: THREE.Texture<HTMLImageElement>) => void,
    ) => {
      loadedUrls.push(String(url));
      const texture = new THREE.Texture<HTMLImageElement>();
      texture.name = String(url);
      onLoad?.(texture);
      return texture;
    },
  );
});

afterEach(() => {
  disposeHeritageMaterials();
  disposePartMaterials();
  disposeWoodMaterials();
  vi.restoreAllMocks();
});

describe("heritage materials", () => {
  it("exposes the eight semantic slots including lacquer_red", () => {
    expect([...SEMANTIC_MATERIAL_IDS]).toEqual([
      "lim_wood",
      "lime_plaster",
      "terracotta_tile",
      "limestone",
      "glazed_green",
      "brick_tread",
      "pond_water",
      "lacquer_red",
    ]);
    expect(HERITAGE_TEXTURE_DIR).toBe("/textures/heritage/chua-mot-cot");
    expect(HERITAGE_MATERIAL_SPECS.lacquer_red.tileSizeM).toBeGreaterThan(0);
    expect(LACQUER_RED_FALLBACK_COLOR).toBe("#7D261D");
  });

  it("reads each monument's maps from /textures/heritage/<monumentId>/", () => {
    expect(heritageTextureDir("chua-mot-cot")).toBe(
      "/textures/heritage/chua-mot-cot",
    );
    expect(heritageTextureDir("khue-van-cac")).toBe(
      "/textures/heritage/khue-van-cac",
    );
    const khue = getHeritageMaterials("khue-van-cac");
    expect(khue.lacquer_red.map?.name).toBe(
      "/textures/heritage/khue-van-cac/lacquer_red_albedo.webp",
    );
    expect(loadedUrls).toContain(
      "/textures/heritage/khue-van-cac/lacquer_red_orm.webp",
    );
  });

  it("caches one MeshStandardMaterial per slot backed by the three heritage maps", () => {
    for (const id of SEMANTIC_MATERIAL_IDS) {
      const material = heritageMaterial(id);
      expect(material).toBeInstanceOf(THREE.MeshStandardMaterial);
      expect(heritageMaterial(id)).toBe(material);
      expect(material.name).toBe(`heritage-${id}`);

      const spec = HERITAGE_MATERIAL_SPECS[id];
      const base = `${HERITAGE_TEXTURE_DIR}/${id}`;
      expect(material.map?.name).toBe(`${base}_albedo.webp`);
      expect(material.normalMap?.name).toBe(`${base}_normal.webp`);

      // ORM is one shared linear texture for AO, roughness and metalness.
      const orm = material.aoMap;
      expect(orm?.name).toBe(`${base}_orm.webp`);
      expect(material.roughnessMap).toBe(orm);
      expect(material.metalnessMap).toBe(orm);
      expect(orm?.colorSpace).toBe(THREE.NoColorSpace);
      expect(material.map?.colorSpace).toBe(THREE.SRGBColorSpace);
      expect(material.normalMap?.colorSpace).toBe(THREE.NoColorSpace);

      for (const texture of [material.map, material.normalMap, orm]) {
        expect(texture?.wrapS).toBe(THREE.RepeatWrapping);
        expect(texture?.wrapT).toBe(THREE.RepeatWrapping);
        expect(texture?.anisotropy).toBe(8);
        expect(texture?.channel).toBe(0);
        expect(texture?.repeat.x).toBe(spec.repeat[0]);
        expect(texture?.repeat.y).toBe(spec.repeat[1]);
      }

      expect(material.roughness).toBe(1);
      expect(material.metalness).toBe(0);
      expect(material.aoMapIntensity).toBe(HERITAGE_AO_INTENSITY);
      expect(material.aoMapIntensity).toBe(0.75);
      expect(material.normalScale.x).toBe(spec.normalScale);
      expect(material.normalScale.x).toBeGreaterThanOrEqual(0.35);
      expect(material.normalScale.x).toBeLessThanOrEqual(0.85);
      expect(spec.tileSizeM).toBeGreaterThan(0);
    }
    // 8 slots x 3 maps, every URL under the heritage directory.
    expect(loadedUrls).toHaveLength(24);
    for (const url of loadedUrls) {
      expect(url.startsWith(`${HERITAGE_TEXTURE_DIR}/`)).toBe(true);
    }
  });

  it("preloads the 24 heritage maps exactly once (idempotent)", () => {
    preloadHeritageMaterials();
    preloadHeritageMaterials();
    expect(loadedUrls).toHaveLength(24);
    for (const url of loadedUrls) {
      expect(url.startsWith(`${HERITAGE_TEXTURE_DIR}/`)).toBe(true);
    }
    // The preloaded textures are the exact instances the materials reuse.
    const material = heritageMaterial("limestone");
    expect(loadedUrls).toContain(material.map?.name);
  });

  it("falls back to the safe red lacquer colour when the albedo map is missing", () => {
    disposeHeritageMaterials();
    vi.spyOn(THREE.TextureLoader.prototype, "load").mockImplementation(
      (
        url: string,
        onLoad?: (data: THREE.Texture<HTMLImageElement>) => void,
        _progress?: (event: ProgressEvent<EventTarget>) => void,
        onError?: (err: unknown) => void,
      ) => {
        const texture = new THREE.Texture<HTMLImageElement>();
        texture.name = String(url);
        if (String(url).includes("lacquer_red_albedo")) {
          onError?.(new Error("missing"));
        } else {
          onLoad?.(texture);
        }
        return texture;
      },
    );
    const material = heritageMaterial("lacquer_red");
    expect(material.map).toBeNull();
    expect(material.color.getHexString()).toBe("7d261d");
  });

  it("keeps the flat base colour until each map finishes loading, then swaps it in", () => {
    disposeHeritageMaterials();
    const pending: Array<() => void> = [];
    vi.spyOn(THREE.TextureLoader.prototype, "load").mockImplementation(
      (
        url: string,
        onLoad?: (data: THREE.Texture<HTMLImageElement>) => void,
      ) => {
        loadedUrls.push(String(url));
        const texture = new THREE.Texture<HTMLImageElement>();
        texture.name = String(url);
        pending.push(() => onLoad?.(texture));
        return texture;
      },
    );

    const material = heritageMaterial("lime_plaster");
    // While the WebP maps are still downloading nothing black is shown.
    expect(material.map).toBeNull();
    expect(material.normalMap).toBeNull();
    expect(material.roughnessMap).toBeNull();
    expect(material.color.getHexString()).toBe("e8e2d5");

    for (const resolve of pending) {
      resolve();
    }
    expect(material.map?.name).toBe(
      `${HERITAGE_TEXTURE_DIR}/lime_plaster_albedo.webp`,
    );
    expect(material.normalMap?.name).toBe(
      `${HERITAGE_TEXTURE_DIR}/lime_plaster_normal.webp`,
    );
    expect(material.roughnessMap?.name).toBe(
      `${HERITAGE_TEXTURE_DIR}/lime_plaster_orm.webp`,
    );
    expect(material.color.getHexString()).toBe("ffffff");
  });

  it("gives pond water a softer reflection and low-roughness maps", () => {
    const water = heritageMaterial("pond_water");
    expect(water.envMapIntensity).toBe(POND_WATER_ENV_INTENSITY);
    expect(water.envMapIntensity).toBe(1.45);
    expect(heritageMaterial("lim_wood").envMapIntensity).toBe(1);
    // v2.1 pond polish: finer ripples and a brighter studio reflection.
    expect(HERITAGE_MATERIAL_SPECS.pond_water.repeat).toEqual([2, 2]);
    expect(HERITAGE_MATERIAL_SPECS.pond_water.normalScale).toBe(0.55);
    expect(water.normalScale.x).toBe(0.55);
  });

  it("patches the lime plaster and limestone shaders against obvious tiling", () => {
    for (const id of ["lime_plaster", "limestone"] as SemanticMaterialId[]) {
      const material = heritageMaterial(id);
      expect(Object.prototype.hasOwnProperty.call(material, "onBeforeCompile")).toBe(
        true,
      );
      expect(material.customProgramCacheKey()).toContain("heritage-anti-tiling");
      const shader = {
        vertexShader: [
          "#include <common>",
          "void main() {",
          "  #include <begin_vertex>",
          "}",
        ].join("\n"),
        fragmentShader: [
          "#include <common>",
          "void main() {",
          "  #include <color_fragment>",
          "  #include <roughnessmap_fragment>",
          "}",
        ].join("\n"),
        uniforms: {},
      } as unknown as Parameters<typeof material.onBeforeCompile>[0];
      material.onBeforeCompile(shader, null as never);
      expect(shader.vertexShader).toContain("vHeritageWorldPos");
      expect(shader.fragmentShader).toContain("heritageMacro");
      expect(shader.fragmentShader).toContain("diffuseColor.rgb *=");
      expect(shader.fragmentShader).toContain("roughnessFactor *=");
    }
    for (const id of [
      "lim_wood",
      "terracotta_tile",
      "glazed_green",
      "brick_tread",
      "pond_water",
    ] as SemanticMaterialId[]) {
      expect(
        Object.prototype.hasOwnProperty.call(heritageMaterial(id), "onBeforeCompile"),
      ).toBe(false);
    }
  });

  it("disposes materials and textures, then rebuilds fresh instances", () => {
    const material = heritageMaterial("limestone");
    const texture = material.map as THREE.Texture;
    let materialDisposed = 0;
    let textureDisposed = 0;
    material.addEventListener("dispose", () => {
      materialDisposed += 1;
    });
    texture.addEventListener("dispose", () => {
      textureDisposed += 1;
    });
    disposeHeritageMaterials();
    expect(materialDisposed).toBe(1);
    expect(textureDisposed).toBe(1);
    expect(heritageMaterial("limestone")).not.toBe(material);
  });
});

describe("heritageMaterialForMesh", () => {
  it("picks the material for the mesh's semantic slot", () => {
    for (const id of SEMANTIC_MATERIAL_IDS) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
      mesh.userData.semanticMaterial = id;
      expect(heritageMaterialForMesh(mesh, "roofTiles")).toBe(heritageMaterial(id));
    }
  });

  it("falls back to the part's default slot when the mesh has no valid slot", () => {
    for (const partId of PART_IDS) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
      const material = heritageMaterialForMesh(mesh, partId);
      expect(SEMANTIC_MATERIAL_IDS).toContain(material.name.replace("heritage-", ""));
      mesh.userData.semanticMaterial = "not_a_slot";
      expect(heritageMaterialForMesh(mesh, partId)).toBe(material);
    }
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    expect(heritageMaterialForMesh(mesh, "roofTiles")).toBe(
      heritageMaterial("terracotta_tile"),
    );
    expect(heritageMaterialForMesh(mesh, "pillar")).toBe(heritageMaterial("limestone"));
  });
});

describe("mergeStaticSubtree semantic buckets", () => {
  it("splits a multi-material part into one merged mesh per semantic slot", () => {
    const group = new THREE.Group();
    const wooden = new THREE.MeshStandardMaterial({ color: "#8A6A4A" });
    const slots = ["glazed_green", "lime_plaster", "pond_water", "glazed_green"];
    for (const slot of slots) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), wooden);
      mesh.userData.semanticMaterial = slot;
      group.add(mesh);
    }
    const stats = mergeStaticSubtree(group);
    expect(stats.meshesBefore).toBe(4);
    expect(stats.meshesAfter).toBe(3);

    const merged = group.children.filter(
      (child) => child.name === "merged-static",
    ) as THREE.Mesh[];
    expect(merged).toHaveLength(3);
    expect(merged.map((mesh) => mesh.userData.semanticMaterial).sort()).toEqual([
      "glazed_green",
      "lime_plaster",
      "pond_water",
    ]);
    for (const mesh of merged) {
      expect(mesh.material).toBe(wooden);
    }
  });

  it("keeps meshes without a semantic slot in their own material bucket", () => {
    const group = new THREE.Group();
    const material = new THREE.MeshStandardMaterial();
    for (let i = 0; i < 3; i += 1) {
      group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material));
    }
    const slotted = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    slotted.userData.semanticMaterial = "lim_wood";
    group.add(slotted);
    const stats = mergeStaticSubtree(group);
    expect(stats.meshesAfter).toBe(2);
    const merged = group.children.filter(
      (child) => child.name === "merged-static",
    ) as THREE.Mesh[];
    const plain = merged.find((mesh) => mesh.userData.semanticMaterial === undefined);
    const wood = merged.find((mesh) => mesh.userData.semanticMaterial === "lim_wood");
    expect(plain).toBeDefined();
    expect(wood).toBeDefined();
  });
});

function buildMergedPart(): { group: THREE.Group; meshes: THREE.Mesh[] } {
  const group = new THREE.Group();
  const base = new THREE.MeshStandardMaterial({ color: "#8A6A4A" });
  for (const slot of ["glazed_green", "lime_plaster", "pond_water"]) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), base);
    mesh.userData.semanticMaterial = slot;
    group.add(mesh);
  }
  mergeStaticSubtree(group);
  const meshes = group.children.filter(
    (child) => child.name === "merged-static",
  ) as THREE.Mesh[];
  return { group, meshes };
}

describe("applyFinish", () => {
  it("swaps a part between wooden and heritage per semantic slot", () => {
    const { group, meshes } = buildMergedPart();
    applyFinish(group, "pond", "wooden");
    for (const mesh of meshes) {
      expect(mesh.material).toBe(woodenMaterialForPart("pond"));
    }
    applyFinish(group, "pond", "heritage");
    for (const mesh of meshes) {
      expect(mesh.material).toBe(
        heritageMaterial(mesh.userData.semanticMaterial as SemanticMaterialId),
      );
    }
    applyFinish(group, "pond", "wooden");
    for (const mesh of meshes) {
      expect(mesh.material).toBe(woodenMaterialForPart("pond"));
    }
  });

  it("keeps the selection highlight correct while switching finish", () => {
    const { group, meshes } = buildMergedPart();
    applyFinish(group, "pond", "wooden");
    highlightPart(group);
    for (const mesh of meshes) {
      expect(isHighlighted(mesh)).toBe(true);
    }

    applyFinish(group, "pond", "heritage");
    for (const mesh of meshes) {
      expect(isHighlighted(mesh)).toBe(true);
      const material = mesh.material as THREE.MeshStandardMaterial;
      const expected = heritageMaterial(
        mesh.userData.semanticMaterial as SemanticMaterialId,
      );
      expect(material).not.toBe(expected);
      expect(material.emissive.getHexString()).toBe("b48a44");
      expect(material.map).toBe(expected.map);
    }

    restorePart(group);
    for (const mesh of meshes) {
      expect(isHighlighted(mesh)).toBe(false);
      expect(mesh.material).toBe(
        heritageMaterial(mesh.userData.semanticMaterial as SemanticMaterialId),
      );
      expect(mesh.userData.__origMaterial).toBeUndefined();
    }
  });

  it("keeps provenance shading on top of the new finish and restores it after", () => {
    const { group, meshes } = buildMergedPart();
    applyFinish(group, "pond", "wooden");
    applyProvenance(group, "partial");
    for (const mesh of meshes) {
      expect((mesh.material as THREE.MeshStandardMaterial).name).toBe(
        "provenance-partial",
      );
    }

    applyFinish(group, "pond", "heritage");
    for (const mesh of meshes) {
      expect((mesh.material as THREE.MeshStandardMaterial).name).toBe(
        "provenance-partial",
      );
    }

    highlightPart(group);
    for (const mesh of meshes) {
      expect(isHighlighted(mesh)).toBe(true);
      expect((mesh.material as THREE.MeshStandardMaterial).emissive.getHexString()).toBe(
        "b48a44",
      );
    }

    clearProvenance(group);
    for (const mesh of meshes) {
      expect(isHighlighted(mesh)).toBe(true);
      const material = mesh.material as THREE.MeshStandardMaterial;
      const expected = heritageMaterial(
        mesh.userData.semanticMaterial as SemanticMaterialId,
      );
      expect(material.map).toBe(expected.map);
      expect(material.emissive.getHexString()).toBe("b48a44");
    }

    restorePart(group);
    for (const mesh of meshes) {
      expect(mesh.material).toBe(
        heritageMaterial(mesh.userData.semanticMaterial as SemanticMaterialId),
      );
      expect(mesh.userData.__origMaterial).toBeUndefined();
    }
  });

  it("carries the anti-tiling shader onto highlight clones", () => {
    const { group, meshes } = buildMergedPart();
    applyFinish(group, "pond", "heritage");
    const limestone = meshes.find(
      (mesh) => mesh.userData.semanticMaterial === "lime_plaster",
    ) as THREE.Mesh;
    const base = limestone.material as THREE.MeshStandardMaterial;
    highlightPart(group);
    const clone = limestone.material as THREE.MeshStandardMaterial;
    expect(clone).not.toBe(base);
    expect(clone.onBeforeCompile).toBe(base.onBeforeCompile);
    expect(clone.customProgramCacheKey).toBe(base.customProgramCacheKey);
  });
});
