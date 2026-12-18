"use client";

/*
 * The frozen shadow map is a live three.js object handed to the render loop;
 * flipping `needsUpdate` imperatively is the intended API. The React
 * Compiler's immutability rule does not model that, so it is disabled here.
 */
/* eslint-disable react-hooks/immutability */

import { useGLTF } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useMemo, type JSX } from "react";
import type * as THREE from "three";
import type { PartId } from "@/geometry/parts";
import {
  SCULTA_MODEL_BASE,
  SCULTA_MODEL_ROTATION_Y,
  SCULTA_PART_IDS,
  heritageModelUrl,
  scultaModelRotationY,
  scultaModelUrl,
  scultaPartIds,
} from "@/geometry/scultaAssets";
import { heritageMaterialForMesh } from "@/geometry/heritageMaterials";
import { woodenMaterialForPart } from "@/geometry/woodenMaterials";
import { ACTIVE_MONUMENT } from "@/lib/monument";
import { useTimber } from "@/lib/store";

export {
  SCULTA_MODEL_BASE,
  SCULTA_MODEL_ROTATION_Y,
  SCULTA_PART_IDS,
  scultaModelUrl,
};

/**
 * Start fetching a monument's CAD GLBs. Heritage sculpts and maps load lazily
 * when the viewer switches to `Hoàn thiện`, keeping the first `Mộc bản` paint
 * free of background decode stalls.
 */
export function preloadScultaParts(
  monumentId: string = ACTIVE_MONUMENT.id,
): void {
  const partIds =
    monumentId === ACTIVE_MONUMENT.id ? SCULTA_PART_IDS : scultaPartIds(monumentId);
  for (const id of partIds) {
    useGLTF.preload(scultaModelUrl(id, monumentId));
  }
}

if (typeof window !== "undefined") {
  preloadScultaParts();
}

function sourceMaterialName(mesh: THREE.Mesh): string | null {
  const source = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  return source !== undefined && source.name.length > 0 ? source.name : null;
}

/**
 * The shadow map is frozen (`autoUpdate = false`); re-bake it whenever a
 * part's GLB mesh mounts or swaps, including a heritage sculpt that resolves
 * in a later commit than the finish toggle.
 */
function useRefreshShadows(scene: THREE.Object3D): void {
  const gl = useThree((state) => state.gl);
  useLayoutEffect(() => {
    gl.shadowMap.needsUpdate = true;
  }, [gl, scene]);
}

/** The Sculta CAD GLB in raw wood, shared by every part. */
function ScultaCadMesh({
  id,
  monumentId,
}: {
  id: PartId;
  monumentId: string;
}): JSX.Element {
  const gltf = useGLTF(scultaModelUrl(id, monumentId));
  const scene = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    const material = woodenMaterialForPart(id);
    const sculpt = heritageModelUrl(id, monumentId) !== null;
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
  }, [gltf, id, monumentId]);

  useRefreshShadows(scene);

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
  monumentId,
}: {
  id: PartId;
  url: string;
  monumentId: string;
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
      mesh.material = heritageMaterialForMesh(mesh, id, monumentId);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.noMerge = true;
    });
    return cloned;
  }, [gltf, id, monumentId]);

  useRefreshShadows(scene);

  return <primitive object={scene} />;
}

/**
 * One Sculta-built part: loads its GLB, clones the cached scene, records the
 * semantic material slot of every sub-mesh in userData, assigns the single
 * shared raw-wood material for its tone and turns on shadows. Every mesh keeps
 * exactly one THREE.Material so provenance shading and the selection highlight
 * can swap materials safely.
 *
 * In the heritage finish the monument's sculpted parts swap to their heritage
 * GLB; the rest, the wooden finish and the materials finish (CAD under the
 * Stage 5 PBR set) stay on the Sculta CAD geometry. Each
 * branch is its own component so its useGLTF hook list stays stable and the
 * inactive branch unmounts cleanly without disposing the shared cached
 * geometries.
 */
export function ScultaPart({ id }: { id: PartId }): JSX.Element {
  const finish = useTimber((state) => state.finish);
  const monumentId = useTimber((state) => state.monumentId);
  const heritageUrl = heritageModelUrl(id, monumentId);
  const useHeritage = finish === "heritage" && heritageUrl !== null;

  return (
    <group
      name={`sculta-${id}`}
      rotation={[0, scultaModelRotationY(monumentId), 0]}
    >
      {useHeritage ? (
        <HeritageSculptMesh id={id} url={heritageUrl} monumentId={monumentId} />
      ) : (
        <ScultaCadMesh id={id} monumentId={monumentId} />
      )}
    </group>
  );
}
