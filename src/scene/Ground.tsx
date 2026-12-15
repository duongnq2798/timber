"use client";

import type {} from "@react-three/fiber";
import { useMemo, type JSX } from "react";
import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import { SCENE } from "@/lib/theme";
import { lawnCover } from "@/geometry/textures";

/** Fixed seed so the committed lawn looks the same on every load. */
export const GROUND_SEED = 20261215;

/** Half-extent of the ground plane; far beyond the fog so no edge is ever seen. */
const GROUND_HALF = 200;
/** How often the lawn texture tiles across the plane (10 m per tile). */
const LAWN_REPEAT = (GROUND_HALF * 2) / 10;

/** Width of the red-earth path and of its darker packed edge. */
export const PATH_WIDTH = 2.6;
export const PATH_EDGE_WIDTH = 0.16;
/** The path runs from the foot of the stair out to the far edge of the view. */
const PATH_END_Z = -72;

/**
 * The ground: a warm yellow-green lawn that runs unbroken to the horizon and
 * dissolves into the warm haze, plus the red-earth path that leads from the
 * bottom of the stair outward toward the viewer — the signature of the Đồng
 * lúa photograph. A plain plane under the pond replaces the old ring, whose
 * inner hole left a white disc showing through the pond corners.
 */
export function Ground(): JSX.Element {
  const building = getBuilding();
  const pondHalf = p(building, "pond.side") / 2;

  const lawn = useMemo(() => {
    const texture = lawnCover(GROUND_SEED);
    texture.repeat.set(LAWN_REPEAT, LAWN_REPEAT);
    return new THREE.MeshStandardMaterial({
      color: "#FFFFFF",
      map: texture,
      roughness: 1,
      metalness: 0,
    });
  }, []);

  const pathMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: SCENE.pathEarth,
        roughness: 0.95,
        metalness: 0,
      }),
    [],
  );
  const pathEdgeMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: SCENE.pathEdge,
        roughness: 0.95,
        metalness: 0,
      }),
    [],
  );

  const pathStartZ = -pondHalf - 0.1;
  const pathLength = pathStartZ - PATH_END_Z;
  const pathCenterZ = (pathStartZ + PATH_END_Z) / 2;
  const edgeOffset = PATH_WIDTH / 2 - PATH_EDGE_WIDTH / 2;

  return (
    <group name="ground">
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.02, 0]}
        material={lawn}
        receiveShadow
      >
        <planeGeometry args={[GROUND_HALF * 2, GROUND_HALF * 2]} />
      </mesh>

      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.005, pathCenterZ]}
        material={pathMaterial}
        receiveShadow
      >
        <planeGeometry args={[PATH_WIDTH, pathLength]} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[side * edgeOffset, -0.004, pathCenterZ]}
          material={pathEdgeMaterial}
          receiveShadow
        >
          <planeGeometry args={[PATH_EDGE_WIDTH, pathLength]} />
        </mesh>
      ))}
    </group>
  );
}
