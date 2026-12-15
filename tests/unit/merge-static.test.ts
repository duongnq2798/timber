import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { mergeStaticSubtree } from "@/scene/mergeStatic";

function buildPart(): {
  root: THREE.Group;
  materialA: THREE.MeshStandardMaterial;
  materialB: THREE.MeshStandardMaterial;
  instanced: THREE.InstancedMesh;
} {
  const root = new THREE.Group();
  const materialA = new THREE.MeshStandardMaterial({ color: "#ff0000" });
  const materialB = new THREE.MeshStandardMaterial({ color: "#00ff00" });

  for (let i = 0; i < 6; i += 1) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), materialA);
    mesh.position.set(i, i * 0.5, 0);
    mesh.castShadow = true;
    root.add(mesh);
  }
  for (let i = 0; i < 4; i += 1) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 2, 8), materialB);
    mesh.position.set(-i, 0, 1);
    root.add(mesh);
  }
  const instanced = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    materialA,
    3,
  );
  root.add(instanced);

  return { root, materialA, materialB, instanced };
}

describe("mergeStaticSubtree", () => {
  it("collapses each material's meshes into one merged mesh", () => {
    const { root } = buildPart();
    const stats = mergeStaticSubtree(root);
    expect(stats.meshesBefore).toBe(10);
    expect(stats.meshesAfter).toBe(2);

    const merged = root.children.filter(
      (child) =>
        (child as THREE.Mesh).isMesh &&
        !(child as THREE.InstancedMesh).isInstancedMesh &&
        child.visible,
    );
    expect(merged).toHaveLength(2);
    for (const mesh of merged) {
      expect(mesh.name).toBe("merged-static");
      expect((mesh as THREE.Mesh).geometry.getAttribute("position")).toBeDefined();
      expect((mesh as THREE.Mesh).geometry.getAttribute("normal")).toBeDefined();
      expect((mesh as THREE.Mesh).geometry.getAttribute("uv")).toBeDefined();
    }
  });

  it("hides the originals instead of removing them", () => {
    const { root } = buildPart();
    mergeStaticSubtree(root);
    const hidden = root.children.filter((child) => !child.visible);
    expect(hidden).toHaveLength(10);
  });

  it("leaves instanced meshes alone", () => {
    const { root, instanced } = buildPart();
    mergeStaticSubtree(root);
    expect(root.children).toContain(instanced);
    expect(instanced.visible).toBe(true);
  });

  it("bakes world transforms so the merged bounds match the originals", () => {
    const { root } = buildPart();
    const before = new THREE.Box3().setFromObject(root);
    mergeStaticSubtree(root);
    const after = new THREE.Box3().setFromObject(root);
    expect(after.min.x).toBeCloseTo(before.min.x, 5);
    expect(after.max.x).toBeCloseTo(before.max.x, 5);
    expect(after.max.y).toBeCloseTo(before.max.y, 5);
  });

  it("is a no-op when run twice", () => {
    const { root } = buildPart();
    mergeStaticSubtree(root);
    const stats = mergeStaticSubtree(root);
    expect(stats.meshesBefore).toBe(0);
    expect(stats.meshesAfter).toBe(0);
  });
});
