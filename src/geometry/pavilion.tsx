"use client";

import { useEffect, useMemo, type JSX } from "react";
import type {} from "@react-three/fiber";
import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material } from "@/geometry/materials";
import { AlignedBox } from "./AlignedBox";
import { alignBracketUV, alignLatheUV, scaleCylinderUV } from "./uv";
import { derived } from "./derived";
import { STEP_WALL_THICKNESS } from "./dimensions";

/** Section of the horizontal pavilion beams (height, depth). */
export const BEAM_HEIGHT = 0.16;
export const BEAM_DEPTH = 0.12;

export type Vec3 = [number, number, number];

export type PavilionColumn = {
  pos: [number, number];
  radius: number;
  kind: "large" | "secondary";
};

export type PavilionSpec = {
  columns: PavilionColumn[];
  /** Floor top, where the columns stand. */
  baseY: number;
  /** Eave line, where the ring beams sit. */
  eaveY: number;
  /** Four perimeter ring beams joining the corner columns. */
  beams: { from: Vec3; to: Vec3 }[];
  /** Two crossing tie beams through the centre, joining the mid-side columns. */
  interiorBeams: { from: Vec3; to: Vec3 }[];
};

const round = (value: number): number => Math.round(value * 1e6) / 1e6;

/**
 * Turns the cited parameters into the numbers the pavilion body needs.
 *
 * The floor top is derived.floorTopY (4.2 m) and the eave sits
 * pavilion.floorToEave above it (6.4 m). Four large columns stand on the
 * corner grid (pavilion.side minus twice pavilion.columnInset = 2.4 m); when
 * the cited count is 8, four secondary columns split each side.
 */
export function pavilionSpec(b: Building): PavilionSpec {
  const d = derived(b);
  const half = d.columnHalf;
  const baseY = round(d.floorTopY);
  const eaveY = round(d.eaveY);
  const columnCount = p(b, "pavilion.columns");

  if (columnCount !== 8 && columnCount !== 4) {
    throw new Error(
      `Unsupported pavilion.columns value: ${columnCount}. ` +
        "Expected 8 (four large corner columns plus four secondary mid-side columns) " +
        "or 4 (four large corner columns).",
    );
  }

  const corners: [number, number][] = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ];
  const mids: [number, number][] = [
    [0, -half],
    [half, 0],
    [0, half],
    [-half, 0],
  ];

  const columns: PavilionColumn[] = [
    ...corners.map((pos) => ({ pos, radius: 0.11, kind: "large" as const })),
    ...(columnCount === 8
      ? mids.map((pos) => ({ pos, radius: 0.08, kind: "secondary" as const }))
      : []),
  ];

  const beams = corners.map((from, index) => {
    const to = corners[(index + 1) % corners.length];
    return {
      from: [from[0], eaveY, from[1]] as Vec3,
      to: [to[0], eaveY, to[1]] as Vec3,
    };
  });

  // Interior cross beams join the mid-side columns; the x-running beam rests
  // on the z-running one so the crossing has clean, non-coplanar faces.
  const interiorBeams = [
    {
      from: [0, eaveY, -half] as Vec3,
      to: [0, eaveY, half] as Vec3,
    },
    {
      from: [-half, eaveY + BEAM_HEIGHT, 0] as Vec3,
      to: [half, eaveY + BEAM_HEIGHT, 0] as Vec3,
    },
  ];

  return { columns, baseY, eaveY, beams, interiorBeams };
}

export type BracketPlacement = {
  /** Column head the bracket springs from. */
  position: [number, number, number];
  /** Rotation about Y so the arm points away from the pavilion centre. */
  rotationY: number;
  /** Direction the bracket reaches, as a unit XZ vector. */
  outward: [number, number];
};

/**
 * Carved bẩy/kẻ brackets, one at every column head, each reaching out under
 * the eave. The arm points radially away from the centre so the four corners
 * and four mid-sides all read correctly.
 */
