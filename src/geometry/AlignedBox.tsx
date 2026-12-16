"use client";

import { useEffect, useMemo, type JSX } from "react";
import * as THREE from "three";
import type { ThreeElements } from "@react-three/fiber";
import { alignBoxUV, type UVAxis } from "./uv";

type AlignedBoxProps = Omit<
  ThreeElements["mesh"],
  "geometry" | "children" | "args"
> & {
  size: [number, number, number];
  /** Force the grain's long axis (the square floor deck forces X). */
  forceLongAxis?: UVAxis;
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
  ...rest
}: AlignedBoxProps): JSX.Element {
  const [width, height, depth] = size;
  const geometry = useMemo(
    () =>
      alignBoxUV(
        new THREE.BoxGeometry(width, height, depth),
        undefined,
        forceLongAxis,
      ),
    [width, height, depth, forceLongAxis],
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return <mesh {...rest} geometry={geometry} />;
}
