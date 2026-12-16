"use client";

import { useEffect, useMemo, type JSX } from "react";
import * as THREE from "three";
import type { ThreeElements } from "@react-three/fiber";
import { alignBoxFacesUV, alignBoxUV, type UVAxis } from "./uv";

type AlignedBoxProps = Omit<
  ThreeElements["mesh"],
  "geometry" | "children" | "args"
> & {
  size: [number, number, number];
  /** Force the grain's long axis (the square floor deck forces X). */
  forceLongAxis?: UVAxis;
  /**
   * "grain" (default) runs V along the member's long axis for lim wood;
   * "face" keeps V vertical on side walls for stone/plaster/brick maps.
   */
  mode?: "grain" | "face";
};

/**
 * A box whose UVs are aligned so the lim-wood grain runs along its long axis
 * (material-spec.json → uvRules.beamsAndFloorFrame). Used for every box in
 * the scene — beams, slats, rails, posts, rafters, fascia and stone/plaster
 * blocks alike — so texture scale stays physical in metres.
 */
export function AlignedBox({
  size,
  forceLongAxis,
  mode = "grain",
  ...rest
}: AlignedBoxProps): JSX.Element {
  const [width, height, depth] = size;
  const geometry = useMemo(() => {
    const box = new THREE.BoxGeometry(width, height, depth);
    return mode === "face"
      ? alignBoxFacesUV(box)
      : alignBoxUV(box, undefined, forceLongAxis);
  }, [width, height, depth, forceLongAxis, mode]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return <mesh {...rest} geometry={geometry} />;
}