export function bracketLayout(spec: PavilionSpec): BracketPlacement[] {
  return spec.columns.map(({ pos }) => {
    const [x, z] = pos;
    const length = Math.hypot(x, z) || 1;
    const outward: [number, number] = [x / length, z / length];
    // A Y rotation of theta sends local +x to (cos, 0, -sin).
    const rotationY = Math.atan2(-outward[1], outward[0]);
    return {
      position: [x, spec.eaveY - 0.06, z],
      rotationY,
      outward,
    };
  });
}

/**
 * One carved bracket, drawn as a curved extruded profile: a vertical cheek
 * against the column that sweeps out and up into a thin arm under the beam.
 */
function buildBracketGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.17);
  shape.lineTo(0.3, -0.17);
  shape.quadraticCurveTo(0.45, -0.13, 0.47, 0.02);
  shape.lineTo(0.49, 0.15);
  shape.lineTo(0.36, 0.18);
  shape.quadraticCurveTo(0.33, 0.0, 0.18, -0.03);
  shape.lineTo(0, -0.03);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.13,
    bevelEnabled: true,
    bevelSize: 0.008,
    bevelThickness: 0.008,
    bevelSegments: 1,
    curveSegments: 6,
    steps: 1,
  });
  geometry.translate(0, 0, -0.065);
  // The bracket arm runs along local +x: map V to x so the fibre follows it.
  return alignBracketUV(geometry);
}

export function Columns(): JSX.Element {
  const spec = useMemo(() => pavilionSpec(getBuilding()), []);
  const height = spec.eaveY - spec.baseY;
  const limWood = material("limWood");

  const brackets = useMemo(() => {
    const geometry = buildBracketGeometry();
    const placements = bracketLayout(spec);
    const mesh = new THREE.InstancedMesh(
      geometry,
      limWood,
      placements.length,
    );
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);
    const position = new THREE.Vector3();
    placements.forEach((placement, index) => {
      position.set(...placement.position);
      quaternion.setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        placement.rotationY,
      );
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.name = "brackets";
    mesh.userData.assembly = { stage: "columns", ordered: true };
    return mesh;
  }, [spec, limWood]);

  const columns = useMemo(
    () =>
      spec.columns.map(({ pos, radius, kind }) => {
        const geometry = new THREE.CylinderGeometry(
          radius * 0.92,
          radius,
          height,
          kind === "large" ? 20 : 16,
        );
        // U around the circumference, V along the column height: already the
        // grain direction; scale to metres.
        scaleCylinderUV(geometry, radius, height);
        const [x, z] = pos;
        return {
          key: `${kind}-${x}-${z}`,
          geometry,
          position: [x, spec.baseY + height / 2, z] as [number, number, number],
        };
      }),
    [spec, height],
  );

  useEffect(() => {
    return () => {
      brackets.geometry.dispose();
      columns.forEach(({ geometry }) => geometry.dispose());
    };
  }, [brackets, columns]);
  return (
    <group name="columns">
      {columns.map(({ key, geometry, position }) => (
        <mesh
          key={key}
          geometry={geometry}
          position={position}
          material={limWood}
          castShadow
        />
      ))}
      <primitive object={brackets} />
    </group>
  );
}

export function Beams(): JSX.Element {
  const spec = useMemo(() => pavilionSpec(getBuilding()), []);
  const limWood = material("limWood");
  const allBeams = [...spec.beams, ...spec.interiorBeams];

  return (
    <group name="beams">
      {allBeams.map((beam, index) => {
        const alongX = Math.abs(beam.to[0] - beam.from[0]) > Math.abs(beam.to[2] - beam.from[2]);
        const length = alongX
          ? Math.abs(beam.to[0] - beam.from[0])
          : Math.abs(beam.to[2] - beam.from[2]);
        const mid: Vec3 = [
          (beam.from[0] + beam.to[0]) / 2,
          (beam.from[1] + beam.to[1]) / 2,
          (beam.from[2] + beam.to[2]) / 2,
        ];
        return (
          <AlignedBox
            key={index}
            position={mid}
            material={limWood}
            castShadow
            size={
              alongX
                ? [length, BEAM_HEIGHT, BEAM_DEPTH]
                : [BEAM_DEPTH, BEAM_HEIGHT, length]
            }
          />
        );
      })}
    </group>
  );
}

