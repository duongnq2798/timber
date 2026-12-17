"use client";

import { useGLTF } from "@react-three/drei";
import { useMemo, type JSX } from "react";
import type * as THREE from "three";
import type { PartId } from "@/geometry/parts";
import {
  HERITAGE_SCULPT_PART_IDS,
  SCULTA_MODEL_BASE,
  SCULTA_MODEL_ROTATION_Y,
  SCULTA_PART_IDS,
  heritageModelUrl,
  scultaModelUrl,
} from "@/geometry/scultaAssets";
import { heritageMaterialForMesh } from "@/geometry/heritageMaterials";
import { LOTUS_CLUSTER_MODEL_URL } from "@/geometry/heritageDecor";
import { woodenMaterialForPart } from "@/geometry/woodenMaterials";
import { useTimber } from "@/lib/store";

export {
  SCULTA_MODEL_BASE,
  SCULTA_MODEL_ROTATION_Y,
  SCULTA_PART_IDS,
  scultaModelUrl,
};

function preloadHeritagePartSculpts(): void {
  for (const id of HERITAGE_SCULPT_PART_IDS) {
    const url = heritageModelUrl(id);
    if (url !== null) {
      useGLTF.preload(url);
    }
  }
}

/** Start fetching all thirteen CAD GLBs and the two heritage sculpts. */
export function preloadScultaParts(): void {
  for (const id of SCULTA_PART_IDS) {
    useGLTF.preload(scultaModelUrl(id));
  }
  preloadHeritagePartSculpts();
}

/**
 * Background preload of every heritage GLB — the two sculpted parts plus the
 * v2.1 lotus cluster — run from the idle callback after the scene is ready so
 * the `Mộc bản` <-> `Hoàn thiện` swap never stalls a frame.
 */
export function preloadHeritageSculpts(): void {
  preloadHeritagePartSculpts();
  useGLTF.preload(LOTUS_CLUSTER_MODEL_URL);
}

if (typeof window !== "undefined") {
  preloadScultaParts();
}

function sourceMaterialName(mesh: THREE.Mesh): string | null {
  const source = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  return source !== undefined && source.name.length > 0 ? source.name : null;
}

/** The Sculta CAD GLB in raw wood, shared by every part. */
function ScultaCadMesh({ id }: { id: PartId }): JSX.Element {
  const gltf = useGLTF(scultaModelUrl(id));
  const scene = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    const material = woodenMaterialForPart(id);
    const sculpt = heritageModelUrl(id) !== null;
    cloned.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) {
        return;
      }
      const name = sourceMaterialName(mesh);
      if (name !== null) {
        mesh.userData.semanticMaterial = name;
      }
      mesh.material = material;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Keep the sculpt meshes out of the one-time static merge: the merge
      // hides its originals, which would leave a baked CAD copy visible after
      // the subtree swaps to the heritage sculpt.
      if (sculpt) {
        mesh.userData.noMerge = true;
      }
    });
    return cloned;
  }, [gltf, id]);

  return <primitive object={scene} />;
}

/**
 * The Meshy heritage sculpt for `ridgeOrnament` or `dauDao`: the cached GLB
 * is cloned, every mesh gets the shared heritage lime-plaster material and
 * keeps its UVs, and none of the meshes joins the static merge.
 */
function HeritageSculptMesh({
  id,
  url,
}: {
  id: PartId;
  url: string;
}): JSX.Element {
  const gltf = useGLTF(url);
  const scene = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    cloned.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) {
        return;
      }
      mesh.userData.semanticMaterial = sourceMaterialName(mesh) ?? "lime_plaster";
      mesh.material = heritageMaterialForMesh(mesh, id);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.noMerge = true;
    });
    return cloned;
  }, [gltf, id]);

  return <primitive object={scene} />;
}

/**
 * One Sculta-built part: loads its GLB, clones the cached scene, records the
 * semantic material slot of every sub-mesh in userData, assigns the single
 * shared raw-wood material for its tone and turns on shadows. Every mesh keeps
 * exactly one THREE.Material so provenance shading and the selection highlight
 * can swap materials safely.
 *
 * In the heritage finish the two sculpted parts (`ridgeOrnament` and `dauDao`)
 * swap to their heritage GLB; the other eleven parts and the wooden finish
 * stay on the Sculta CAD geometry. Each branch is its own component so its
 * useGLTF hook list stays stable and the inactive branch unmounts cleanly
 * without disposing the shared cached geometries.
 */
export function ScultaPart({ id }: { id: PartId }): JSX.Element {
  const finish = useTimber((state) => state.finish);
  const heritageUrl = heritageModelUrl(id);
  const useHeritage = finish === "heritage" && heritageUrl !== null;

  return (
    <group name={`sculta-${id}`} rotation={[0, SCULTA_MODEL_ROTATION_Y, 0]}>
      {useHeritage ? (
        <HeritageSculptMesh id={id} url={heritageUrl} />
      ) : (
        <ScultaCadMesh id={id} />
      )}
    </group>
  );
}
