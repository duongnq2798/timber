import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Bake a subtree's static meshes into one geometry per material.
 *
 * The part components build their forms from many small boxes, cylinders and
 * spheres (the pond alone is ~78 meshes). Rendering each one is a draw call on
 * every pass — shadow, reflection, environment — which is what pushes an
 * integrated GPU below 30 fps. This collapses them.
 *
 * The original meshes are hidden rather than removed so the React/R3F tree
 * stays intact (HMR and unmount keep working); a hidden mesh costs no draw
 * call. The merged meshes stay children of the same part group, so the group
 * is still clickable and still moves with the explode animation.
 *
 * Geometries are normalised to position/normal/uv before merging so mixed
 * primitive types combine without an attribute mismatch.
 */

const KEPT_ATTRIBUTES = new Set(["position", "normal", "uv"]);

function normalise(
  geometry: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
): THREE.BufferGeometry | null {
  if (geometry.getAttribute("position") === undefined) {
    return null;
  }

  const baked = geometry.index === null ? geometry.clone() : geometry.toNonIndexed();
  if (baked.getAttribute("normal") === undefined) {
    baked.computeVertexNormals();
  }
  if (baked.getAttribute("uv") === undefined) {
    const count = baked.getAttribute("position").count;
    baked.setAttribute(
      "uv",
      new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2),
    );
  }
  for (const name of Object.keys(baked.attributes)) {
    if (!KEPT_ATTRIBUTES.has(name)) {
      baked.deleteAttribute(name);
    }
  }
  baked.morphAttributes = {};
  baked.clearGroups();
  baked.applyMatrix4(matrix);
  return baked;
}

type Bucket = {
  material: THREE.Material;
  semanticMaterial: string;
  geometries: THREE.BufferGeometry[];
  castShadow: boolean;
  receiveShadow: boolean;
};

export type MergeStats = {
  meshesBefore: number;
  meshesAfter: number;
};

/**
 * Merge every visible, single-material mesh under `root` into one mesh per
 * (material, semantic material slot) pair. Instanced meshes and multi-material
 * meshes are left untouched. Each merged mesh carries its bucket's
 * `userData.semanticMaterial` so the heritage finish can swap materials per
 * slot without losing the boundary between e.g. `glazed_green` and
 * `pond_water` inside the pond part.
 */
export function mergeStaticSubtree(root: THREE.Object3D): MergeStats {
  root.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<string, Bucket>();
  const originals: THREE.Mesh[] = [];

  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (
      !mesh.isMesh ||
      object === root ||
      (object as THREE.InstancedMesh).isInstancedMesh ||
      Array.isArray(mesh.material) ||
      mesh.userData.__mergedStatic === true ||
      mesh.userData.noMerge === true ||
      !mesh.visible
    ) {
      return;
    }
    const material = mesh.material as THREE.Material;
    const matrix = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
    const geometry = normalise(mesh.geometry, matrix);
    if (geometry === null) {
      return;
    }

    const semanticMaterial =
      typeof mesh.userData.semanticMaterial === "string"
        ? mesh.userData.semanticMaterial
        : "";
    const key = `${material.uuid}|${semanticMaterial}`;
    let bucket = buckets.get(key);
    if (bucket === undefined) {
      bucket = {
        material,
        semanticMaterial,
        geometries: [],
        castShadow: false,
        receiveShadow: false,
      };
      buckets.set(key, bucket);
    }
    bucket.geometries.push(geometry);
    bucket.castShadow = bucket.castShadow || mesh.castShadow;
    bucket.receiveShadow = bucket.receiveShadow || mesh.receiveShadow;
    originals.push(mesh);
  });

  let meshesAfter = 0;
  buckets.forEach((bucket) => {
    const merged =
      bucket.geometries.length === 1
        ? bucket.geometries[0]
        : mergeGeometries(bucket.geometries, false);
    if (merged === null) {
      return;
    }
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, bucket.material);
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    mesh.name = "merged-static";
    mesh.userData.__mergedStatic = true;
    if (bucket.semanticMaterial !== "") {
      mesh.userData.semanticMaterial = bucket.semanticMaterial;
    }
    root.add(mesh);
    meshesAfter += 1;
  });

  for (const mesh of originals) {
    mesh.visible = false;
    mesh.userData.__mergedStatic = true;
  }

  return { meshesBefore: originals.length, meshesAfter };
}