function LatticePanel({ width, height }: { width: number; height: number }): JSX.Element {
  const limWood = material("limWood");
  const frame = 0.06;
  const slats = Math.max(3, Math.round(width / 0.24));
  const innerWidth = width - frame * 2;

  return (
    <group>
      <AlignedBox
        position={[0, height / 2 - frame / 2, 0]}
        material={limWood}
        castShadow
        size={[width, frame, frame]}
      />
      <AlignedBox
        position={[0, -height / 2 + frame / 2, 0]}
        material={limWood}
        castShadow
        size={[width, frame, frame]}
      />
      <AlignedBox
        position={[-width / 2 + frame / 2, 0, 0]}
        material={limWood}
        castShadow
        size={[frame, height, frame]}
      />
      <AlignedBox
        position={[width / 2 - frame / 2, 0, 0]}
        material={limWood}
        castShadow
        size={[frame, height, frame]}
      />
      <AlignedBox
        position={[0, 0, 0]}
        material={limWood}
        castShadow
        size={[innerWidth, frame * 0.8, frame * 0.8]}
      />
      {Array.from({ length: slats - 1 }, (_, index) => {
        const x = -innerWidth / 2 + ((index + 1) * innerWidth) / slats;
        return (
          <AlignedBox
            key={index}
            position={[x, 0, 0]}
            material={limWood}
            castShadow
            size={[0.035, height - frame * 2, 0.04]}
          />
        );
      })}
    </group>
  );
}

export type BalusterPlacement = {
  position: [number, number, number];
  /** Horizontal radius scale; corner posts are a little stouter. */
  scale: [number, number, number];
  side: number;
};

export type RailingSpec = {
  half: number;
  /** Height of the railing above the floor (metres). */
  height: number;
  /** Clear opening in the middle of the −z entrance side (metres). */
  openingWidth: number;
};

/**
 * Pure layout for the pavilion floor railing. The entrance opening matches
 * the full stair width including its side walls, so the stair head fits the
 * gap without cutting into the balusters.
 */
export function railingSpec(b: Building): RailingSpec {
  return {
    half: railingHalf(b),
    height: p(b, "walls.railingHeight"),
    openingWidth: p(b, "steps.width") + 2 * STEP_WALL_THICKNESS,
  };
}

/**
 * Turned balusters around the railing, spaced along each side and skipping the
 * entrance gap in the middle of the −z side. Corner posts are included and
 * scaled up slightly. Pure, so the count and rhythm can be unit tested.
 */
export function balusterLayout(
  building: Building,
  half: number,
  baseY: number,
): BalusterPlacement[] {
  const { height: railHeight, openingWidth: gap } = railingSpec(building);
  const spacing = 0.24;
  const sides: { from: [number, number]; to: [number, number] }[] = [
    { from: [-half, -half], to: [half, -half] },
    { from: [half, -half], to: [half, half] },
    { from: [half, half], to: [-half, half] },
    { from: [-half, half], to: [-half, -half] },
  ];

  const placements: BalusterPlacement[] = [];
  sides.forEach((side, sideIndex) => {
    const [x0, z0] = side.from;
    const [x1, z1] = side.to;
    const length = Math.hypot(x1 - x0, z1 - z0);
    const segments: { start: number; end: number }[] =
      sideIndex === 0
        ? [
            { start: 0, end: length / 2 - gap / 2 },
            { start: length / 2 + gap / 2, end: length },
          ]
        : [{ start: 0, end: length }];

    for (const segment of segments) {
      const span = segment.end - segment.start;
      const count = Math.max(1, Math.round(span / spacing));
      for (let index = 0; index < count; index += 1) {
        const along = segment.start + ((index + 0.5) / count) * span;
        const t = along / length;
        placements.push({
          position: [
            x0 + (x1 - x0) * t,
            baseY,
            z0 + (z1 - z0) * t,
          ],
          scale: [1, railHeight, 1],
          side: sideIndex,
        });
      }
    }

    // A turned corner post at the far end of each side.
    placements.push({
      position: [x1, baseY, z1],
      scale: [1.35, railHeight, 1.35],
      side: sideIndex,
    });
  });

  return placements;
}

