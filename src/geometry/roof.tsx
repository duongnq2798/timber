"use client";

import type {} from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { getBuilding } from "@/lib/data/load";
import { material } from "./materials";
import { AlignedBox } from "./AlignedBox";
import { alignBoxUV, scaleCylinderUV, UV_TILE_METRES } from "./uv";
import { applyTileVariation } from "./tileVariation";
import {
  TILE_RADIUS,
  dauDaoSpec,
  fasciaLayout,
  pointOnFace,
  rafterLayout,
  roofFaces,
  roofNoseLayout,
  roofSpec,
  roofTileLayout,
  type FasciaPlacement,
  type RafterPlacement,
  type RoofFace,
  type RoofSpec,
  type TilePlacement,
} from "./roofCurve";

const SEGMENTS_ALONG = 24;
const SEGMENTS_SLOPE = 6;

type Transform = {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  scale: [number, number, number];
};

/** Fill an InstancedMesh from a pure layout, keeping the layout's order. */
function fillInstances(
  mesh: THREE.InstancedMesh,
  placements: Transform[],
  offset: (placement: Transform) => [number, number, number] = () => [0, 0, 0],
): void {
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  placements.forEach((placement, index) => {
    position.set(...placement.position);
    quaternion.set(...placement.quaternion);
    scale.set(...placement.scale);
    const local = offset(placement);
    if (local[0] !== 0 || local[1] !== 0 || local[2] !== 0) {
      position.add(
        new THREE.Vector3(...local).applyQuaternion(quaternion),
      );
    }
    matrix.compose(position, quaternion, scale);
    mesh.setMatrixAt(index, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
}

/**
 * A single closed surface for the four hip faces. The eave edges follow
 * `eaveLift`; each face then rises in a straight slope to the short ridge.
 */
function buildRoofSurface(
  spec: RoofSpec,
  yOffset: number,
  uvMode: "metres" | "tiles",
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const stride = SEGMENTS_SLOPE + 1;
  const eaveWidth = spec.eaveHalf * 2;
  const slopeLength = Math.hypot(
    spec.eaveHalf - spec.ridgeHalf,
    spec.ridgeY - spec.eaveY,
  );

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
        // u runs along the eave, v up the slope. Lim-wood surfaces scale to
        // physical metres (grain up the slope); the tile base surface repeats
        // twice along the eave for its single-tile normal map.
        if (uvMode === "metres") {
          uvs.push(
            (i / SEGMENTS_ALONG) * (eaveWidth / UV_TILE_METRES),
            (j / SEGMENTS_SLOPE) * (slopeLength / UV_TILE_METRES),
          );
        } else {
          uvs.push((i / SEGMENTS_ALONG) * 2, j / SEGMENTS_SLOPE);
        }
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

/** Half-round ngói mũi hài tile body, one unit long up the slope. */
function buildTileGeometry(): THREE.CylinderGeometry {
  return new THREE.CylinderGeometry(
    TILE_RADIUS,
    TILE_RADIUS,
    1,
    7,
    1,
    false,
    0,
    Math.PI,
  );
}

/**
 * The eave-course noses: a small ball caps the lower end of every first-row
 * tile, the "mũi hài" that names the tile.
 */
function buildNoseInstances(
  spec: RoofSpec,
  materialRef: THREE.Material,
): THREE.InstancedMesh {
  const noses = roofNoseLayout(spec);
  const geometry = new THREE.SphereGeometry(TILE_RADIUS * 1.06, 7, 5);
  const mesh = new THREE.InstancedMesh(geometry, materialRef, noses.length);
  fillInstances(mesh, noses, (placement) => [
    0,
    -placement.scale[1] / 2 + TILE_RADIUS * 0.15,
    0,
  ]);
  applyTileVariation(mesh);
  mesh.castShadow = true;
  mesh.name = "tileNoses";
  mesh.userData.assembly = { stage: "roofTiles", ordered: true };
  return mesh;
}

/**
 * Individual tiles as instanced rows laid eave to ridge, plus the rounded
 * noses on the eave course. Both keep the layout order so V5c can reveal them
 * by raising `count`.
 */
function buildTileRows(spec: RoofSpec): THREE.Group {
  const terracotta = material("terracotta");
  const tiles = roofTileLayout(spec);
  const courses = new THREE.InstancedMesh(
    buildTileGeometry(),
    terracotta,
    tiles.length,
  );
  fillInstances(courses, tiles);
  applyTileVariation(courses);
  courses.castShadow = true;
  courses.receiveShadow = true;
  courses.name = "tileCourses";
  courses.userData.assembly = { stage: "roofTiles", ordered: true };

  const group = new THREE.Group();
  group.name = "tileCourses";
  group.add(courses, buildNoseInstances(spec, terracotta));
  return group;
}

/**
 * Visible rafter tails (rui) under the eaves. They are one instanced mesh so
 * the extra detail costs a single draw call.
 */
function buildRafters(spec: RoofSpec): THREE.InstancedMesh {
  const rafters: RafterPlacement[] = rafterLayout(spec);
  const mesh = new THREE.InstancedMesh(
    alignBoxUV(new THREE.BoxGeometry(0.06, 1, 0.09)),
    material("limWood"),
    rafters.length,
  );
  fillInstances(mesh, rafters);
  mesh.castShadow = true;
  mesh.name = "rafters";
  mesh.userData.assembly = { stage: "roofFrame", ordered: true };
  return mesh;
}

/** Fascia boards closing the eave edge, following the upswept curve. */
function buildFascia(spec: RoofSpec): THREE.InstancedMesh {
  const fascia: FasciaPlacement[] = fasciaLayout(spec);
  const mesh = new THREE.InstancedMesh(
    alignBoxUV(new THREE.BoxGeometry(1, 0.12, 0.05)),
    material("limWood"),
    fascia.length,
  );
  fillInstances(mesh, fascia);
  mesh.castShadow = true;
  mesh.name = "fascia";
  mesh.userData.assembly = { stage: "roofFrame", ordered: true };
  return mesh;
}

/**
 * Four hip ridges (ống mái) capping the lines where the faces meet. They hide
 * the tile grid's overlap at the hips and read as a rounded roll under the
 * corner sweep.
 */
function buildHipCaps(spec: RoofSpec): THREE.Mesh[] {
  const { eaveHalf: h, eaveY, ridgeY, ridgeHalf: r, cornerLift } = spec;
  const cornerY = eaveY + cornerLift;
  const hips: [THREE.Vector3, THREE.Vector3][] = [
    [new THREE.Vector3(r, ridgeY, 0), new THREE.Vector3(h, cornerY, h)],
    [new THREE.Vector3(r, ridgeY, 0), new THREE.Vector3(h, cornerY, -h)],
    [new THREE.Vector3(-r, ridgeY, 0), new THREE.Vector3(-h, cornerY, h)],
    [new THREE.Vector3(-r, ridgeY, 0), new THREE.Vector3(-h, cornerY, -h)],
  ];
  const terracotta = material("terracotta");
  return hips.map(([from, to], index) => {
    const direction = to.clone().sub(from);
    const length = direction.length();
    const mid = from.clone().add(to).multiplyScalar(0.5);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.normalize(),
    );
    const hipGeometry = new THREE.CylinderGeometry(0.085, 0.085, length, 8);
    scaleCylinderUV(hipGeometry, 0.085, length);
    const mesh = new THREE.Mesh(hipGeometry, terracotta);
    mesh.position.copy(mid);
    mesh.quaternion.copy(quaternion);
    mesh.castShadow = true;
    mesh.name = `hipCap-${index}`;
    return mesh;
  });
}

/** The rafter frame, fascia boards and the ridge beam. */
export function RoofFrame() {
  const spec = useMemo(() => roofSpec(getBuilding()), []);
  const surface = useMemo(() => buildRoofSurface(spec, 0, "metres"), [spec]);
  // A closed timber soffit just under the shell so the eave is not see-through
  // from below; it shares the weathered lim maps, kept a shade lighter.
  const soffit = useMemo(
    () => buildRoofSurface(spec, -0.02, "metres"),
    [spec],
  );
  const rafters = useMemo(() => buildRafters(spec), [spec]);
  const fascia = useMemo(() => buildFascia(spec), [spec]);

  return (
    <group name="roofFrame">
      <mesh geometry={surface} material={material("limWood")} castShadow receiveShadow />
      <mesh geometry={soffit} material={material("soffit")} receiveShadow />
      <primitive object={rafters} />
      <primitive object={fascia} />
      <AlignedBox
        position={[0, spec.ridgeY, 0]}
        material={material("limWood")}
        castShadow
        receiveShadow
        size={[spec.ridgeHalf * 2 + 0.16, 0.12, 0.16]}
      />
    </group>
  );
}

/** The tiled outer surface of the roof. */
export function RoofTiles() {
  const spec = useMemo(() => roofSpec(getBuilding()), []);
  const surface = useMemo(() => buildRoofSurface(spec, 0.04, "tiles"), [spec]);
  const tiles = useMemo(() => buildTileRows(spec), [spec]);
  const hips = useMemo(() => buildHipCaps(spec), [spec]);

  useEffect(() => {
    return () => {
      hips.forEach((hip) => hip.geometry.dispose());
    };
  }, [hips]);

  return (
    <group name="roofTiles">
      <mesh geometry={surface} material={material("terracotta")} castShadow receiveShadow />
      <primitive object={tiles} />
      {hips.map((hip) => (
        <primitive key={hip.name} object={hip} />
      ))}
    </group>
  );
}

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Four upswept corner pieces (đầu đao). Each is a tapered sweep that grows out
 * of its hip end, continues the hip direction and curls up: weathered
 * terracotta body with a pale plaster tip (never gold on the exterior).
 */
export function DauDao() {
  const spec = useMemo(() => roofSpec(getBuilding()), []);
  const pieces = useMemo(() => dauDaoSpec(spec), [spec]);
  const terracotta = material("terracotta");
  const plaster = material("plasteredBrick");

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
                material={tip ? plaster : terracotta}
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
            material={plaster}
            castShadow
          >
            <sphereGeometry args={[piece.radii[piece.radii.length - 1], 8, 6]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export type { RoofFace, TilePlacement };
