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
  tubeRadius: number;
  seatDepth: number;
  bowOut: number;
  bowRise: number;
};

export function strutsSpec(b: Building): StrutsSpec {
  const count = Math.round(p(b, "struts.count"));
  const radius = p(b, "pillar.diameter") / 2;
  const rootY = p(b, "pillar.height") - p(b, "struts.rootDrop");
  const tubeRadius = p(b, "struts.radius");
  const seatDepth = p(b, "struts.seatDepth");
  const bowOut = p(b, "struts.bowOut");
  const bowRise = p(b, "struts.bowRise");
  const floor = floorSpec(b);
  // The strut tips seat into the hanging outer frame (posts and lower ring),
  // just inside its underside.
  const tipY = floor.ringUndersideY + seatDepth;
  const frameEdge = floor.side / 2 - floor.postSize / 2;
  // The feet sit slightly inside the pillar face so the timber is seated in
  // the stone rather than tangent to it.
  const rootRadius = radius - seatDepth;

  const roots: Vec3[] = [];
  const tips: Vec3[] = [];
  for (let index = 0; index < count; index += 1) {
    const angle = (index * 2 * Math.PI) / count;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    roots.push([rootRadius * cos, rootY, rootRadius * sin]);
    // Snap the tips to the outer frame: corners and mid-sides.
    tips.push([
      frameEdge * Math.round(cos),
      tipY,
      frameEdge * Math.round(sin),
    ]);
  }
  return { roots, tips, tubeRadius, seatDepth, bowOut, bowRise };
}

export function Struts() {
  const { roots, tips, tubeRadius, bowOut, bowRise } = useMemo(
    () => strutsSpec(getBuilding()),
    [],
  );

  const geometries = useMemo(
    () =>
      roots.map((root, index) => {
        const tip = tips[index];
        const rootVec = new THREE.Vector3(root[0], root[1], root[2]);
        const tipVec = new THREE.Vector3(tip[0], tip[1], tip[2]);
        const mid = rootVec.clone().add(tipVec).multiplyScalar(0.5);
        const outward = new THREE.Vector3(mid.x, 0, mid.z);
        if (outward.lengthSq() < 1e-6) {
          outward.set(tip[0], 0, tip[2]);
        }
        outward.normalize().multiplyScalar(bowOut);
        const control = mid.clone().add(outward);
        control.y += bowRise;
        // Extend the curve one tube radius back along its tangent at the root
        // so the end cap is buried inside the stone, not tangent to it.
        const tangent = control.clone().sub(rootVec).normalize();
        const start = rootVec.clone().addScaledVector(tangent, -tubeRadius);
        const curve = new THREE.QuadraticBezierCurve3(start, control, tipVec);
        const tube = new THREE.TubeGeometry(curve, 24, tubeRadius, 8, false);
        // rough_wood's grain runs along V; swap the tube's U/V so the fibre
        // runs along the strut, and scale to metres (0.8 m per repeat).
        return alignTubeUV(tube, curve.getLength(), tubeRadius);
      }),
    [roots, tips, tubeRadius, bowOut, bowRise],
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
