"use client";

import { useGLTF } from "@react-three/drei";
import { useMemo, type JSX } from "react";
import type * as THREE from "three";
import type { PartId } from "@/geometry/parts";
import {
  SCULTA_MODEL_BASE,
  SCULTA_MODEL_ROTATION_Y,
  SCULTA_PART_IDS,
  scultaModelUrl,
} from "@/geometry/scultaAssets";
import { woodenMaterialForPart } from "@/geometry/woodenMaterials";

export {
  SCULTA_MODEL_BASE,
  SCULTA_MODEL_ROTATION_Y,
  SCULTA_PART_IDS,
  scultaModelUrl,
};

/** Start fetching all thirteen GLBs in parallel before the scene mounts. */
export function preloadScultaParts(): void {
  for (const id of SCULTA_PART_IDS) {
    useGLTF.preload(scultaModelUrl(id));
  }
}

if (typeof window !== "undefined") {
  preloadScultaParts();
}

/**
 * One Sculta-built part: loads its GLB, clones the cached scene, records the
 * semantic material slot of every sub-mesh in userData, assigns the single
 * shared raw-wood material for its tone and turns on shadows. Every mesh keeps
 * exactly one THREE.Material so provenance shading and the selection highlight
 * can swap materials safely.
 */
export function ScultaPart({ id }: { id: PartId }): JSX.Element {
  const gltf = useGLTF(scultaModelUrl(id));
  const scene = useMemo(() => {
    const cloned = gltf.scene.clone(true);
    const material = woodenMaterialForPart(id);
    cloned.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) {
        return;
      }
      const source = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (source !== undefined && source.name.length > 0) {
        mesh.userData.semanticMaterial = source.name;
      }
      mesh.material = material;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });
    return cloned;
  }, [gltf, id]);

  return (
    <group name={`sculta-${id}`} rotation={[0, SCULTA_MODEL_ROTATION_Y, 0]}>
      <primitive object={scene} />
    </group>
  );
}
