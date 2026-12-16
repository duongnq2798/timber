import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import { PARTS, type PartId } from "@/geometry/parts";
import { partBaseTops } from "@/geometry/extents";
import { roofSpec } from "@/geometry/roofCurve";

export type Vec3 = [number, number, number];

/** Vertical field of view shared by every framing. */
export const FRAME_FOV = 42;

/**
 * Horizontal breathing room used when the subject's width, not its height,
 * decides the distance. Mirrors the old whole-building fit guarantee.
 */
export const FRAME_MARGIN = 0.92;

/** Height of the pagoda subject as a fraction of the frame, in the hero shot. */
export const HERO_HEIGHT_FRACTION = 0.7;
/** The exploded stack is tall; fit it with a little more room. */
export const HERO_EXPLODED_FRACTION = 0.82;
/** Portrait leaves more headroom so the whole pagoda sits above the dock. */
export const PORTRAIT_HEIGHT_FRACTION = 0.34;
/** NDC x the pagoda centre sits at; 0 centres the pagoda (Option C). */
export const HERO_RIGHT_BIAS = 0;
/** How far the camera eye rises above the subject centre (metres). */
export const HERO_EYE_RISE = 1.65;
/**
 * Portrait look-at drop. Option C's bottom bar is slim and no panel opens by
 * default, so the pagoda stays vertically centred on a phone.
 */
export const PORTRAIT_TARGET_DROP = 0;

/**
 * Direction from the target to the camera in plan: a three-quarter view from
 * the stair side (-z) and the +x side, so the stairs face the viewer and the
 * đầu đao read against the sky.
 */
const VIEW_DIRECTION_XZ = new THREE.Vector2(1, -1).normalize();

export type Framing = {
  position: Vec3;
  target: Vec3;
  fov: number;
};

/**
 * The pagoda as the hero subject: the pavilion and its sweeping corners from
 * the waterline to the ridge ornament. The pond and the long stair are
 * deliberately outside this box, so they lead the eye in rather than shrinking
 * the building.
 */
export function subjectBounds(exploded: boolean): THREE.Box3 {
  const building = getBuilding();
  const roof = roofSpec(building);
  // The eave square plus the outward sweep of the đầu đao.
  const half = roof.eaveHalf + 0.75;
  let top = roof.ridgeY + roof.ornamentHeight;

  if (exploded) {
    const tops = partBaseTops();
    for (const id of Object.keys(tops) as PartId[]) {
      top = Math.max(top, tops[id] + PARTS[id].explodeOffset[1]);
    }
  }

  return new THREE.Box3(
    new THREE.Vector3(-half, 0, -half),
    new THREE.Vector3(half, top, half),
  );
}

