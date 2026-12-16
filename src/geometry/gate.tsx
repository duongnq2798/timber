"use client";

import type {} from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material, stoneWithoutMoss } from "./materials";
import { AlignedBox } from "./AlignedBox";
import { alignLatheUV, alignPlanarUV } from "./uv";
import { derived } from "./derived";
import { POND_COPING_OVERHANG } from "./dimensions";

/**
 * Residual angle (radians) between an open leaf and the fully-open line along
 * the walkway: each leaf is swung ~165° from closed, not 15°. The leaf points
 * outward along the walkway and slightly away from the bank face.
 */
export const GATE_RESIDUAL_ANGLE = Math.PI / 12;
/** Clearance between the stone posts and the pond coping outer edge (metres). */
export const GATE_POST_CLEARANCE = 0.03;

export type GateLeaf = {
  sign: 1 | -1;
  /** Hinge position on the stone post. */
  hinge: [number, number, number];
  rotationY: number;
  width: number;
  height: number;
  thickness: number;
  /** World-space bounds of the open leaf. */
  min: [number, number, number];
  max: [number, number, number];
};

export type GatePost = {
  sign: 1 | -1;
  position: [number, number, number];
  size: [number, number, number];
  finialBaseY: number;
  finialHeight: number;
  finialRadius: number;
};

export type GateSpec = {
  width: number;
  height: number;
  leafCount: number;
  leafWidth: number;
  leafHeight: number;
  /** Walkway ground level the posts and leaves stand on (bank-top datum). */
  groundY: number;
  /** Threshold datum of the gate; equal to the stair foot (`steps.startY`). */
  thresholdY: number;
  stairStartZ: number;
  /** Z of the stone posts, just outside the pond coping on the walkway. */
  postZ: number;
  hingeZ: number;
  /** Residual angle from the fully-open line (see GATE_RESIDUAL_ANGLE). */
  residualAngle: number;
  posts: GatePost[];
  leaves: GateLeaf[];
  /** Highest point of the posts + finials / leaves. */
  topY: number;
};

function leafBounds(
  hinge: [number, number, number],
  rotationY: number,
  width: number,
  height: number,
  thickness: number,
): { min: [number, number, number]; max: [number, number, number] } {
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  for (const x of [0, width]) {
    for (const y of [0, height]) {
      for (const z of [-thickness / 2, thickness / 2]) {
        // Three.js Y rotation: x' = x cos + z sin, z' = -x sin + z cos.
        xs.push(hinge[0] + x * cos + z * sin);
        ys.push(hinge[1] + y);
        zs.push(hinge[2] - x * sin + z * cos);
      }
    }
  }
  return {
    min: [Math.min(...xs), Math.min(...ys), Math.min(...zs)],
    max: [Math.max(...xs), Math.max(...ys), Math.max(...zs)],
  };
}

/**
 * Pure layout for the two-leaf carved wooden gate at the stair foot.
 *
 * The gate stands on the walkway at the outer bank face, clear of the pond:
 * the stone posts sit `GATE_POST_CLEARANCE` outside the coping outer edge and
 * the open leaves swing back along the walkway in front of the railing, so
 * nothing intersects the coping, railing, bank or steps, and the leaves are
 * not hidden behind the railing panels. The gate threshold is the bank-top
 * datum (`derived.bankHeight`), the same level the first stair step rises
 * from, so there is no vertical drop between the gate and the stair foot.
 */
export function gateSpec(b: Building): GateSpec {
  const d = derived(b);
  const width = p(b, "gate.width");
  const height = p(b, "gate.height");
  const leafCount = Math.round(p(b, "gate.leafCount"));
  const postSize = width * 0.13;
  const gap = width * 0.014;
  const stairStartZ = d.stairStartZ;
  // Just outside the pond coping outer edge (z = -(pondHalf + overhang)).
  const copingOuterZ = -(d.pondHalf + POND_COPING_OVERHANG);
  const postZ = copingOuterZ - GATE_POST_CLEARANCE - postSize / 2;
  const hingeZ = postZ;
  const groundY = d.bankHeight;
  const leafWidth = (width - gap * 2) / leafCount;
  const leafHeight = height;
  const thickness = width * 0.035;
  const postHeight = height * 0.88;
  const finialHeight = height * 0.14;
  const finialRadius = postSize * 0.5;

  const signs: (1 | -1)[] = leafCount === 2 ? [1, -1] : [1];
  const posts: GatePost[] = signs.map((sign) => ({
    sign,
    position: [
      sign * (width / 2),
      groundY + postHeight / 2,
      postZ,
    ],
    size: [postSize, postHeight, postSize],
    finialBaseY: groundY + postHeight,
    finialHeight,
    finialRadius,
  }));
  const leaves: GateLeaf[] = signs.map((sign) => {
    const hinge: [number, number, number] = [
      sign * (width / 2),
      groundY,
      hingeZ,
    ];
    const rotationY =
      sign > 0 ? GATE_RESIDUAL_ANGLE : Math.PI - GATE_RESIDUAL_ANGLE;
    return {
      sign,
      hinge,
      rotationY,
      width: leafWidth,
      height: leafHeight,
      thickness,
      ...leafBounds(hinge, rotationY, leafWidth, leafHeight, thickness),
    };
  });
  const topY = Math.max(
    groundY + leafHeight,
    groundY + postHeight + finialHeight,
  );

  return {
    width,
    height,
    leafCount,
    leafWidth,
    leafHeight,
    groundY,
    thresholdY: groundY,
    stairStartZ,
    postZ,
    hingeZ,
    residualAngle: GATE_RESIDUAL_ANGLE,
    posts,
    leaves,
    topY,
  };
}

