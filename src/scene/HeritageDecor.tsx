"use client";

/*
 * The decor groups' visibility is driven from the frame loop off the store's
 * build progress; the React Compiler's immutability rule does not model that
 * live three.js mutation, so it is disabled here.
 */
/* eslint-disable react-hooks/immutability */

import { useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type JSX,
  type RefObject,
} from "react";
import * as THREE from "three";
import type { Group } from "three";
import { derived } from "@/geometry/derived";
import { getBuilding } from "@/lib/data/load";
import { getMonumentManifest } from "@/lib/monumentManifest";
import { useTimber } from "@/lib/store";
import {
  mountDecorSubtree,
  resolveDecorSubtree,
  unmountDecorSubtree,
} from "./decorReady";
import {
  ALTAR_BRONZE_COLOR,
  ALTAR_BRONZE_METALNESS,
  ALTAR_BRONZE_ROUGHNESS,
  ALTAR_WOOD_COLOR,
  ALTAR_WOOD_ROUGHNESS,
  LOTUS_CLUSTER_MODEL_URL,
  LOTUS_CLUSTERS,
  LOTUS_GLAZE_COLOR,
  LOTUS_GLAZE_METALNESS,
  LOTUS_GLAZE_ROUGHNESS,
  heritageDecorRendered,
  lotusClusterMatrices,
  lotusDecorVisible,
  shrineDecorVisible,
  shrineLayout,
} from "@/geometry/heritageDecor";

/** Registers this decor root as mounted before its GLBs resolve. */
function DecorPending({ gateId }: { gateId: string }): null {
  useEffect(() => {
    mountDecorSubtree(gateId);
    return () => {
      unmountDecorSubtree(gateId);
    };
  }, [gateId]);
  return null;
}

/** Marks this decor root as resolved once its GLBs have loaded. */
function DecorReady({ gateId }: { gateId: string }): null {
  const gl = useThree((state) => state.gl);
  useEffect(() => {
    resolveDecorSubtree(gateId);
    gl.shadowMap.needsUpdate = true;
  }, [gl, gateId]);
  return null;
}

function lotusGlazeMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    name: "heritage-lotus-glaze",
    color: LOTUS_GLAZE_COLOR,
    roughness: LOTUS_GLAZE_ROUGHNESS,
    metalness: LOTUS_GLAZE_METALNESS,
  });
}

/** First mesh geometry of the sculpt with its node transform baked in. */
function firstMeshGeometry(scene: THREE.Object3D): THREE.BufferGeometry | null {
  scene.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  scene.traverse((object) => {
    if ((object as THREE.Mesh).isMesh) {
      meshes.push(object as THREE.Mesh);
    }
  });
  const mesh = meshes[0];
  if (mesh === undefined) {
    return null;
  }
  const geometry = mesh.geometry.clone();
  geometry.applyMatrix4(mesh.matrixWorld);
  return geometry;
}

/**
 * Five asymmetric lotus clusters drawn from the normalized `lotusCluster`
 * sculpt with a single instanced draw call, floating just above the pond
 * waterline. They stay out of the shadow pass because they sit on the water,
 * and carry no pointer handlers, so clicks pass straight through to the pond,
 * steps and pillar behind them.
 */
function LotusClusters({
  groupRef,
  monumentId,
}: {
  groupRef: RefObject<Group | null>;
  monumentId: string;
}): JSX.Element {
  const gltf = useGLTF(LOTUS_CLUSTER_MODEL_URL);
  const waterY = derived(getBuilding(monumentId)).waterY;
  const material = useMemo(() => lotusGlazeMaterial(), []);
  const geometry = useMemo(() => firstMeshGeometry(gltf.scene), [gltf]);
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (mesh === null) {
      return;
    }
    lotusClusterMatrices(waterY).forEach((matrix, index) => {
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }, [geometry, waterY]);

  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  return (
    <group ref={groupRef} name="heritage-lotus">
      {geometry === null ? null : (
        <instancedMesh
          ref={meshRef}
          args={[geometry, material, LOTUS_CLUSTERS.length]}
          castShadow={false}
          receiveShadow
          userData={{ noMerge: true }}
        />
      )}
    </group>
  );
}