/** Unit-height turned baluster profile: square foot, narrow waist, capital. */
function buildBalusterGeometry(): THREE.LatheGeometry {
  const profile: [number, number][] = [
    [0.03, 0],
    [0.05, 0.02],
    [0.045, 0.1],
    [0.028, 0.32],
    [0.022, 0.5],
    [0.03, 0.62],
    [0.046, 0.72],
    [0.04, 0.9],
    [0.055, 1],
  ];
  const geometry = new THREE.LatheGeometry(
    profile.map(([radius, y]) => new THREE.Vector2(radius, y)),
    8,
  );
  // U around the revolution, V along the vertical profile: V already follows
  // the baluster; scale to metres.
  return alignLatheUV(geometry, 0.055, 1);
}

function Railing({ half, baseY }: { half: number; baseY: number }): JSX.Element {
  const building = getBuilding();
  const limWood = material("limWood");
  const { height: railHeight, openingWidth: gap } = railingSpec(building);
  const post = 0.07;
  const y = baseY + railHeight;

  const sides: { from: [number, number]; to: [number, number] }[] = [
    { from: [-half, -half], to: [half, -half] },
    { from: [half, -half], to: [half, half] },
    { from: [half, half], to: [-half, half] },
    { from: [-half, half], to: [-half, -half] },
  ];

  const balusters = useMemo(() => {
    const placements = balusterLayout(getBuilding(), half, baseY);
    const mesh = new THREE.InstancedMesh(
      buildBalusterGeometry(),
      limWood,
      placements.length,
    );
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    placements.forEach((placement, index) => {
      position.set(...placement.position);
      scale.set(...placement.scale);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.name = "balusters";
    mesh.userData.assembly = { stage: "walls", ordered: true };
    return mesh;
  }, [half, baseY, limWood]);

  return (
    <group name="railing">
      {sides.map((side, index) => {
        const alongX = side.from[1] === side.to[1];
        const length = alongX ? Math.abs(side.to[0] - side.from[0]) : Math.abs(side.to[1] - side.from[1]);
        const midX = (side.from[0] + side.to[0]) / 2;
        const midZ = (side.from[1] + side.to[1]) / 2;

        // Leave the middle of the −z side open as the entrance.
        const isEntrance = index === 0;
        const segments = isEntrance
          ? [
              { offset: -(length / 2 - (length / 2 - gap / 2) / 2), size: length / 2 - gap / 2 },
              { offset: length / 2 - (length / 2 - gap / 2) / 2, size: length / 2 - gap / 2 },
            ]
          : [{ offset: 0, size: length }];

        return segments.map((segment, segmentIndex) => (
          <AlignedBox
            key={`${index}-${segmentIndex}`}
            position={alongX ? [midX + segment.offset, y, midZ] : [midX, y, midZ + segment.offset]}
            material={limWood}
            castShadow
            size={alongX ? [segment.size, post, post] : [post, post, segment.size]}
          />
        ));
      })}
      <primitive object={balusters} />
    </group>
  );
}

/** Half-width of the floor railing: the floor edge inset by the rail post. */
export function railingHalf(b: Building): number {
  return derived(b).floorSide / 2 - 0.08;
}

export function Walls(): JSX.Element {
  const spec = useMemo(() => pavilionSpec(getBuilding()), []);
  const building = getBuilding();
  const half = derived(building).columnHalf;

  const panelWidth = half * 2 - 0.24;
  const panelHeight = 1.5;
  const panelY = spec.baseY + 0.18 + panelHeight / 2;

  return (
    <group name="walls">
      {/* +z, +x, −x walls; the −z side stays open as the entrance. */}
      <group position={[0, panelY, half]}>
        <LatticePanel width={panelWidth} height={panelHeight} />
      </group>
      <group position={[half, panelY, 0]} rotation={[0, Math.PI / 2, 0]}>
        <LatticePanel width={panelWidth} height={panelHeight} />
      </group>
      <group position={[-half, panelY, 0]} rotation={[0, Math.PI / 2, 0]}>
        <LatticePanel width={panelWidth} height={panelHeight} />
      </group>
      <Railing half={railingHalf(building)} baseY={spec.baseY} />
    </group>
  );
}
