"use client";

import type {} from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material } from "./materials";
import { floorSpec } from "./floor";
import { alignTubeUV } from "./uv";
import type { Vec3 } from "./pillar";

export type { Vec3 } from "./pillar";

export type StrutsSpec = {
  roots: Vec3[];
  tips: Vec3[];
};

export function strutsSpec(b: Building): StrutsSpec {
  const count = Math.round(p(b, "struts.count"));
  const radius = p(b, "pillar.diameter") / 2;
  const rootY = p(b, "pillar.height") - p(b, "struts.rootDrop");
  const half = p(b, "pavilion.side") / 2;
  const floor = floorSpec(b);
  const tipY = floor.topY - floor.thickness;

  const roots: Vec3[] = [];
  const tips: Vec3[] = [];
  for (let index = 0; index < count; index += 1) {
    const angle = (index * 2 * Math.PI) / count;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    roots.push([radius * cos, rootY, radius * sin]);
    // Snap the tips to the 3 m column grid: corners and mid-sides.
    tips.push([half * Math.round(cos), tipY, half * Math.round(sin)]);
  }
  return { roots, tips };
}

export function Struts() {
  const { roots, tips } = useMemo(() => strutsSpec(getBuilding()), []);

  const geometries = useMemo(
    () =>
      roots.map((root, index) => {
        const tip = tips[index];
        const mid = new THREE.Vector3(
          (root[0] + tip[0]) / 2,
          (root[1] + tip[1]) / 2,
          (root[2] + tip[2]) / 2,
        );
        const outward = new THREE.Vector3(mid.x, 0, mid.z);
        if (outward.lengthSq() < 1e-6) {
          outward.set(tip[0], 0, tip[2]);
        }
        outward.normalize().multiplyScalar(0.45);
        const control = mid.clone().add(outward);
        control.y += 0.15;
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(root[0], root[1], root[2]),
          control,
          new THREE.Vector3(tip[0], tip[1], tip[2]),
        );
        const tube = new THREE.TubeGeometry(curve, 24, 0.06, 8, false);
        // rough_wood's grain runs along V; swap the tube's U/V so the fibre
        // runs along the strut, and scale to metres (0.8 m per repeat).
        return alignTubeUV(tube, curve.getLength(), 0.06);
      }),
    [roots, tips],
  );

  const limWood = material("limWood");

  return (
    <group name="struts">
      {geometries.map((geometry) => (
        <mesh key={geometry.uuid} geometry={geometry} material={limWood} castShadow receiveShadow />
      ))}
    </group>
  );
}