/**
 * The minimalist altar inside Liên Hoa Đài: clean ironwood boxes for the
 * altar and aged-bronze burner and tablet, resting on the floor and set
 * slightly behind its centre. No pointer handlers, so the `walls`, `columns`
 * and `floorFrame` parts behind it stay selectable.
 */
function Shrine({
  groupRef,
}: {
  groupRef: RefObject<Group | null>;
}): JSX.Element {
  const layout = useMemo(() => shrineLayout(), []);
  const wood = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        name: "heritage-altar-wood",
        color: ALTAR_WOOD_COLOR,
        roughness: ALTAR_WOOD_ROUGHNESS,
        metalness: 0,
      }),
    [],
  );
  const bronze = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        name: "heritage-altar-bronze",
        color: ALTAR_BRONZE_COLOR,
        roughness: ALTAR_BRONZE_ROUGHNESS,
        metalness: ALTAR_BRONZE_METALNESS,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      wood.dispose();
      bronze.dispose();
    };
  }, [wood, bronze]);

  return (
    <group ref={groupRef} name="heritage-shrine">
      {layout.boxes.map((box, index) => (
        <mesh
          key={`box-${index}`}
          position={box.position}
          material={box.kind === "wood" ? wood : bronze}
          castShadow={false}
          receiveShadow
          userData={{ noMerge: true }}
        >
          <boxGeometry args={box.size} />
        </mesh>
      ))}
      {layout.cylinders.map((cylinder, index) => (
        <mesh
          key={`cylinder-${index}`}
          position={cylinder.position}
          material={bronze}
          castShadow={false}
          receiveShadow
          userData={{ noMerge: true }}
        >
          <cylinderGeometry
            args={[cylinder.radius, cylinder.radius, cylinder.height, 16]}
          />
        </mesh>
      ))}
    </group>
  );
}

/**
 * v2.1 heritage decor: only in the `Hoàn thiện` finish and never under
 * provenance shading. Inside the build assembly the lotus waits for the pond
 * part and the altar for the walls stage; the frame loop toggles visibility
 * off the store so the 20 Hz build progress never re-renders React.
 */
export function HeritageDecor(): JSX.Element | null {
  const finish = useTimber((state) => state.finish);
  const shading = useTimber((state) => state.shading);
  const monumentId = useTimber((state) => state.monumentId);
  const gl = useThree((state) => state.gl);

  useEffect(() => {
    gl.shadowMap.needsUpdate = true;
  }, [gl, finish, shading]);

  const decor = getMonumentManifest(monumentId).decor;
  if (!decor.enabled || decor.kind === "none") {
    return null;
  }
  if (!heritageDecorRendered(finish, shading)) {
    return null;
  }

  const gateId = "heritage-decor";
  return (
    <group name="heritage-decor">
      {/* Own boundary: the decor GLB never suspends the pagoda itself. */}
      <DecorPending gateId={gateId} />
      <Suspense fallback={null}>
        <HeritageDecorScene monumentId={monumentId} gateId={gateId} />
      </Suspense>
    </group>
  );
}

/** The lotus clusters and shrine altar, once their GLBs have loaded. */
function HeritageDecorScene({
  monumentId,
  gateId,
}: {
  monumentId: string;
  gateId: string;
}): JSX.Element {
  const lotusRef = useRef<Group>(null);
  const shrineRef = useRef<Group>(null);

  useFrame(() => {
    const { mode, buildProgress } = useTimber.getState();
    if (lotusRef.current !== null) {
      lotusRef.current.visible = lotusDecorVisible(mode, buildProgress);
    }
    if (shrineRef.current !== null) {
      shrineRef.current.visible = shrineDecorVisible(mode, buildProgress);
    }
  });

  return (
    <>
      <DecorReady gateId={gateId} />
      <LotusClusters groupRef={lotusRef} monumentId={monumentId} />
      <Shrine groupRef={shrineRef} />
    </>
  );
}
