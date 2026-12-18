import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  EPISTEMIC_COLORS,
  PROVENANCE_COLORS,
  PROVENANCE_ROUGHNESS,
  applyProvenance,
  clearProvenance,
  disposePartMaterials,
  highlightPart,
  isHighlighted,
  markEpistemicTier,
  restorePart,
} from "@/scene/partMaterials";
import { mergeStaticSubtree } from "@/scene/mergeStatic";
import type { PartProvenance } from "@/lib/store";

function buildGroup(): {
  group: THREE.Group;
  standard: THREE.Mesh;
  noMerge: THREE.Mesh;
  instanced: THREE.InstancedMesh;
  original: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  const original = new THREE.MeshStandardMaterial({ color: "#5C3A26" });
  const standard = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), original);
  const noMerge = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), original);
  noMerge.userData.noMerge = true;
  const instanced = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    original,
    4,
  );
  group.add(standard, noMerge, instanced);
  return { group, standard, noMerge, instanced, original };
}

describe("partMaterials highlight", () => {
  it("swaps visible, noMerge and InstancedMesh materials to a cached highlight", () => {
    const { group, standard, noMerge, instanced, original } = buildGroup();
    highlightPart(group);

    for (const mesh of [standard, noMerge, instanced]) {
      expect(isHighlighted(mesh)).toBe(true);
      expect(mesh.userData.__origMaterial).toBe(original);
      expect(mesh.material).not.toBe(original);
      const material = mesh.material as THREE.MeshStandardMaterial;
      expect(material.emissive.getHexString()).toBe("b48a44");
      expect(material.emissiveIntensity).toBeGreaterThan(0);
    }
    // Same original material -> same cached highlight material.
    expect(standard.material).toBe(noMerge.material);
    expect(standard.material).toBe(instanced.material);
  });

  it("restores the original material and clears the userData slot", () => {
    const { group, standard, noMerge, instanced, original } = buildGroup();
    highlightPart(group);
    restorePart(group);

    for (const mesh of [standard, noMerge, instanced]) {
      expect(isHighlighted(mesh)).toBe(false);
      expect(mesh.material).toBe(original);
      expect(mesh.userData.__origMaterial).toBeUndefined();
    }
  });

  it("disposes cached highlight materials", () => {
    const { group, standard, original } = buildGroup();
    highlightPart(group);
    const clone = standard.material as THREE.MeshStandardMaterial;
    let disposed = 0;
    clone.addEventListener("dispose", () => {
      disposed += 1;
    });
    disposePartMaterials();
    expect(disposed).toBe(1);
    restorePart(group);
    expect(standard.material).toBe(original);
  });

  it("works on a merged-static subtree", () => {
    const group = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({ color: "#8E8A80" });
    for (let i = 0; i < 4; i += 1) {
      group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material));
    }
    mergeStaticSubtree(group);
    highlightPart(group);

    const merged = group.children.find(
      (child) => child.name === "merged-static",
    ) as THREE.Mesh;
    expect(merged).toBeDefined();
    expect(isHighlighted(merged)).toBe(true);
    expect(merged.material).not.toBe(material);

    restorePart(group);
    expect(isHighlighted(merged)).toBe(false);
    expect(merged.material).toBe(material);
  });
});

