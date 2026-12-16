import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  disposePartMaterials,
  highlightPart,
  isHighlighted,
  restorePart,
} from "@/scene/partMaterials";
import { mergeStaticSubtree } from "@/scene/mergeStatic";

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
