"use client";

import type {} from "@react-three/fiber";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { material } from "./materials";
import { AlignedBox } from "./AlignedBox";
import { derived } from "./derived";

export type FloorSegment = {
  position: [number, number, number];
  size: [number, number, number];
};

export type FloorSpec = {
  side: number;
  topY: number;
  /** Thickness of the plank deck. */
  thickness: number;
  beamWidth: number;
  beamHeight: number;
  /** Underside of the deck; the beam grid's top plane (meets the pillar top). */
  beamTopY: number;
  /** Underside of the frame beams, which lock around the pillar head. */
  beamBottomY: number;
  /** Offset of each tie beam from the centreline, forming the "#" grid. */
  gridOffset: number;
  postSize: number;
  postDrop: number;
  /** Bottom of the hanging posts and the lower tie ring. */
  postBottomY: number;
  ringBeamWidth: number;
  ringBeamHeight: number;
  /** Underside of the lower tie ring, which the hanging posts tie into. */
  ringUndersideY: number;
};

export function floorSpec(b: Building): FloorSpec {
  const d = derived(b);
  const beamWidth = p(b, "floor.beamWidth");
  const beamHeight = p(b, "floor.beamHeight");
  const gridOffset = p(b, "floor.gridOffset");
  const postSize = p(b, "floor.postSize");
  const postDrop = p(b, "floor.postDrop");
  const ringBeamWidth = p(b, "floor.ringBeamWidth");
  const ringBeamHeight = p(b, "floor.ringBeamHeight");
  const postBottomY = d.floorFrameBeamBottomY - postDrop;
  return {
    side: d.floorSide,
    topY: d.floorTopY,
    thickness: d.floorDeckThickness,
    beamWidth,
    beamHeight,
    beamTopY: d.floorFrameBeamTopY,
    beamBottomY: d.floorFrameBeamBottomY,
    gridOffset,
    postSize,
    postDrop,
    postBottomY,
    ringBeamWidth,
    ringBeamHeight,
    ringUndersideY: postBottomY,
  };
}

export type FloorFrameLayout = {
  spec: FloorSpec;
  deck: FloorSegment;
  /** Perimeter frame beams plus the "#" tie-beam grid over the pillar. */
  beams: FloorSegment[];
  joists: FloorSegment[];
  /** Short vertical posts hanging from the outer edge at corners and mid-sides. */
  posts: FloorSegment[];
  /** Lower beam ring tying the hanging posts together. */
  ring: FloorSegment[];
};

/**
 * Pure layout for the floor frame. The plank deck sits directly on the pillar
 * head (deck underside = pillar top). Its timber frame carries the floor:
 * perimeter beams and a "#" grid of tie beams that lock around the pillar head
 * (beam top at the deck underside, beam bottom below the pillar top), plus a
 * hanging box frame of eight short posts at the corners and mid-sides tied by
 * a lower ring beam.
 */
