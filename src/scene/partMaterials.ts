import * as THREE from "three";
import type { FinishMode, PartProvenance } from "@/lib/store";
import type { PartId } from "@/geometry/parts";
import type { EpistemicSourceTier } from "@/lib/monumentManifest";
import { woodenMaterialForPart } from "@/geometry/woodenMaterials";
import { heritageMaterialForMesh } from "@/geometry/heritageMaterials";

/**
 * Imperative material swaps for the scene parts.
 *
 * Every part group (merged-static meshes, InstancedMesh and noMerge meshes
 * alike) is recoloured by traversing it and swapping `mesh.material`:
 *
 *   - Provenance shading swaps in a cached matte material per tier and saves
 *     the original in `mesh.userData.__origMaterial`. Roof-tile `instanceColor`
 *     is whitened while active and restored afterwards.
 *   - Selection highlight layers a warm emissive clone on top of whichever
 *     base material is active, so it works in both shading modes and switching
 *     modes with a part selected never leaks a material.
 *   - The finish swap (wooden maquette ↔ PBR in `materials`/`heritage`) replaces the stored
 *     base material per mesh while keeping provenance shading and highlight
 *     layered on top of it.
 */

const ORIGINAL_KEY = "__origMaterial";
const HIGHLIGHT_KEY = "__highlighted";
const SHADING_KEY = "__shading";
const TIER_KEY = "__provenanceTier";
const ORIGINAL_INSTANCE_COLOR_KEY = "__origInstanceColor";

const HIGHLIGHT_COLOR = new THREE.Color("#B48A44");
const HIGHLIGHT_INTENSITY = 0.42;

/** Provenance tier matte palette from material-spec.json. */
export const PROVENANCE_COLORS: Record<PartProvenance, string> = {
  sourced: "#2E4A2B",
  partial: "#B48A44",
  estimated: "#A39C8F",
};

export const PROVENANCE_ROUGHNESS: Record<PartProvenance, number> = {
  sourced: 0.95,
  partial: 0.94,
  estimated: 0.96,
};

/**
 * 3-tier epistemic palette for Stage 6.5 details shown in provenance shading:
 * observed geometry is the sourced green, architectural inference the gold,
 * AI-synthesized detail a muted plum so it never reads as documented.
 */
export const EPISTEMIC_COLORS: Record<EpistemicSourceTier, string> = {
  observed_geometry: "#2E4A2B",
  architectural_inference: "#B48A44",
  ai_detail: "#8C4A5E",
};

export const EPISTEMIC_ROUGHNESS: Record<EpistemicSourceTier, number> = {
  observed_geometry: 0.95,
  architectural_inference: 0.94,
  ai_detail: 0.96,
};

const EPISTEMIC_TIER_KEY = "epistemicTier";

const highlightedCache = new Map<THREE.Material, THREE.Material>();
const provenanceCache = new Map<PartProvenance, THREE.MeshStandardMaterial>();
const epistemicCache = new Map<EpistemicSourceTier, THREE.MeshStandardMaterial>();

/**
 * Cached matte material for one epistemic tier (provenance shading of
 * Stage 6.5 details). Shared across the detail meshes of that tier.
 */
export function epistemicMaterial(tier: EpistemicSourceTier): THREE.MeshStandardMaterial {
  const cached = epistemicCache.get(tier);
  if (cached !== undefined) {
    return cached;
  }
  const material = new THREE.MeshStandardMaterial({
    name: `epistemic-${tier}`,
    color: new THREE.Color(EPISTEMIC_COLORS[tier]),
    roughness: EPISTEMIC_ROUGHNESS[tier],
    metalness: 0,
    normalScale: new THREE.Vector2(0, 0),
    aoMapIntensity: 0,
  });
  epistemicCache.set(tier, material);
  return material;
}

/**
 * Tag a mesh with its 3-tier epistemic source, overriding the part-level
 * provenance tier while provenance shading is active. Heritage sculpts use
 * this: they are Meshy AI-synthesized geometry (`ai_detail`), not the
 * observed CAD of the part they replace.
 */
export function markEpistemicTier(mesh: THREE.Mesh, tier: EpistemicSourceTier): void {
  mesh.userData[EPISTEMIC_TIER_KEY] = tier;
}

