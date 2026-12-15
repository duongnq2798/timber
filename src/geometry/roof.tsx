"use client";

import type {} from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { getBuilding } from "@/lib/data/load";
import { material } from "./materials";
import {
  dauDaoSpec,
  eaveLift,
  roofSpec,
  type RoofSpec,
} from "./roofCurve";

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
  const uvs: number[] = [];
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
        // u runs along the eave, v up the slope: the tile normal map needs
        // this so the courses read across the roof instead of a flat colour.
        uvs.push(i / SEGMENTS_ALONG, j / SEGMENTS_SLOPE);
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
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Ridged courses of terracotta ngói mũi hài tiles laid down each roof face,
 * each closed by a rounded nose at the eave. The courses follow the same
 * eave lift and slope as the roof surface, so they track the roof curve.
 */
function buildTileRows(spec: RoofSpec): THREE.Group {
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
  const terracotta = material("terracotta");
  const courses = new THREE.InstancedMesh(geometry, terracotta, count);
  const noses = new THREE.InstancedMesh(
    new THREE.SphereGeometry(TILE_RADIUS * 1.05, 8, 6),
    terracotta,
    count,
  );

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
      courses.setMatrixAt(index, matrix);

      // A slightly elongated ball caps the eave end of each course: the
      // rounded "nose" that gives ngói mũi hài its name.
      const nose = eave.clone().addScaledVector(outward, TILE_RADIUS * 0.55);
      nose.addScaledVector(slopeDir, -TILE_RADIUS * 0.1);
      scale.set(1, 1.45, 1);
      matrix.compose(nose, quaternion, scale);
      noses.setMatrixAt(index, matrix);

      index += 1;
    }
  }

  courses.instanceMatrix.needsUpdate = true;
  noses.instanceMatrix.needsUpdate = true;
  courses.castShadow = true;
  courses.receiveShadow = true;
  noses.castShadow = true;

  const group = new THREE.Group();
  group.name = "tileCourses";
  group.add(courses, noses);
  return group;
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

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Four upswept corner pieces (đầu đao). Each is a tapered sweep that grows out
 * of its hip end, continues the hip direction and curls up, terracotta with a
 * red-lacquer tip.
 */
export function DauDao() {
  const spec = useMemo(() => roofSpec(getBuilding()), []);
  const pieces = useMemo(() => dauDaoSpec(spec), [spec]);
  const terracotta = material("terracotta");
  const redLacquer = material("redLacquer");

  return (
    <group name="dauDao">
      {pieces.map((piece, pieceIndex) => (
        <group key={pieceIndex}>
          {piece.points.slice(0, -1).map((point, i) => {
            const next = piece.points[i + 1];
            const from = new THREE.Vector3(point[0], point[1], point[2]);
            const to = new THREE.Vector3(next[0], next[1], next[2]);
            const direction = to.clone().sub(from);
            const length = direction.length();
            const mid = from.clone().add(to).multiplyScalar(0.5);
            const quaternion = new THREE.Quaternion().setFromUnitVectors(
              UP,
              direction.normalize(),
            );
            const tip = i >= piece.tipFrom;
            return (
              <mesh
                key={i}
                position={[mid.x, mid.y, mid.z]}
                quaternion={quaternion}
                material={tip ? redLacquer : terracotta}
                castShadow
              >
                <cylinderGeometry
                  args={[piece.radii[i + 1], piece.radii[i], length, 8]}
                />
              </mesh>
            );
          })}
          <mesh
            position={piece.tip}
            material={redLacquer}
            castShadow
          >
            <sphereGeometry args={[piece.radii[piece.radii.length - 1], 8, 6]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
