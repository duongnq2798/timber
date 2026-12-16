"use client";

import { useEffect, useMemo, type JSX } from "react";
import type {} from "@react-three/fiber";
import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material } from "./materials";
import { derived } from "./derived";
import { scaleCylinderUV } from "./uv";

export type Vec3 = [number, number, number];

export type PillarSpec = {
  radius: number;
  /** Cited shaft height above the water surface (`pillar.height`). */
  height: number;
  /** Shaft base at the waterline. */
  baseY: number;
  /** Shaft top = the floor-frame underside the pillar carries. */
  topY: number;
  /** Estimated plinth and capital mouldings (kept within Ø 1.30 m). */
  plinthHeight: number;
  plinthProjection: number;
  capitalHeight: number;
  capitalProjection: number;
  blocks: { y0: number; y1: number }[];
};

export function pillarSpec(b: Building): PillarSpec {
  const d = derived(b);
  const shaftHeight = p(b, "pillar.height");
  const blockCount = Math.round(p(b, "pillar.blocks"));
  const blocks = Array.from({ length: blockCount }, (_, index) => ({
    y0: d.pillarBaseY + (shaftHeight * index) / blockCount,
    y1: d.pillarBaseY + (shaftHeight * (index + 1)) / blockCount,
  }));
  return {
    radius: d.pillarRadius,
    height: shaftHeight,
    baseY: d.pillarBaseY,
    topY: d.pillarTopY,
    plinthHeight: p(b, "pillar.plinthHeight"),
    plinthProjection: p(b, "pillar.plinthProjection"),
    capitalHeight: p(b, "pillar.capitalHeight"),
    capitalProjection: p(b, "pillar.capitalProjection"),
    blocks,
  };
}

export type PillarMesh = {
  key: string;
  geometry: THREE.CylinderGeometry;
};

/**
 * Build the pillar's cylinder geometries in pillar part-local coordinates:
 * each mesh is translated to its height inside the pillar (base at y = 0) so
 * the stone shader can evaluate the moss band from `transformed` alone. This
 * survives `mergeStaticSubtree` (which normalises by the part-group inverse)
 * and the explode offset (which moves the outer group, not local geometry).
 */
export function buildPillarMeshes(spec: PillarSpec): PillarMesh[] {
  const {
    radius,
    baseY,
    topY,
    plinthHeight,
    plinthProjection,
    capitalHeight,
    capitalProjection,
    blocks,
  } = spec;
  const list: { key: string; args: [number, number, number, number]; y: number }[] = [];
  blocks.forEach((block, index) => {
    list.push({
      key: `block-${index}`,
      args: [radius, radius, block.y1 - block.y0, 32],
      y: (block.y0 + block.y1) / 2,
    });
  });
  // A shallow collar marks the joint between the two stone blocks.
  list.push({
    key: "collar",
    args: [radius * 1.03, radius * 1.03, 0.04, 32],
    y: blocks[0]?.y1 ?? baseY,
  });
  // A moulded plinth at the waterline, kept within the Ø 1.30 m chamfer.
  list.push({
    key: "plinth",
    args: [radius, radius + plinthProjection, plinthHeight, 32],
    y: baseY + plinthHeight / 2,
  });
  // A capital inside the frame-beam zone (3.76–4.0 m), flaring to Ø ≤ 1.30 m
  // and flush with the floor-frame underside.
  if (capitalHeight > 0) {
    list.push({
      key: "capital",
      args: [radius + capitalProjection, radius, capitalHeight, 32],
      y: topY - capitalHeight / 2,
    });
  }
  return list.map(({ key, args, y }) => {
    const geometry = new THREE.CylinderGeometry(
      args[0],
      args[1],
      args[2],
      args[3],
    );
    geometry.translate(0, y, 0);
    scaleCylinderUV(geometry, Math.max(args[0], args[1]), args[2]);
    return { key, geometry };
  });
}

/**
 * The stone pillar. Each mesh's geometry is baked into the pillar part's
 * object space (base at y = 0, no mesh offsets) so the stone shader can
 * evaluate the moss band from local position: it stays at the pillar foot when
 * the part is lifted in "Tách kết cấu", and never slides with world height.
 */
export function Pillar(): JSX.Element {
  const spec = useMemo(() => pillarSpec(getBuilding()), []);
  const stone = material("stone");
  const meshes = useMemo<PillarMesh[]>(() => buildPillarMeshes(spec), [spec]);

  useEffect(() => {
    return () => {
      meshes.forEach(({ geometry }) => geometry.dispose());
    };
  }, [meshes]);

  return (
    <group name="pillar">
      {meshes.map(({ key, geometry }) => (
        <mesh
          key={key}
          geometry={geometry}
          material={stone}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  );
}