export function boxCorners(box: THREE.Box3): THREE.Vector3[] {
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
 * A camera placement that makes the pagoda the hero for a given viewport
 * aspect.
 *
 * The camera sits on the stair side at three-quarters, at a low eye height,
 * and the distance is chosen so the pagoda fills `HERO_HEIGHT_FRACTION` of the
 * frame height (or fits fully when exploded). On a landscape frame the target
 * is pushed left so the pagoda lands on the right third and the stair leads in
 * from the lower left; on a portrait frame the pagoda is centred so it never
 * clips. The subject's corners always stay within NDC ±0.95 on both axes.
 */
export type FrameOptions = {
  /** Override the subject's target height fraction of the frame. */
  heightFraction?: number;
  /** Override the right-third bias (0 centres the subject). */
  rightBias?: number;
  /** Override the portrait look-at drop (0 keeps the subject centred). */
  portraitDrop?: number;
};

export function frameFor(
  aspect: number,
  exploded: boolean,
  options: FrameOptions = {},
): Framing {
  const box = subjectBounds(exploded);
  const center = box.getCenter(new THREE.Vector3());
  const height = box.max.y - box.min.y;
  const width = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);

  const tanV = Math.tan(THREE.MathUtils.degToRad(FRAME_FOV / 2));
  const safeAspect = Math.max(aspect, 1e-3);
  const tanH = tanV * safeAspect;

  const portrait = safeAspect < 1;
  const fraction =
    options.heightFraction ??
    (exploded
      ? HERO_EXPLODED_FRACTION
      : portrait
        ? PORTRAIT_HEIGHT_FRACTION
        : HERO_HEIGHT_FRACTION);
  const distanceForHeight = height / (2 * fraction * tanV);
  const distanceForWidth = width / (2 * FRAME_MARGIN * tanH);
  const bias = options.rightBias ?? (portrait ? 0 : HERO_RIGHT_BIAS);
  const portraitDrop =
    options.portraitDrop ??
    (portrait && !exploded ? PORTRAIT_TARGET_DROP : 0);

  // Push the target left (world -right) so the pagoda sits on the right third.
  const buildFraming = (distance: number): Framing => {
    const halfWidth = distance * tanH;
    const shift = bias * halfWidth;
    // Camera right for a view from (+x, -z) toward the origin is (-x, -z)/√2,
    // so moving the target along +x,+z pushes the subject to screen-right.
    const target = center.clone();
    target.x += shift * Math.SQRT1_2;
    target.z += shift * Math.SQRT1_2;
    if (portraitDrop > 0) {
      // Look lower so the pagoda, pillar and pond rim rise above the dock.
      target.y = center.y - portraitDrop;
    }

    const position = new THREE.Vector3(
      target.x + VIEW_DIRECTION_XZ.x * distance,
      center.y + HERO_EYE_RISE,
      target.z + VIEW_DIRECTION_XZ.y * distance,
    );

    return {
      position: [position.x, position.y, position.z],
      target: [target.x, target.y, target.z],
      fov: FRAME_FOV,
    };
  };

  // The box has depth, so its near corners project larger than the flat
  // estimate. Iterate the distance until every corner fits the frame.
  let distance = Math.max(distanceForHeight, distanceForWidth);
  const corners = boxCorners(box);
  for (let iteration = 0; iteration < 14; iteration += 1) {
    const framing = buildFraming(distance);
    const camera = new THREE.PerspectiveCamera(
      FRAME_FOV,
      safeAspect,
      0.1,
      5000,
    );
    camera.position.set(...framing.position);
    camera.lookAt(new THREE.Vector3(...framing.target));
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();

    let ratio = 0;
    for (const corner of corners) {
      const ndc = corner.clone().project(camera);
      ratio = Math.max(
        ratio,
        Math.abs(ndc.y) / 0.949,
        Math.abs(ndc.x) / 0.949,
      );
    }
    if (ratio <= 1.00001) {
      break;
    }
    distance *= ratio;
  }

  return buildFraming(distance);
}

/**
 * Camera reset command. The camera is a live three.js object owned by
 * CameraRig, so the store's `resetCamera` action emits this event rather than
 * storing a tick in the UI state.
 */
const resetListeners = new Set<() => void>();

export function onCameraReset(listener: () => void): () => void {
  resetListeners.add(listener);
  return () => {
    resetListeners.delete(listener);
  };
}

export function emitCameraReset(): void {
  for (const listener of resetListeners) {
    listener();
  }
}

/**
 * Fixed camera pose for the deterministic capture contract
 * (`?shot=hero|struts|roof|exploded|provenance`). The closeups frame the
 * building from the cited parameters, never from hard-coded dimensions.
 */
export function shotFraming(
  shot: "hero" | "struts" | "roof" | "exploded" | "provenance",
  aspect: number,
): Framing {
  if (shot === "exploded") {
    return frameFor(aspect, true);
  }
  if (shot === "hero" || shot === "provenance") {
    return frameFor(aspect, false);
  }
  const building = getBuilding();
  if (shot === "struts") {
    const targetY =
      p(building, "pillar.height") + p(building, "floor.zoneHeight") * 0.45;
    const distance = 7.5;
    return {
      position: [
        VIEW_DIRECTION_XZ.x * distance,
        targetY + 1.4,
        VIEW_DIRECTION_XZ.y * distance,
      ],
      target: [0, targetY, 0],
      fov: FRAME_FOV,
    };
  }
  const roof = roofSpec(building);
  const targetY = (roof.eaveY + roof.ridgeY) / 2;
  const distance = 9;
  return {
    position: [
      VIEW_DIRECTION_XZ.x * distance,
      roof.ridgeY + 1.8,
      VIEW_DIRECTION_XZ.y * distance,
    ],
    target: [0, targetY, 0],
    fov: FRAME_FOV,
  };
}
