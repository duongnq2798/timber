"use client";

import type {} from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { getBuilding } from "@/lib/data/load";
import { material } from "./materials";
import { AlignedBox } from "./AlignedBox";
import {
  alignBoxFacesUV,
  alignBoxUV,
  alignPlanarUV,
  scaleCylinderUV,
  UV_TILE_METRES,
} from "./uv";
import { applyTileVariation } from "./tileVariation";
import {
  DAU_DAO_TIP_RADIUS,
  dauDaoSpec,
  fasciaLayout,
  gableLayouts,
  hipBandLayout,
  pointOnFace,
  rafterLayout,
  ridgeBaseLayout,
  roofFaces,
  roofSpec,
  roofTileLayout,
  type FasciaPlacement,
  type GableSpec,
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
): void {
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  placements.forEach((placement, index) => {
    position.set(...placement.position);
    quaternion.set(...placement.quaternion);
    scale.set(...placement.scale);
    matrix.compose(position, quaternion, scale);
    mesh.setMatrixAt(index, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
}

/**
 * One closed surface for the four roof faces: two main slopes rising to the
 * ridge and two lower hip skirts meeting the gable base line. The eave edges
 * follow `eaveLift`.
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

  const addPatch = (
    s0: number,
    s1: number,
    sSegments: number,
    pointAt: (s: number, t: number) => THREE.Vector3,
  ): void => {
    const base = positions.length / 3;
    for (let i = 0; i <= sSegments; i += 1) {
      const s = s0 + ((s1 - s0) * i) / sSegments;
      for (let j = 0; j <= SEGMENTS_SLOPE; j += 1) {
        const t = j / SEGMENTS_SLOPE;
        const point = pointAt(s, t);
        positions.push(point.x, point.y + yOffset, point.z);
        if (uvMode === "metres") {
          uvs.push(
            s * (eaveWidth / UV_TILE_METRES),
            t * (slopeLength / UV_TILE_METRES),
          );
        } else {
          uvs.push(s * 2, t);
        }
      }
    }
    for (let i = 0; i < sSegments; i += 1) {
      for (let j = 0; j < SEGMENTS_SLOPE; j += 1) {
        const a = base + i * stride + j;
        const b = base + (i + 1) * stride + j;
        const c = base + (i + 1) * stride + (j + 1);
        const d = base + i * stride + (j + 1);
        indices.push(a, b, c, a, c, d);
      }
    }
  };

  // Every face is one continuous patch: the main slope's height field maps the
  // (s, t) square onto the plan hexagon with no seam at |x| = ridgeHalf.
  for (const face of roofFaces(spec)) {
    addPatch(0, 1, SEGMENTS_ALONG, (s, t) => pointOnFace(face, s, t, spec));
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
 * One flat scale tile (ngói vảy / ngói mũi hài): a slightly thick shingle with
 * a rounded exposed lower edge. Unit-sized in local space: x across the tile,
 * y up the slope, z out of the roof.
 */
function buildTileGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0.5);
  shape.lineTo(0.5, 0.5);
  shape.lineTo(0.5, -0.28);
  shape.quadraticCurveTo(0.42, -0.5, 0, -0.5);
  shape.quadraticCurveTo(-0.42, -0.5, -0.5, -0.28);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: false,
    curveSegments: 3,
    steps: 1,
  });
  geometry.translate(0, 0, -0.5);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * The scale tiles as one instanced mesh, ordered eave course to ridge so the
 * build animation can reveal them by raising `count`.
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
  group.name = "tileCourseGroup";
  group.add(courses);
  return group;
}

/** Visible rafter tails (rui) under the eaves, one instanced draw call. */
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

