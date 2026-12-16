"use client";

import type {} from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material } from "./materials";
import { floorSpec } from "./floor";
import { derived } from "./derived";
import { AlignedBox } from "./AlignedBox";
import type { Vec3 } from "./pillar";

export type { Vec3 } from "./pillar";

export type StrutMember = {
  /** Seated foot centre, inside the pillar surface by the seat depth. */
  root: Vec3;
  /** Top centre, at the floor-frame underside. */
  tip: Vec3;
  center: Vec3;
  length: number;
  /** Unit vector from the seated foot to the tip. */
  direction: Vec3;
  /** Square section side (metres). */
  section: number;
};

export type TieMember = {
  /** Inner end centre, seated into the pillar face. */
  from: Vec3;
  /** Outer end centre, under the outer floor frame. */
  to: Vec3;
  center: Vec3;
  length: number;
  /** Y rotation aligning local +X with the radial direction. */
  rotationY: number;
  width: number;
  height: number;
};

export type StrutsSpec = {
  /** Contact points on the pillar surface. */
  roots: Vec3[];
  /** Contact points at the floor-frame underside. */
  tips: Vec3[];
  /** Eight straight diagonal struts with a square timber section. */
  members: StrutMember[];
  /** Eight horizontal tie beams tying the pillar to the floor frame. */
  ties: TieMember[];
  rootRadius: number;
  rootY: number;
  tipY: number;
  /** Square section side of the struts and ties (metres). */
  section: number;
  seatDepth: number;
};

type StrutPair = { member: StrutMember; tie: TieMember };

/**
 * Build one diagonal strut and its horizontal tie from a contact root on the
 * pillar surface and a contact tip at the floor-frame underside.
 */
function buildStrutPair(
  root: Vec3,
  tip: Vec3,
  section: number,
  seatDepth: number,
): StrutPair {
  // Seat the foot slightly inside the stone so the end face bears on the
  // pillar surface instead of hanging off it.
  const radial = new THREE.Vector3(root[0], 0, root[2]).normalize();
  const seatedRoot: Vec3 = [
    root[0] - radial.x * seatDepth,
    root[1],
    root[2] - radial.z * seatDepth,
  ];
  const direction = new THREE.Vector3(
    tip[0] - seatedRoot[0],
    tip[1] - seatedRoot[1],
    tip[2] - seatedRoot[2],
  );
  const length = direction.length();
  direction.normalize();
  const member: StrutMember = {
    root: seatedRoot,
    tip,
    center: [
      (seatedRoot[0] + tip[0]) / 2,
      (seatedRoot[1] + tip[1]) / 2,
      (seatedRoot[2] + tip[2]) / 2,
    ],
    length,
    direction: [direction.x, direction.y, direction.z],
    section,
  };

  // Horizontal tie beam under the floor frame: its top face is flush with the
  // frame underside, its inner end seats into the pillar face and its outer
  // end lands under the frame edge, forming a triangle with the strut.
  const dirXZ = new THREE.Vector3(tip[0], 0, tip[2]).normalize();
  const outerR = Math.hypot(tip[0], tip[2]);
  const innerR = Math.hypot(seatedRoot[0], seatedRoot[2]);
  const midR = (outerR + innerR) / 2;
  const tieY = tip[1] - section / 2;
  const tie: TieMember = {
    from: [dirXZ.x * innerR, tieY, dirXZ.z * innerR],
    to: [dirXZ.x * outerR, tieY, dirXZ.z * outerR],
    center: [dirXZ.x * midR, tieY, dirXZ.z * midR],
    length: outerR - innerR,
    rotationY: Math.atan2(-dirXZ.z, dirXZ.x),
    width: section,
    height: section,
  };
  return { member, tie };
}

export function strutsSpec(b: Building): StrutsSpec {
  const d = derived(b);
  const count = Math.round(p(b, "struts.count"));
  const radius = p(b, "struts.radius");
  const seatDepth = p(b, "struts.seatDepth");
  const floor = floorSpec(b);
  // Tips meet the outer frame (hanging posts / perimeter beam ends) at the
  // floor-frame underside; roots stay on the pillar surface at diameter / 2.
  const tipY = d.strutTipY;
  const frameEdge = floor.side / 2 - floor.postSize / 2;
  const rootRadius = d.strutRootRadius;
  const rootY = d.strutRootY;
  const section = 2 * radius;

  const roots: Vec3[] = [];
  const tips: Vec3[] = [];
  const members: StrutMember[] = [];
  const ties: TieMember[] = [];

  for (let index = 0; index < count; index += 1) {
    const angle = (index * 2 * Math.PI) / count;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const root: Vec3 = [rootRadius * cos, rootY, rootRadius * sin];
    // Snap the tips to the outer frame: corners and mid-sides.
    const tip: Vec3 = [
      frameEdge * Math.round(cos),
      tipY,
      frameEdge * Math.round(sin),
    ];
    roots.push(root);
    tips.push(tip);
    const pair = buildStrutPair(root, tip, section, seatDepth);
    members.push(pair.member);
    ties.push(pair.tie);
  }

  return {
    roots,
    tips,
    members,
    ties,
    rootRadius,
    rootY,
    tipY,
    section,
    seatDepth,
  };
}

/** Euler rotation that aligns a box's local +Y with `direction`. */
function strutRotation(direction: Vec3): [number, number, number] {
  const quaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(direction[0], direction[1], direction[2]),
  );
  const euler = new THREE.Euler().setFromQuaternion(quaternion);
  return [euler.x, euler.y, euler.z];
}

export function Struts() {
  const { members, ties } = useMemo(() => strutsSpec(getBuilding()), []);
  const rotations = useMemo(
    () => members.map((member) => strutRotation(member.direction)),
    [members],
  );
  const limWood = material("limWood");

  return (
    <group name="struts">
      {members.map((member, index) => (
        <AlignedBox
          key={`strut-${index}`}
          position={member.center}
          rotation={rotations[index]}
          material={limWood}
          castShadow
          receiveShadow
          size={[member.section, member.length, member.section]}
        />
      ))}
      {ties.map((tie, index) => (
        <AlignedBox
          key={`tie-${index}`}
          position={tie.center}
          rotation={[0, tie.rotationY, 0]}
          material={limWood}
          castShadow
          receiveShadow
          size={[tie.length, tie.height, tie.width]}
        />
      ))}
    </group>
  );
}