describe("partMaterials provenance", () => {
  const tiers: PartProvenance[] = ["sourced", "partial", "estimated"];

  it("swaps every mesh (merged-static, noMerge, InstancedMesh) to the cached matte tier", () => {
    const group = new THREE.Group();
    const original = new THREE.MeshStandardMaterial({ color: "#5C3A26" });
    for (let i = 0; i < 3; i += 1) {
      group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), original));
    }
    const noMerge = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), original);
    noMerge.userData.noMerge = true;
    const instanced = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      original,
      4,
    );
    group.add(noMerge, instanced);
    mergeStaticSubtree(group);

    for (const tier of tiers) {
      applyProvenance(group, tier);
      const meshes = group.children.filter(
        (child) => (child as THREE.Mesh).isMesh,
      ) as THREE.Mesh[];
      expect(meshes.length).toBeGreaterThanOrEqual(3);
      for (const mesh of meshes) {
        expect(mesh.userData.__origMaterial).toBe(original);
        const material = mesh.material as THREE.MeshStandardMaterial;
        expect(material.color.getHexString()).toBe(
          PROVENANCE_COLORS[tier].slice(1).toLowerCase(),
        );
        expect(material.roughness).toBe(PROVENANCE_ROUGHNESS[tier]);
        expect(material.metalness).toBe(0);
        expect(material.map).toBeNull();
        expect(material.normalMap).toBeNull();
        expect(material.roughnessMap).toBeNull();
        expect(isHighlighted(mesh)).toBe(false);
      }
      // Same tier -> same cached material instance.
      expect(meshes[0].material).toBe(meshes[1].material);
      clearProvenance(group);
      for (const mesh of meshes) {
        expect(mesh.material).toBe(original);
        expect(mesh.userData.__origMaterial).toBeUndefined();
      }
    }
  });

  it("whitens roof-tile instanceColor in provenance mode and restores it after", () => {
    const original = new THREE.MeshStandardMaterial({ color: "#9A6248" });
    const instanced = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      original,
      3,
    );
    const tints = [
      new THREE.Color(1.05, 0.95, 0.9),
      new THREE.Color(0.9, 0.92, 1.0),
      new THREE.Color(1.1, 1.02, 0.88),
    ];
    tints.forEach((color, index) => instanced.setColorAt(index, color));
    instanced.instanceColor!.needsUpdate = true;
    const originalBuffer = instanced.instanceColor;
    const group = new THREE.Group();
    group.add(instanced);

    applyProvenance(group, "partial");
    expect(instanced.instanceColor).not.toBe(originalBuffer);
    const white = instanced.instanceColor!;
    for (let i = 0; i < white.count * 3; i += 1) {
      expect(white.array[i]).toBe(1);
    }

    clearProvenance(group);
    expect(instanced.instanceColor).toBe(originalBuffer);
    const restored = new THREE.Color();
    instanced.getColorAt(1, restored);
    expect(restored.r).toBeCloseTo(tints[1].r, 5);
    expect(restored.g).toBeCloseTo(tints[1].g, 5);
    expect(restored.b).toBeCloseTo(tints[1].b, 5);
  });

  it("renders tagged heritage sculpt meshes in their epistemic ai_detail tier", () => {
    const group = new THREE.Group();
    const original = new THREE.MeshStandardMaterial({ color: "#D8D2C4" });
    const sculpt = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), original);
    sculpt.userData.noMerge = true;
    markEpistemicTier(sculpt, "ai_detail");
    const cad = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), original);
    group.add(sculpt, cad);

    applyProvenance(group, "estimated");
    const sculptMaterial = sculpt.material as THREE.MeshStandardMaterial;
    expect(sculptMaterial.color.getHexString()).toBe(
      EPISTEMIC_COLORS.ai_detail.slice(1).toLowerCase(),
    );
    expect(sculptMaterial.name).toBe("epistemic-ai_detail");
    // Untagged meshes keep the part-level provenance tier.
    expect((cad.material as THREE.MeshStandardMaterial).color.getHexString()).toBe(
      PROVENANCE_COLORS.estimated.slice(1).toLowerCase(),
    );

    // Highlight and restore keep the epistemic colour underneath.
    highlightPart(group);
    expect((sculpt.material as THREE.MeshStandardMaterial).color.getHexString()).toBe(
      EPISTEMIC_COLORS.ai_detail.slice(1).toLowerCase(),
    );
    restorePart(group);
    expect(sculpt.material).toBe(sculptMaterial);

    clearProvenance(group);
    expect(sculpt.material).toBe(original);
    expect(cad.material).toBe(original);
  });

  it("keeps the highlight working in provenance mode without leaking materials", () => {
    const { group, standard, original } = buildGroup();
    applyProvenance(group, "sourced");
    const provenance = standard.material as THREE.MeshStandardMaterial;
    expect(provenance.name).toBe("provenance-sourced");

    highlightPart(group);
    expect(isHighlighted(standard)).toBe(true);
    const highlightedProvenance = standard.material as THREE.MeshStandardMaterial;
    expect(highlightedProvenance).not.toBe(provenance);
    expect(highlightedProvenance.emissive.getHexString()).toBe("b48a44");
    expect(highlightedProvenance.color.getHexString()).toBe("2e4a2b");

    // Deselect while still in provenance: back to the flat tier material.
    restorePart(group);
    expect(isHighlighted(standard)).toBe(false);
    expect(standard.material).toBe(provenance);

    // Switch mode while selected: the highlight must layer on the original,
    // never on the provenance material.
    highlightPart(group);
    clearProvenance(group);
    expect(isHighlighted(standard)).toBe(true);
    expect((standard.material as THREE.MeshStandardMaterial).emissive.getHexString()).toBe(
      "b48a44",
    );
    expect((standard.material as THREE.MeshStandardMaterial).color.getHexString()).toBe(
      original.color.getHexString(),
    );

    // Selecting, then switching into provenance, highlights the tier colour.
    applyProvenance(group, "estimated");
    expect(isHighlighted(standard)).toBe(true);
    expect((standard.material as THREE.MeshStandardMaterial).color.getHexString()).toBe(
      "a39c8f",
    );
    restorePart(group);
    expect((standard.material as THREE.MeshStandardMaterial).name).toBe(
      "provenance-estimated",
    );
    clearProvenance(group);
    expect(standard.material).toBe(original);
    expect(standard.userData.__origMaterial).toBeUndefined();
  });
});