/** White/grey plastered fascia boards closing the eave edge. */
function buildFascia(spec: RoofSpec): THREE.InstancedMesh {
  const fascia: FasciaPlacement[] = fasciaLayout(spec);
  const mesh = new THREE.InstancedMesh(
    alignBoxFacesUV(new THREE.BoxGeometry(1, 0.12, 0.05)),
    material("plasteredBrick"),
    fascia.length,
  );
  fillInstances(mesh, fascia);
  mesh.castShadow = true;
  mesh.name = "fascia";
  mesh.userData.assembly = { stage: "roofFrame", ordered: true };
  return mesh;
}

/** Four white/grey plastered hip bands (bờ guột) down the hip lines. */
function buildHipBands(spec: RoofSpec): THREE.Mesh[] {
  const plaster = material("plasteredBrick");
  return hipBandLayout(spec).map((band, index) => {
    const from = new THREE.Vector3(...band.from);
    const to = new THREE.Vector3(...band.to);
    const direction = to.clone().sub(from);
    const length = direction.length();
    const mid = from.clone().add(to).multiplyScalar(0.5);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.normalize(),
    );
    const geometry = new THREE.CylinderGeometry(
      band.radius,
      band.radius,
      length,
      8,
    );
    scaleCylinderUV(geometry, band.radius, length);
    const mesh = new THREE.Mesh(geometry, plaster);
    mesh.position.copy(mid);
    mesh.quaternion.copy(quaternion);
    mesh.castShadow = true;
    mesh.name = `hipBand-${index}`;
    return mesh;
  });
}

/** A plaster board spanning two points, thick along the gable normal. */
function plasterBoard(
  from: THREE.Vector3,
  to: THREE.Vector3,
  width: number,
  thickness: number,
  normal: THREE.Vector3,
): THREE.Mesh {
  const yAxis = to.clone().sub(from).normalize();
  const zAxis = normal.clone().normalize();
  const xAxis = new THREE.Vector3().crossVectors(yAxis, zAxis).normalize();
  const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(basis);
  const mid = from
    .clone()
    .add(to)
    .multiplyScalar(0.5)
    .addScaledVector(normal, thickness * 0.5 + 0.01);
  const geometry = alignBoxFacesUV(
    new THREE.BoxGeometry(width, from.distanceTo(to), thickness),
  );
  const mesh = new THREE.Mesh(geometry, material("plasteredBrick"));
  mesh.position.copy(mid);
  mesh.quaternion.copy(quaternion);
  mesh.castShadow = true;
  return mesh;
}

/** The openwork carved medallion (ván lá đề) hanging in a gable tympanum. */
function buildMedallionGeometry(gable: GableSpec): THREE.ExtrudeGeometry {
  const rx = gable.medallionWidth / 2;
  const ry = gable.medallionHeight / 2;
  const shape = new THREE.Shape();
  shape.absellipse(0, 0, rx, ry, 0, Math.PI * 2, false, 0);
  const hole = (cx: number, cy: number, hx: number, hy: number) => {
    const path = new THREE.Path();
    path.absellipse(cx, cy, hx, hy, 0, Math.PI * 2, true, 0);
    shape.holes.push(path);
  };
  hole(-rx * 0.42, 0, rx * 0.2, ry * 0.24);
  hole(rx * 0.42, 0, rx * 0.2, ry * 0.24);
  hole(0, ry * 0.42, rx * 0.24, ry * 0.18);
  hole(0, -ry * 0.42, rx * 0.24, ry * 0.18);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.045,
    bevelEnabled: false,
    curveSegments: 12,
    steps: 1,
  });
  return alignPlanarUV(geometry);
}

/**
 * The gable triangles at the ridge ends: a dark open tympanum recessed behind
 * the plane, white plaster bargeboards along the rake edges, a white tie beam
 * closing the base, and the carved ván lá đề medallion hung under the apex.
 */