function epistemicTierFor(mesh: THREE.Mesh): EpistemicSourceTier | undefined {
  const value = mesh.userData[EPISTEMIC_TIER_KEY];
  return value === "observed_geometry" ||
    value === "architectural_inference" ||
    value === "ai_detail"
    ? value
    : undefined;
}

/** Provenance matte for a mesh: its epistemic tier when tagged, else the part tier. */
function meshProvenanceMaterial(
  mesh: THREE.Mesh,
  tier: PartProvenance,
): THREE.MeshStandardMaterial {
  const epistemic = epistemicTierFor(mesh);
  return epistemic !== undefined ? epistemicMaterial(epistemic) : provenanceMaterial(tier);
}

function provenanceMaterial(tier: PartProvenance): THREE.MeshStandardMaterial {
  const cached = provenanceCache.get(tier);
  if (cached !== undefined) {
    return cached;
  }
  const material = new THREE.MeshStandardMaterial({
    name: `provenance-${tier}`,
    color: new THREE.Color(PROVENANCE_COLORS[tier]),
    roughness: PROVENANCE_ROUGHNESS[tier],
    metalness: 0,
    normalScale: new THREE.Vector2(0, 0),
    aoMapIntensity: 0,
  });
  provenanceCache.set(tier, material);
  return material;
}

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
  // Material.clone() drops the per-instance shader hooks; carry the
  // heritage anti-tiling shader over to the highlight clone.
  if (Object.prototype.hasOwnProperty.call(original, "onBeforeCompile")) {
    clone.onBeforeCompile = original.onBeforeCompile;
  }
  if (Object.prototype.hasOwnProperty.call(original, "customProgramCacheKey")) {
    clone.customProgramCacheKey = original.customProgramCacheKey;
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

function baseMaterial(mesh: THREE.Mesh): THREE.Material {
  if (mesh.userData[SHADING_KEY] === "provenance") {
    const tier = mesh.userData[TIER_KEY] as PartProvenance | undefined;
    if (tier !== undefined) {
      return meshProvenanceMaterial(mesh, tier);
    }
  }
  const original = mesh.userData[ORIGINAL_KEY] as THREE.Material | undefined;
  return original ?? (mesh.material as THREE.Material);
}

/** Replace an InstancedMesh's per-tile colour buffer with white. */
function disableInstanceColor(mesh: THREE.Mesh): void {
  const instanced = mesh as THREE.InstancedMesh;
  if (!instanced.isInstancedMesh || instanced.instanceColor === null) {
    return;
  }
  if (mesh.userData[ORIGINAL_INSTANCE_COLOR_KEY] !== undefined) {
    return;
  }
  const original = instanced.instanceColor;
  const white = new THREE.InstancedBufferAttribute(
    new Float32Array(original.count * 3).fill(1),
    3,
  );
  white.needsUpdate = true;
  mesh.userData[ORIGINAL_INSTANCE_COLOR_KEY] = original;
  instanced.instanceColor = white;
}

/** Put back the saved per-tile colour buffer. */
function restoreInstanceColor(mesh: THREE.Mesh): void {
  const original = mesh.userData[ORIGINAL_INSTANCE_COLOR_KEY] as
    | THREE.InstancedBufferAttribute
    | undefined;
  if (original === undefined) {
    return;
  }
  const instanced = mesh as THREE.InstancedMesh;
  if (instanced.isInstancedMesh) {
    instanced.instanceColor = original;
  }
  delete mesh.userData[ORIGINAL_INSTANCE_COLOR_KEY];
}

/**
 * Switch a part group to the matte provenance material for `tier`. Every mesh
 * keeps its original material in `userData.__origMaterial`; instanced
 * `instanceColor` is whitened so roof tiles read as one flat tier colour.
 */
export function applyProvenance(
  group: THREE.Object3D,
  tier: PartProvenance,
): void {
  eachMesh(group, (mesh) => {
    if (mesh.userData[ORIGINAL_KEY] === undefined) {
      mesh.userData[ORIGINAL_KEY] = mesh.material;
    }
    mesh.userData[SHADING_KEY] = "provenance";
    mesh.userData[TIER_KEY] = tier;
    disableInstanceColor(mesh);
    const base = meshProvenanceMaterial(mesh, tier);
    const next =
      mesh.userData[HIGHLIGHT_KEY] === true ? highlightMaterial(base) : base;
    if (mesh.material !== next) {
      mesh.material = next;
    }
  });
}

/** Leave provenance mode: restore original materials and instance colours. */
export function clearProvenance(group: THREE.Object3D): void {
  eachMesh(group, (mesh) => {
    if (mesh.userData[SHADING_KEY] !== "provenance") {
      return;
    }
    delete mesh.userData[SHADING_KEY];
    delete mesh.userData[TIER_KEY];
    restoreInstanceColor(mesh);
    const original = mesh.userData[ORIGINAL_KEY] as THREE.Material | undefined;
    const base = original ?? (mesh.material as THREE.Material);
    const highlighted = mesh.userData[HIGHLIGHT_KEY] === true;
    mesh.material = highlighted ? highlightMaterial(base) : base;
    if (!highlighted) {
      delete mesh.userData[ORIGINAL_KEY];
    }
  });
}

/** Swap the selected part's meshes to their highlight materials. */
export function highlightPart(group: THREE.Object3D): void {
  eachMesh(group, (mesh) => {
    if (mesh.userData[ORIGINAL_KEY] === undefined) {
      mesh.userData[ORIGINAL_KEY] = mesh.material;
    }
    mesh.userData[HIGHLIGHT_KEY] = true;
    const next = highlightMaterial(baseMaterial(mesh));
    if (mesh.material !== next) {
      mesh.material = next;
    }
  });
}

/** Remove the selection highlight, keeping the active shading mode. */
export function restorePart(group: THREE.Object3D): void {
  eachMesh(group, (mesh) => {
    const original = mesh.userData[ORIGINAL_KEY] as THREE.Material | undefined;
    const highlighted = mesh.userData[HIGHLIGHT_KEY] === true;
    if (original === undefined && !highlighted) {
      return;
    }
    delete mesh.userData[HIGHLIGHT_KEY];
    if (mesh.userData[SHADING_KEY] === "provenance") {
      const tier = mesh.userData[TIER_KEY] as PartProvenance | undefined;
      if (tier !== undefined) {
        mesh.material = meshProvenanceMaterial(mesh, tier);
      }
      return;
    }
    if (original !== undefined) {
      mesh.material = original;
    }
    delete mesh.userData[ORIGINAL_KEY];
  });
}

/**
 * Swap every mesh of a part to the active finish: the raw-wood maquette
 * material (`wooden`) or the heritage PBR material for the mesh's semantic
 * slot (`materials` and `heritage`). Provenance shading and the selection highlight stay
 * layered on top of the new base material, so calling this with a part
 * selected or in provenance mode never leaks a material.
 */
export function applyFinish(
  group: THREE.Object3D,
  partId: PartId,
  finish: FinishMode,
  monumentId?: string,
): void {
  eachMesh(group, (mesh) => {
    const nextBase =
      finish === "wooden"
        ? woodenMaterialForPart(partId)
        : heritageMaterialForMesh(mesh, partId, monumentId);
    mesh.userData[ORIGINAL_KEY] = nextBase;
    if (mesh.userData[SHADING_KEY] === "provenance") {
      const tier = mesh.userData[TIER_KEY] as PartProvenance | undefined;
      if (tier !== undefined) {
        const base = meshProvenanceMaterial(mesh, tier);
        const next =
          mesh.userData[HIGHLIGHT_KEY] === true ? highlightMaterial(base) : base;
        if (mesh.material !== next) {
          mesh.material = next;
        }
      }
      return;
    }
    const next =
      mesh.userData[HIGHLIGHT_KEY] === true
        ? highlightMaterial(nextBase)
        : nextBase;
    if (mesh.material !== next) {
      mesh.material = next;
    }
  });
}

/** True when the mesh currently carries the highlight swap. */
export function isHighlighted(mesh: THREE.Mesh): boolean {
  return mesh.userData[HIGHLIGHT_KEY] === true;
}

/**
 * Dispose every cached highlight and provenance material. Call after a finish
 * change (or on unmount) so highlight clones of the previous finish's base
 * materials are released and the next highlight builds against the new base.
 */
export function disposePartMaterials(): void {
  for (const material of highlightedCache.values()) {
    material.dispose();
  }
  highlightedCache.clear();
  for (const material of provenanceCache.values()) {
    material.dispose();
  }
  provenanceCache.clear();
  for (const material of epistemicCache.values()) {
    material.dispose();
  }
  epistemicCache.clear();
}
