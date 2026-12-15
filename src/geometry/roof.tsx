"use client";

import type {} from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { getBuilding } from "@/lib/data/load";
import { material } from "./materials";
import { eaveLift, roofSpec, type RoofSpec } from "./roofCurve";

const SEGMENTS_ALONG = 24;
const SEGMENTS_SLOPE = 6;
const TILE_ROWS_PER_FACE = 15;
const TILE_RADIUS = 0.07;

type RoofFace = {
  /** Eave edge, u = -1 end. */
  eaveStart: THREE.Vector3;
  /** Eave edge, u = +1 end. */
  eaveEnd: THREE.Vector3;
  /** Ridge edge, u = -1 end (collapses to a point on the side faces). */
  ridgeStart: THREE.Vector3;
  /** Ridge edge, u = +1 end. */
  ridgeEnd: THREE.Vector3;
};

/** The four hip faces, wound so their vertex normals point outwards. */
function roofFaces(spec: RoofSpec): RoofFace[] {
  const { eaveY, eaveHalf: h, ridgeY, ridgeHalf: r } = spec;
  return [
    // front (+z)
    {
      eaveStart: new THREE.Vector3(-h, eaveY, h),
      eaveEnd: new THREE.Vector3(h, eaveY, h),
      ridgeStart: new THREE.Vector3(-r, ridgeY, 0),
      ridgeEnd: new THREE.Vector3(r, ridgeY, 0),
    },
    // back (-z)
    {
      eaveStart: new THREE.Vector3(h, eaveY, -h),
      eaveEnd: new THREE.Vector3(-h, eaveY, -h),
      ridgeStart: new THREE.Vector3(r, ridgeY, 0),
      ridgeEnd: new THREE.Vector3(-r, ridgeY, 0),
    },
    // right (+x)
    {
      eaveStart: new THREE.Vector3(h, eaveY, h),
      eaveEnd: new THREE.Vector3(h, eaveY, -h),
      ridgeStart: new THREE.Vector3(r, ridgeY, 0),
      ridgeEnd: new THREE.Vector3(r, ridgeY, 0),
    },
    // left (-x)
    {
      eaveStart: new THREE.Vector3(-h, eaveY, -h),
      eaveEnd: new THREE.Vector3(-h, eaveY, h),
      ridgeStart: new THREE.Vector3(-r, ridgeY, 0),
      ridgeEnd: new THREE.Vector3(-r, ridgeY, 0),
    },
  ];
}

function pointOnFace(
  face: RoofFace,
  s: number,
  t: number,
  cornerLift: number,
): THREE.Vector3 {
  const u = -1 + 2 * s;
  const eave = face.eaveStart.clone().lerp(face.eaveEnd, s);
  eave.y += eaveLift(u, cornerLift);
  const ridge = face.ridgeStart.clone().lerp(face.ridgeEnd, s);
  return eave.lerp(ridge, t);
}

/**
 * A single closed surface for the four hip faces. The eave edges follow
 * `eaveLift`; each face then rises in a straight slope to the short ridge.
 */