export function floorFrameLayout(b: Building): FloorFrameLayout {
  const spec = floorSpec(b);
  const {
    side,
    topY,
    thickness,
    beamWidth,
    beamHeight,
    beamTopY,
    beamBottomY,
    gridOffset,
    postSize,
    postDrop,
    postBottomY,
    ringBeamWidth,
    ringBeamHeight,
  } = spec;
  const half = side / 2;
  const beamY = beamTopY - beamHeight / 2;
  const gridLength = side - 2 * beamWidth;

  const beams: FloorSegment[] = [
    { position: [0, beamY, half - beamWidth / 2], size: [side, beamHeight, beamWidth] },
    { position: [0, beamY, -half + beamWidth / 2], size: [side, beamHeight, beamWidth] },
    { position: [half - beamWidth / 2, beamY, 0], size: [beamWidth, beamHeight, side] },
    { position: [-half + beamWidth / 2, beamY, 0], size: [beamWidth, beamHeight, side] },
    // "#" tie-beam grid crossing over and locking around the pillar head;
    // the beams are let into the stone pillar head, as in the reference.
    { position: [0, beamY, gridOffset], size: [gridLength, beamHeight, beamWidth] },
    { position: [0, beamY, -gridOffset], size: [gridLength, beamHeight, beamWidth] },
    { position: [gridOffset, beamY, 0], size: [beamWidth, beamHeight, gridLength] },
    { position: [-gridOffset, beamY, 0], size: [beamWidth, beamHeight, gridLength] },
  ];

  // Closely spaced joists under the deck, visible between the frame beams.
  const joistCount = 7;
  const joistY = topY - thickness - 0.06;
  const joists = Array.from({ length: joistCount }, (_, index) => {
    const z = -half + ((index + 0.5) * side) / joistCount;
    return { position: [0, joistY, z] as [number, number, number], size: [side, 0.1, 0.06] as [number, number, number] };
  }).filter(
    // Skip joists that would sit inside the x-direction tie beams.
    ({ position: [, , z] }) => Math.abs(Math.abs(z) - gridOffset) >= beamWidth / 2,
  );

  // Eight hanging posts at the outer edge: four corners and four mid-sides.
  const postEdge = half - postSize / 2;
  const postY = beamBottomY - postDrop / 2;
  const postPositions: [number, number][] = [];
  for (const x of [-postEdge, 0, postEdge]) {
    for (const z of [-postEdge, 0, postEdge]) {
      if (x !== 0 || z !== 0) {
        postPositions.push([x, z]);
      }
    }
  }
  const posts = postPositions.map(([x, z]) => ({
    position: [x, postY, z] as [number, number, number],
    size: [postSize, postDrop, postSize] as [number, number, number],
  }));

  // Lower ring beam tying the posts near their feet. It runs on the post
  // centreline and stops at each post face, so the joints are clean mitres
  // rather than overlapping coplanar faces.
  const ringY = postBottomY + ringBeamHeight / 2;
  const ringSpan = postEdge - postSize;
  const ringMid = postEdge / 2;
  const ring: FloorSegment[] = [];
  for (const sign of [-1, 1]) {
    for (const sideSign of [-1, 1]) {
      ring.push({
        position: [sideSign * ringMid, ringY, sign * postEdge],
        size: [ringSpan, ringBeamHeight, ringBeamWidth],
      });
      ring.push({
        position: [sign * postEdge, ringY, sideSign * ringMid],
        size: [ringBeamWidth, ringBeamHeight, ringSpan],
      });
    }
  }

  return {
    spec,
    deck: { position: [0, topY - thickness / 2, 0], size: [side, thickness, side] },
    beams,
    joists,
    posts,
    ring,
  };
}

export function FloorFrame() {
  const layout = floorFrameLayout(getBuilding());
  const { deck, beams, joists, posts, ring } = layout;
  const limWood = material("limWood");

  return (
    <group name="floorFrame">
      {/* The deck is its own assembly step, so V5c needs a live handle on it:
          noMerge keeps mergeStaticSubtree from baking it away and losing the
          userData tag. The square deck forces its grain along X. */}
      <AlignedBox
        size={deck.size}
        forceLongAxis={0}
        position={deck.position}
        material={limWood}
        userData={{ assembly: { stage: "floor" }, noMerge: true }}
        castShadow
        receiveShadow
      />
      {beams.map(({ position, size }) => (
        <AlignedBox
          key={position.join(",")}
          size={size}
          position={position}
          material={limWood}
          castShadow
          receiveShadow
        />
      ))}
      {joists.map(({ position, size }) => (
        <AlignedBox
          key={`joist-${position[2]}`}
          size={size}
          position={position}
          material={limWood}
          castShadow
          receiveShadow
        />
      ))}
      {posts.map(({ position, size }) => (
        <AlignedBox
          key={`post-${position[0]}-${position[2]}`}
          size={size}
          position={position}
          material={limWood}
          castShadow
          receiveShadow
        />
      ))}
      {ring.map(({ position, size }) => (
        <AlignedBox
          key={`ring-${position[0]}-${position[2]}`}
          size={size}
          position={position}
          material={limWood}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  );
}
