import * as THREE from "three";

/**
 * Part material swaps live here so V8c can extend the same module with
 * provenance shading on the same meshes (merged-static, InstancedMesh and
 * noMerge alike).
 *
 * The selected part is highlighted with a subtle warm emissive on a clone of
 * its original material. The original material is kept in
 * `mesh.userData.__origMaterial` and restored when the part is deselected.
 */

const ORIGINAL_KEY = "__origMaterial";
const HIGHLIGHT_COLOR = new THREE.Color("#B48A44");
const HIGHLIGHT_INTENSITY = 0.42;

const highlightedCache = new Map<THREE.Material, THREE.Material>();

function highlightMaterial(original: THREE.Material): THREE.Material {
  const cached = highlightedCache.get(original);
  if (cached !== undefined) {
    return cached;
  }
  const clone = original.clone() as THREE.Material & {
    emissive?: THREE.Color;
    emissiveIntensity?: number;
  };
  if (clone.emissive instanceof THREE.Color) {
    clone.emissive = HIGHLIGHT_COLOR.clone();
    clone.emissiveIntensity = HIGHLIGHT_INTENSITY;
  }
  clone.needsUpdate = true;
  highlightedCache.set(original, clone);
  return clone;
}

function eachMesh(
  group: THREE.Object3D,
  visit: (mesh: THREE.Mesh, material: THREE.Material) => void,
): void {
  group.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) {
      return;
    }
    visit(mesh, mesh.material as THREE.Material);
  });
}

/** Swap the selected part's meshes to their highlight materials. */
export function highlightPart(group: THREE.Object3D): void {
  eachMesh(group, (mesh) => {
    if (mesh.userData[ORIGINAL_KEY] === undefined) {
      mesh.userData[ORIGINAL_KEY] = mesh.material;
    }
    const original = mesh.userData[ORIGINAL_KEY] as THREE.Material;
    const next = highlightMaterial(original);
    if (mesh.material !== next) {
      mesh.material = next;
    }
  });
}

/** Restore every mesh under `group` to the material stored in userData. */
export function restorePart(group: THREE.Object3D): void {
  eachMesh(group, (mesh) => {
    const original = mesh.userData[ORIGINAL_KEY] as THREE.Material | undefined;
    if (original !== undefined) {
      mesh.material = original;
      delete mesh.userData[ORIGINAL_KEY];
    }
  });
}

/** True when the mesh currently carries the highlight swap. */
export function isHighlighted(mesh: THREE.Mesh): boolean {
  return mesh.userData[ORIGINAL_KEY] !== undefined;
}

/** Dispose every cached highlight clone; called when the scene unmounts. */
export function disposePartMaterials(): void {
  for (const material of highlightedCache.values()) {
    material.dispose();
  }
  highlightedCache.clear();
}