function buildRoofSurface(spec: RoofSpec, yOffset: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const stride = SEGMENTS_SLOPE + 1;

  for (const face of roofFaces(spec)) {
    const base = positions.length / 3;
    for (let i = 0; i <= SEGMENTS_ALONG; i += 1) {
      for (let j = 0; j <= SEGMENTS_SLOPE; j += 1) {
        const point = pointOnFace(
          face,
          i / SEGMENTS_ALONG,
          j / SEGMENTS_SLOPE,
          spec.cornerLift,
        );
        positions.push(point.x, point.y + yOffset, point.z);
      }
    }
    for (let i = 0; i < SEGMENTS_ALONG; i += 1) {
      for (let j = 0; j < SEGMENTS_SLOPE; j += 1) {
        const a = base + i * stride + j;
        const b = base + (i + 1) * stride + j;
        const c = base + (i + 1) * stride + (j + 1);
        const d = base + i * stride + (j + 1);
        indices.push(a, b, c, a, c, d);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Ridged rows of terracotta tiles laid down each roof face. */
function buildTileRows(spec: RoofSpec): THREE.InstancedMesh {
  const geometry = new THREE.CylinderGeometry(
    TILE_RADIUS,
    TILE_RADIUS,
    1,
    8,
    1,
    false,
    0,
    Math.PI,
  );
  const count = roofFaces(spec).length * TILE_ROWS_PER_FACE;
  const mesh = new THREE.InstancedMesh(geometry, material("terracotta"), count);

  const matrix = new THREE.Matrix4();
  const basis = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  let index = 0;

  for (const face of roofFaces(spec)) {
    const eaveDir = face.eaveEnd.clone().sub(face.eaveStart).normalize();
    for (let k = 0; k < TILE_ROWS_PER_FACE; k += 1) {
      const s = (k + 0.5) / TILE_ROWS_PER_FACE;
      const eave = pointOnFace(face, s, 0, spec.cornerLift);
      const ridge = pointOnFace(face, s, 1, spec.cornerLift);
      const slope = ridge.clone().sub(eave);
      const length = slope.length();
      const slopeDir = slope.clone().normalize();
      // The half-cylinder bulges toward its local +x, so aim that outwards.
      const outward = new THREE.Vector3()
        .crossVectors(eaveDir, slopeDir)
        .normalize();
      const tangent = new THREE.Vector3()
        .crossVectors(outward, slopeDir)
        .normalize();
      basis.makeBasis(outward, slopeDir, tangent);
      quaternion.setFromRotationMatrix(basis);

      const position = eave.clone().add(ridge).multiplyScalar(0.5);
      position.addScaledVector(outward, TILE_RADIUS * 0.55);
      scale.set(1, length, 1);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(index, matrix);
      index += 1;
    }
  }

  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** The rafter frame and the ridge beam. */
export function RoofFrame() {
  const spec = useMemo(() => roofSpec(getBuilding()), []);
  const surface = useMemo(() => buildRoofSurface(spec, 0), [spec]);

  return (
    <group name="roofFrame">
      <mesh geometry={surface} material={material("limWood")} castShadow receiveShadow />
      <mesh
        position={[0, spec.ridgeY, 0]}
        material={material("limWood")}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[spec.ridgeHalf * 2 + 0.16, 0.12, 0.16]} />
      </mesh>
    </group>
  );
}

/** The tiled outer surface of the roof. */
export function RoofTiles() {
  const spec = useMemo(() => roofSpec(getBuilding()), []);
  const surface = useMemo(() => buildRoofSurface(spec, 0.04), [spec]);
  const tiles = useMemo(() => buildTileRows(spec), [spec]);

  return (
    <group name="roofTiles">
      <mesh geometry={surface} material={material("terracotta")} castShadow receiveShadow />
      <primitive object={tiles} />
    </group>
  );
}

function buildDauDaoGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.08, 0.34, 0.26, 0.6, 0.52, 0.72);
  shape.quadraticCurveTo(0.72, 0.8, 0.78, 0.98);
  shape.quadraticCurveTo(0.64, 0.86, 0.5, 0.84);
  shape.bezierCurveTo(0.32, 0.8, 0.14, 0.58, 0.06, 0.3);
  shape.quadraticCurveTo(0.02, 0.14, 0, 0);
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.07,
    bevelEnabled: true,
    bevelSize: 0.012,
    bevelThickness: 0.012,
    bevelSegments: 2,
    curveSegments: 14,
    steps: 1,
  });
}

const DAU_DAO_CORNERS: { x: number; z: number; rotationY: number }[] = [
  { x: 1, z: 1, rotationY: -Math.PI / 4 },
  { x: 1, z: -1, rotationY: Math.PI / 4 },
  { x: -1, z: -1, rotationY: (3 * Math.PI) / 4 },
  { x: -1, z: 1, rotationY: (-3 * Math.PI) / 4 },
];

/** Four upswept corner pieces ending in a stylised dragon-head silhouette. */
export function DauDao() {
  const spec = useMemo(() => roofSpec(getBuilding()), []);
  const geometry = useMemo(() => buildDauDaoGeometry(), []);
  const baseY = spec.eaveY + spec.cornerLift;

  return (
    <group name="dauDao">
      {DAU_DAO_CORNERS.map((corner) => (
        <mesh
          key={`${corner.x}-${corner.z}`}
          geometry={geometry}
          material={material("redLacquer")}
          position={[corner.x * spec.eaveHalf, baseY, corner.z * spec.eaveHalf]}
          rotation={[0, corner.rotationY, 0]}
          castShadow
        />
      ))}
    </group>
  );
}
