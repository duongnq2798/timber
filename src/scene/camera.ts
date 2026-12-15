import * as THREE from "three";
import { buildingBounds } from "@/geometry/extents";

export type Vec3 = [number, number, number];

/** Vertical field of view shared by every framing. */
export const FRAME_FOV = 42;

/**
 * Fit the building's bounding box into NDC ±`FRAME_MARGIN`, leaving roughly
 * 8% of the frame as breathing room on the tightest axis.
 */
export const FRAME_MARGIN = 0.92;

/**
 * Direction from the target to the camera: a three-quarter view from the
 * stair side (-z), so the stairs face the viewer and the đầu đao read against
 * the sky.
 */
export const VIEW_DIRECTION: Vec3 = [1, 0.55, -1];

export type Framing = {
  position: Vec3;
  target: Vec3;
  fov: number;
};

function boxCorners(box: THREE.Box3): THREE.Vector3[] {
  const { min, max } = box;
  const corners: THREE.Vector3[] = [];
  for (const x of [min.x, max.x]) {
    for (const y of [min.y, max.y]) {
      for (const z of [min.z, max.z]) {
        corners.push(new THREE.Vector3(x, y, z));
      }
    }
  }
  return corners;
}

/**
 * A camera placement that frames the full building for a given viewport
 * aspect, including the đầu đao tips and, when exploded, the raised roof.
 *
 * The camera sits along `VIEW_DIRECTION` from the box centre. Its distance is
 * the smallest one that keeps every box corner within NDC ±`FRAME_MARGIN` on
 * both axes, so a tall exploded stack and a wide portrait view both fit.
 */
export function frameFor(aspect: number, exploded: boolean): Framing {
  const box = buildingBounds(exploded);
  const target = box.getCenter(new THREE.Vector3());

  const dir = new THREE.Vector3(...VIEW_DIRECTION).normalize();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(worldUp, dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right).normalize();

  const tanV = Math.tan(THREE.MathUtils.degToRad(FRAME_FOV / 2));
  const tanH = tanV * Math.max(aspect, 1e-3);

  let distance = 0;
  for (const corner of boxCorners(box)) {
    const rel = corner.sub(target);
    const along = rel.dot(dir);
    const needX = Math.abs(rel.dot(right)) / (FRAME_MARGIN * tanH);
    const needY = Math.abs(rel.dot(up)) / (FRAME_MARGIN * tanV);
    distance = Math.max(distance, along + Math.max(needX, needY));
  }

  const position = target.clone().addScaledVector(dir, distance);
  return {
    position: [position.x, position.y, position.z],
    target: [target.x, target.y, target.z],
    fov: FRAME_FOV,
  };
}
