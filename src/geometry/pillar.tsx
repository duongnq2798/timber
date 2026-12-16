"use client";

import { useEffect, useMemo, type JSX } from "react";
import type {} from "@react-three/fiber";
import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material } from "./materials";
import { floorSpec } from "./floor";
import { scaleCylinderUV } from "./uv";

export type Vec3 = [number, number, number];

export type PillarSpec = {
  radius: number;
  /** Cited shaft height above the water surface (`pillar.height`). */
  height: number;
  /** Derived capital height: fills the shaft top up to the floor-frame underside. */
  capitalHeight: number;
  /** Shaft top + capital = the floor-frame underside the pillar carries. */
  topY: number;
  blocks: { y0: number; y1: number }[];
};

export function pillarSpec(b: Building): PillarSpec {
  const height = p(b, "pillar.height");
  const blockCount = Math.round(p(b, "pillar.blocks"));
  const blocks = Array.from({ length: blockCount }, (_, index) => ({
    y0: (height * index) / blockCount,
    y1: (height * (index + 1)) / blockCount,
  }));
  // The capital is derived from the data: whatever the floor zone leaves
  // between the cited shaft top and the underside of the floor frame.
  const capitalHeight = floorSpec(b).undersideY - height;
  return {
    radius: p(b, "pillar.diameter") / 2,
    height,
    capitalHeight,
    topY: height + capitalHeight,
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
  const { radius, height, blocks } = spec;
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
    y: blocks[0]?.y1 ?? 0,
  });
  // A moulded plinth at the waterline and a capital that reaches the floor
  // frame's underside, so the stone pillar carries the floor with no gap.
  list.push({
    key: "plinth",
    args: [radius * 1.16, radius * 1.2, 0.24, 32],
    y: 0.12,
  });
  if (spec.capitalHeight > 0) {
    list.push({
      key: "capital",
      args: [radius * 1.14, radius * 1.06, spec.capitalHeight, 32],
      y: height + spec.capitalHeight / 2,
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
