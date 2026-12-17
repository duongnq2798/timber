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
  useEffect,
  useMemo,
  useRef,
  type JSX,
  type RefObject,
} from "react";
import * as THREE from "three";
import type { Group } from "three";
import { derived } from "@/geometry/derived";
import { getBuilding } from "@/lib/data/load";
import { useTimber } from "@/lib/store";
import {
  ALTAR_BRONZE_COLOR,
  ALTAR_BRONZE_METALNESS,
  ALTAR_BRONZE_ROUGHNESS,
  ALTAR_WOOD_COLOR,
  ALTAR_WOOD_ROUGHNESS,
  LOTUS_CLUSTER_MODEL_URL,
  LOTUS_CLUSTERS,
  LOTUS_FLOAT_Y_M,
  LOTUS_GLAZE_COLOR,
  LOTUS_GLAZE_METALNESS,
  LOTUS_GLAZE_ROUGHNESS,
  heritageDecorRendered,
  lotusDecorVisible,
  shrineDecorVisible,
  shrineLayout,
} from "@/geometry/heritageDecor";

declare global {
  interface Window {
    /** True once the heritage decor subtree has mounted (GLBs resolved). */
    __timberDecorReady?: boolean;
  }
}

function DecorReady(): null {
  useEffect(() => {
    window.__timberDecorReady = true;
    return () => {
      window.__timberDecorReady = false;
    };
  }, []);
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

/**
 * Five asymmetric lotus clusters cloned from the normalized `lotusCluster`
 * sculpt, floating just above the pond waterline. The meshes carry no pointer
 * handlers, so clicks pass straight through to the pond, steps and pillar
 * behind them.
 */
function LotusClusters({
  groupRef,
}: {
  groupRef: RefObject<Group | null>;
}): JSX.Element {
  const gltf = useGLTF(LOTUS_CLUSTER_MODEL_URL);
  const waterY = derived(getBuilding()).waterY;
  const material = useMemo(() => lotusGlazeMaterial(), []);
  const scenes = useMemo(
    () =>
      LOTUS_CLUSTERS.map((spot) => {
        const cloned = gltf.scene.clone(true);
        cloned.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (!mesh.isMesh) {
            return;
          }
          mesh.material = material;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData.noMerge = true;
        });
        return { spot, scene: cloned };
      }),
    [gltf, material],
  );

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  return (
    <group ref={groupRef} name="heritage-lotus">
      {scenes.map(({ spot, scene }) => (
        <primitive
          key={`${spot.x},${spot.z}`}
          object={scene}
          position={[spot.x, waterY + LOTUS_FLOAT_Y_M, spot.z]}
          rotation={[0, THREE.MathUtils.degToRad(spot.rotationYDeg), 0]}
          scale={spot.scale}
        />
      ))}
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
          castShadow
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
          castShadow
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
  const gl = useThree((state) => state.gl);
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

  useEffect(() => {
    gl.shadowMap.needsUpdate = true;
  }, [gl, finish, shading]);

  if (!heritageDecorRendered(finish, shading)) {
    return null;
  }

  return (
    <group name="heritage-decor">
      <DecorReady />
      <LotusClusters groupRef={lotusRef} />
      <Shrine groupRef={shrineRef} />
    </group>
  );
}