function buildGables(spec: RoofSpec): THREE.Group {
  const group = new THREE.Group();
  group.name = "gables";
  const plaster = material("plasteredBrick");
  const dark = material("tympanum");

  for (const gable of gableLayouts(spec)) {
    const normal = new THREE.Vector3(gable.sign, 0, 0);
    const apex = new THREE.Vector3(gable.x, gable.apexY, 0);
    const front = new THREE.Vector3(gable.x, gable.baseY, gable.baseHalfWidth);
    const back = new THREE.Vector3(gable.x, gable.baseY, -gable.baseHalfWidth);

    // Dark tympanum triangle, recessed just behind the gable plane.
    const triangle = new THREE.Shape();
    triangle.moveTo(-gable.baseHalfWidth, gable.baseY);
    triangle.lineTo(gable.baseHalfWidth, gable.baseY);
    triangle.lineTo(0, gable.apexY);
    triangle.closePath();
    const tympanum = new THREE.Mesh(
      new THREE.ShapeGeometry(triangle),
      dark,
    );
    tympanum.position.set(
      gable.x - gable.sign * gable.tympanumInset,
      0,
      0,
    );
    tympanum.rotation.set(0, -Math.PI / 2, 0);
    tympanum.name = `tympanum-${gable.sign}`;
    group.add(tympanum);

    // White bargeboards along the two rake edges.
    group.add(
      plasterBoard(
        apex,
        front,
        gable.bargeboardWidth,
        gable.bargeboardThickness,
        normal,
      ),
    );
    group.add(
      plasterBoard(
        apex,
        back,
        gable.bargeboardWidth,
        gable.bargeboardThickness,
        normal,
      ),
    );

    // White tie beam closing the gable base.
    const tieBeam = new THREE.Mesh(
      alignBoxFacesUV(
        new THREE.BoxGeometry(0.1, gable.tieBeamHeight, gable.baseWidth + 0.12),
      ),
      plaster,
    );
    tieBeam.position.set(gable.x + gable.sign * 0.03, gable.baseY, 0);
    tieBeam.castShadow = true;
    group.add(tieBeam);

    // Carved medallion (ván lá đề) centred in the tympanum.
    const medallion = new THREE.Mesh(
      buildMedallionGeometry(gable),
      material("plasteredBrick"),
    );
    medallion.position.set(
      gable.x + gable.sign * 0.045,
      gable.medallionCenterY,
      0,
    );
    medallion.rotation.set(0, -Math.PI / 2, 0);
    medallion.castShadow = true;
    medallion.name = `gableMedallion-${gable.sign}`;
    group.add(medallion);
  }

  return group;
}

/** The rafter frame, fascia boards, ridge base, gables and the roof shell. */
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
  const gables = useMemo(() => buildGables(spec), [spec]);
  const ridgeBase = ridgeBaseLayout(spec);

  useEffect(() => {
    return () => {
      surface.dispose();
      soffit.dispose();
      rafters.geometry.dispose();
      fascia.geometry.dispose();
      gables.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
        }
      });
    };
  }, [surface, soffit, rafters, fascia, gables]);

  return (
    <group name="roofFrame">
      <mesh geometry={surface} material={material("limWood")} castShadow receiveShadow />
      <mesh geometry={soffit} material={material("soffit")} receiveShadow />
      <primitive object={rafters} />
      <primitive object={fascia} />
      <primitive object={gables} />
      <AlignedBox
        position={ridgeBase.position}
        material={material("plasteredBrick")}
        mode="face"
        castShadow
        receiveShadow
        size={ridgeBase.size}
      />
    </group>
  );
}

/** The tiled outer surface of the roof and its plastered hip bands. */
export function RoofTiles() {
  const spec = useMemo(() => roofSpec(getBuilding()), []);
  const surface = useMemo(() => buildRoofSurface(spec, 0.04, "tiles"), [spec]);
  const tiles = useMemo(() => buildTileRows(spec), [spec]);
  const hips = useMemo(() => buildHipBands(spec), [spec]);

  useEffect(() => {
    return () => {
      surface.dispose();
      tiles.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
        }
      });
      hips.forEach((hip) => hip.geometry.dispose());
    };
  }, [surface, tiles, hips]);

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
 * Four white plaster đầu đao at the eave corners. Each is a stylised dragon
 * head with a curled horn/leaf tail, rising `cornerFinialHeight` and reaching
 * `cornerFinialReach` outward, with a dark timber bracket under the corner.
 */