/** Build the arched carved leaf profile in local (x from hinge, y up). */
function buildLeafGeometry(spec: GateSpec): THREE.ExtrudeGeometry {
  const w = spec.leafWidth;
  const h = spec.leafHeight;
  const shoulderY = h - w / 2;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(w, 0);
  shape.lineTo(w, shoulderY);
  shape.absarc(w / 2, shoulderY, w / 2, 0, Math.PI, false);
  shape.lineTo(0, 0);
  shape.closePath();

  // Openwork upper panel: three tall carved slots through the wood.
  const slotY = h * 0.68;
  const slotH = h * 0.11;
  const slotW = w * 0.075;
  for (const cx of [w * 0.28, w * 0.5, w * 0.72]) {
    const hole = new THREE.Path();
    hole.absellipse(cx, slotY, slotW, slotH, 0, Math.PI * 2, true, 0);
    shape.holes.push(hole);
  }

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: spec.leaves[0]?.thickness ?? 0.05,
    bevelEnabled: false,
    curveSegments: 10,
    steps: 1,
  });
  geometry.translate(0, 0, -(spec.leaves[0]?.thickness ?? 0.05) / 2);
  return alignPlanarUV(geometry);
}

function buildFinialGeometry(radius: number, height: number): THREE.LatheGeometry {
  const profile: [number, number][] = [
    [0.55, 0],
    [0.85, 0.12],
    [1, 0.3],
    [0.85, 0.56],
    [0.52, 0.78],
    [0.2, 0.92],
    [0, 1],
  ];
  const points = profile.map(
    ([r, y]) => new THREE.Vector2(r * radius, y * height),
  );
  const geometry = new THREE.LatheGeometry(points, 12);
  return alignLatheUV(geometry, radius, height);
}

/**
 * The two-leaf carved wooden gate at the stair foot: dark red-brown arched
 * leaves shown open on two stone posts with lotus-bud finials.
 */
export function Gate() {
  const spec = useMemo(() => gateSpec(getBuilding()), []);
  const leafGeometry = useMemo(() => buildLeafGeometry(spec), [spec]);
  const finialGeometry = useMemo(
    () =>
      buildFinialGeometry(
        spec.posts[0]?.finialRadius ?? 0.08,
        spec.posts[0]?.finialHeight ?? 0.2,
      ),
    [spec],
  );
  const gateWood = material("gateWood");
  const stone = stoneWithoutMoss();

  useEffect(() => {
    return () => {
      leafGeometry.dispose();
      finialGeometry.dispose();
    };
  }, [leafGeometry, finialGeometry]);

  return (
    <group name="gate">
      {spec.posts.map((post) => (
        <group key={`post-${post.sign}`}>
          <AlignedBox
            position={post.position}
            material={stone}
            mode="face"
            castShadow
            receiveShadow
            size={post.size}
          />
          <mesh
            geometry={finialGeometry}
            material={stone}
            position={[
              post.position[0],
              post.finialBaseY,
              post.position[2],
            ]}
            castShadow
          />
        </group>
      ))}
      {spec.leaves.map((leaf) => (
        <group
          key={`leaf-${leaf.sign}`}
          position={leaf.hinge}
          rotation={[0, leaf.rotationY, 0]}
        >
          <mesh
            geometry={leafGeometry}
            material={gateWood}
            castShadow
            receiveShadow
          />
          {/* Carved lower panel battens, slightly proud on both faces. */}
          {[0.08, 0.42].map((fraction) => (
            <mesh
              key={`batten-${fraction}`}
              material={gateWood}
              position={[leaf.width / 2, leaf.height * fraction, 0]}
              castShadow
            >
              <boxGeometry
                args={[
                  leaf.width * 0.82,
                  leaf.height * 0.035,
                  leaf.thickness * 1.2,
                ]}
              />
            </mesh>
          ))}
          {/* Raised lower-panel frame. */}
          <mesh
            material={gateWood}
            position={[leaf.width / 2, leaf.height * 0.25, 0]}
            castShadow
          >
            <boxGeometry
              args={[
                leaf.width * 0.62,
                leaf.height * 0.22,
                leaf.thickness * 1.1,
              ]}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

