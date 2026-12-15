"use client";

import { useMemo, type JSX } from "react";
import type {} from "@react-three/fiber";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material } from "@/geometry/materials";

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
  beams: { from: Vec3; to: Vec3 }[];
};

const round = (value: number): number => Math.round(value * 1e6) / 1e6;

/**
 * Turns the cited parameters into the numbers the pavilion body needs.
 *
 * The floor top is pillar.height + floor.zoneHeight (4.7 m) and the eave sits
 * pavilion.floorToEave above it (6.9 m). Four large columns stand on the
 * corner grid of `pavilion.side`; when the cited count is 8, four secondary
 * columns split each side.
 */
export function pavilionSpec(b: Building): PavilionSpec {
  const half = p(b, "pavilion.side") / 2;
  const baseY = round(p(b, "pillar.height") + p(b, "floor.zoneHeight"));
  const eaveY = round(baseY + p(b, "pavilion.floorToEave"));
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

  return { columns, baseY, eaveY, beams };
}

export function Columns(): JSX.Element {
  const spec = useMemo(() => pavilionSpec(getBuilding()), []);
  const height = spec.eaveY - spec.baseY;
  const redLacquer = material("redLacquer");

  return (
    <group name="columns">
      {spec.columns.map(({ pos, radius, kind }) => {
        const [x, z] = pos;
        return (
          <mesh
            key={`${kind}-${x}-${z}`}
            position={[x, spec.baseY + height / 2, z]}
            material={redLacquer}
            castShadow
          >
            <cylinderGeometry args={[radius * 0.92, radius, height, kind === "large" ? 20 : 16]} />
          </mesh>
        );
      })}
    </group>
  );
}

export function Beams(): JSX.Element {
  const spec = useMemo(() => pavilionSpec(getBuilding()), []);
  const limWood = material("limWood");
  const beamHeight = 0.16;
  const beamDepth = 0.12;

  return (
    <group name="beams">
      {spec.beams.map((beam, index) => {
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
          <mesh key={index} position={mid} material={limWood} castShadow>
            <boxGeometry
              args={alongX ? [length, beamHeight, beamDepth] : [beamDepth, beamHeight, length]}
            />
          </mesh>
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
      <mesh position={[0, height / 2 - frame / 2, 0]} material={limWood} castShadow>
        <boxGeometry args={[width, frame, frame]} />
      </mesh>
      <mesh position={[0, -height / 2 + frame / 2, 0]} material={limWood} castShadow>
        <boxGeometry args={[width, frame, frame]} />
      </mesh>
      <mesh position={[-width / 2 + frame / 2, 0, 0]} material={limWood} castShadow>
        <boxGeometry args={[frame, height, frame]} />
      </mesh>
      <mesh position={[width / 2 - frame / 2, 0, 0]} material={limWood} castShadow>
        <boxGeometry args={[frame, height, frame]} />
      </mesh>
      <mesh position={[0, 0, 0]} material={limWood} castShadow>
        <boxGeometry args={[innerWidth, frame * 0.8, frame * 0.8]} />
      </mesh>
      {Array.from({ length: slats - 1 }, (_, index) => {
        const x = -innerWidth / 2 + ((index + 1) * innerWidth) / slats;
        return (
          <mesh key={index} position={[x, 0, 0]} material={limWood} castShadow>
            <boxGeometry args={[0.035, height - frame * 2, 0.04]} />
          </mesh>
        );
      })}
    </group>
  );
}

function Railing({ half, baseY }: { half: number; baseY: number }): JSX.Element {
  const limWood = material("limWood");
  const railHeight = 0.42;
  const post = 0.07;
  const gap = 0.6;
  const y = baseY + railHeight;

  const sides: { from: [number, number]; to: [number, number] }[] = [
    { from: [-half, -half], to: [half, -half] },
    { from: [half, -half], to: [half, half] },
    { from: [half, half], to: [-half, half] },
    { from: [-half, half], to: [-half, -half] },
  ];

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
          <mesh
            key={`${index}-${segmentIndex}`}
            position={alongX ? [midX + segment.offset, y, midZ] : [midX, y, midZ + segment.offset]}
            material={limWood}
            castShadow
          >
            <boxGeometry
              args={alongX ? [segment.size, post, post] : [post, post, segment.size]}
            />
          </mesh>
        ));
      })}
      {[
        [-half, -half],
        [half, -half],
        [half, half],
        [-half, half],
        [0, -half],
        [half, 0],
        [0, half],
        [-half, 0],
      ].map(([x, z]) => (
        <mesh key={`post-${x}-${z}`} position={[x, baseY + railHeight / 2, z]} material={limWood} castShadow>
          <boxGeometry args={[post * 1.2, railHeight, post * 1.2]} />
        </mesh>
      ))}
    </group>
  );
}

export function Walls(): JSX.Element {
  const spec = useMemo(() => pavilionSpec(getBuilding()), []);
  const building = getBuilding();
  const half = p(building, "pavilion.side") / 2;
  const floorHalf = p(building, "floor.side") / 2;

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
      <Railing half={floorHalf - 0.08} baseY={spec.baseY} />
    </group>
  );
}