export function DauDao() {
  const spec = useMemo(() => roofSpec(getBuilding()), []);
  const pieces = useMemo(() => dauDaoSpec(spec), [spec]);
  const plaster = material("plasteredBrick");
  const timber = material("limWood");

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
            return (
              <mesh
                key={i}
                position={[mid.x, mid.y, mid.z]}
                quaternion={quaternion}
                material={plaster}
                castShadow
              >
                <cylinderGeometry
                  args={[piece.radii[i + 1], piece.radii[i], length, 8]}
                />
              </mesh>
            );
          })}
          {/* Stylised dragon head at the tip: skull, snout and curled horn. */}
          <group position={piece.head} rotation={[0, piece.headRotationY, 0]}>
            <mesh material={plaster} castShadow>
              <sphereGeometry args={[DAU_DAO_TIP_RADIUS * 2, 12, 10]} />
            </mesh>
            <mesh
              position={[DAU_DAO_TIP_RADIUS * 2.6, -DAU_DAO_TIP_RADIUS * 0.15, 0]}
              rotation={[0, 0, -Math.PI / 2]}
              material={plaster}
              castShadow
            >
              <coneGeometry
                args={[DAU_DAO_TIP_RADIUS * 1.2, DAU_DAO_TIP_RADIUS * 3.2, 10]}
              />
            </mesh>
            <mesh
              position={[DAU_DAO_TIP_RADIUS * 0.2, DAU_DAO_TIP_RADIUS * 1.9, 0]}
              rotation={[0, 0, Math.PI * 0.65]}
              material={plaster}
              castShadow
            >
              <torusGeometry
                args={[
                  DAU_DAO_TIP_RADIUS * 1.6,
                  DAU_DAO_TIP_RADIUS * 0.55,
                  8,
                  14,
                  Math.PI * 1.4,
                ]}
              />
            </mesh>
            <mesh
              position={[-DAU_DAO_TIP_RADIUS * 1.1, DAU_DAO_TIP_RADIUS * 0.9, 0]}
              rotation={[0, 0, Math.PI * 0.15]}
              material={plaster}
              castShadow
            >
              <torusGeometry
                args={[
                  DAU_DAO_TIP_RADIUS * 1.0,
                  DAU_DAO_TIP_RADIUS * 0.4,
                  6,
                  12,
                  Math.PI * 1.1,
                ]}
              />
            </mesh>
          </group>
          {/* Dark timber dragon-head bracket tucked under the eave corner,
              angled down and outward along the corner diagonal. */}
          {(() => {
            const outward = new THREE.Vector3(...piece.outward);
            const xAxis = new THREE.Vector3(
              outward.x,
              -0.55,
              outward.z,
            ).normalize();
            const zAxis = new THREE.Vector3()
              .crossVectors(xAxis, UP)
              .normalize();
            const yAxis = new THREE.Vector3()
              .crossVectors(zAxis, xAxis)
              .normalize();
            const quaternion = new THREE.Quaternion().setFromRotationMatrix(
              new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis),
            );
            const position = new THREE.Vector3(...piece.base).addScaledVector(
              outward,
              0.03,
            );
            position.y -= 0.09;
            return (
              <AlignedBox
                position={[position.x, position.y, position.z]}
                quaternion={quaternion}
                material={timber}
                castShadow
                size={[
                  spec.tileModuleWidth * 2.4,
                  spec.tileModuleWidth * 0.7,
                  spec.tileModuleWidth * 1.1,
                ]}
              />
            );
          })()}
        </group>
      ))}
    </group>
  );
}

export type { RoofFace, TilePlacement };
