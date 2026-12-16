import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import { PARTS, type PartId } from "@/geometry/parts";
import { buildingBounds, partBaseTops } from "@/geometry/extents";
import { roofSpec } from "@/geometry/roofCurve";

export type Vec3 = [number, number, number];

/** Vertical field of view shared by every framing. */
export const FRAME_FOV = 42;

/** NDC x the pagoda centre sits at; 0 centres the pagoda (Option C). */
export const HERO_RIGHT_BIAS = 0;

/** Hero camera elevation above the horizon (degrees): a calm 3/4 view. */
export const HERO_ELEVATION_DEG = 30;

/** Explicit eye rise for callers that want a fixed vertical offset (closeups). */
export const HERO_EYE_RISE = 6;

/** Horizontal safety margin inside the viewport (NDC half width). */
export const SAFE_X_MARGIN = 0.92;
/** Vertical safety margin inside the clear band between header and footer. */
export const BAND_MARGIN = 0.94;

/**
 * Direction from the target to the camera in plan: a three-quarter view from
 * the stair side (-z) and the +x side, so the stairs face the viewer and the
 * đầu đao read against the paper.
 */
const VIEW_DIRECTION_XZ = new THREE.Vector2(1, -1).normalize();

export type Framing = {
  position: Vec3;
  target: Vec3;
  fov: number;
};

/** The pagoda only (pavilion + sweeping corners + ridge ornament). */
export function pavilionBounds(exploded: boolean): THREE.Box3 {
  const building = getBuilding();
  const roof = roofSpec(building);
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

/** The whole complex: pond square, railings, stairs and pagoda (or the full exploded stack). */
export function complexBounds(exploded: boolean): THREE.Box3 {
  return buildingBounds(exploded);
}

export function subjectBounds(exploded: boolean): THREE.Box3 {
  return complexBounds(exploded);
}

/**
 * Tight sample points for framing: the pond footprint and railing top, the
 * stair strip and the pavilion (or exploded stack) — not the phantom corners
 * of their union bounding box.
 */
export function subjectPoints(exploded: boolean): THREE.Vector3[] {
  const building = getBuilding();
  const pondHalf = p(building, "pond.side") / 2 + 0.06;
  const bankTop = p(building, "pond.bankHeight") + 0.6;
  const floorTop =
    p(building, "pillar.height") + p(building, "floor.zoneHeight");
  const halfStairs = p(building, "steps.width") / 2 + 0.16;
  const points: THREE.Vector3[] = [];

  for (const x of [-pondHalf, pondHalf]) {
    for (const z of [-pondHalf, pondHalf]) {
      for (const y of [0, bankTop]) {
        points.push(new THREE.Vector3(x, y, z));
      }
    }
  }
  for (const x of [-halfStairs, halfStairs]) {
    for (const z of [-pondHalf, -p(building, "floor.side") / 2]) {
      points.push(new THREE.Vector3(x, floorTop, z));
    }
  }
  points.push(...boxCorners(pavilionBounds(exploded)));
  return points;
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

export type FrameOptions = {
  /** Header/chrome height at the top of the viewport, in CSS pixels. */
  topInsetPx?: number;
  /** Footer/mode-bar height at the bottom of the viewport, in CSS pixels. */
  bottomInsetPx?: number;
  /** Viewport height in CSS pixels, used to turn the insets into NDC. */
  viewportHeightPx?: number;
  /** Override the horizontal bias (0 centres the subject). */
  rightBias?: number;
  /** Override how far the eye rises above the look-at target. */
  eyeRise?: number;
  /** Override the hero camera elevation in degrees. */
  elevationDeg?: number;
  /** Override the bounds: the whole complex (default) or the pavilion only. */
  wholeComplex?: boolean;
};

type Band = {
  center: number;
  half: number;
};

function bandFor(options: FrameOptions): Band {
  const heightPx = Math.max(1, options.viewportHeightPx ?? 800);
  const top = Math.max(0, options.topInsetPx ?? 0);
  const bottom = Math.max(0, options.bottomInsetPx ?? 0);
  const bandTop = 1 - (2 * top) / heightPx;
  const bandBottom = -1 + (2 * bottom) / heightPx;
  const center = (bandTop + bandBottom) / 2;
  const half = Math.max(0.1, (bandTop - bandBottom) / 2) * BAND_MARGIN;
  return { center, half };
}

/**
 * Vertical shift of the look-at target so `center` projects at the band
 * centre rather than at NDC y = 0. `distance` is horizontal, `eyeRise` the
 * vertical offset of the eye above the target.
 */
function targetShift(
  band: Band,
  distance: number,
  eyeRise: number,
  tanV: number,
): number {
  const depth = distance * distance + eyeRise * eyeRise;
  return (-band.center * tanV * depth) / distance;
}

/**
 * A camera placement that keeps the whole complex (pond square, railings,
 * stairs, pagoda — or the full exploded stack) inside the clear band between
 * the header and the footer, derived from the scene bounds and viewport.
 */
export function frameFor(
  aspect: number,
  exploded: boolean,
  options: FrameOptions = {},
): Framing {
  const safeAspect = Math.max(aspect, 1e-3);
  const band = bandFor(options);
  const tanV = Math.tan(THREE.MathUtils.degToRad(FRAME_FOV / 2));
  const tanH = tanV * safeAspect;
  const box = options.wholeComplex === false ? pavilionBounds(exploded) : complexBounds(exploded);
  const center = box.getCenter(new THREE.Vector3());
  const height = box.max.y - box.min.y;
  const width = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  const bias = options.rightBias ?? HERO_RIGHT_BIAS;
  const elevationTan = Math.tan(
    THREE.MathUtils.degToRad(options.elevationDeg ?? HERO_ELEVATION_DEG),
  );
  const wholeComplex = options.wholeComplex !== false;
  const corners = wholeComplex
    ? subjectPoints(exploded)
    : boxCorners(pavilionBounds(exploded));

  const framingAt = (distance: number, shiftY: number): Framing => {
    const eyeRise = options.eyeRise ?? distance * elevationTan;
    const target = center.clone();
    target.y += shiftY;
    if (bias !== 0) {
      const shift = bias * distance * tanH;
      target.x += shift * Math.SQRT1_2;
      target.z += shift * Math.SQRT1_2;
    }
    const position = new THREE.Vector3(
      target.x + VIEW_DIRECTION_XZ.x * distance,
      target.y + eyeRise,
      target.z + VIEW_DIRECTION_XZ.y * distance,
    );
    return {
      position: [position.x, position.y, position.z],
      target: [target.x, target.y, target.z],
      fov: FRAME_FOV,
    };
  };

  const cameraForFraming = (framing: Framing): THREE.PerspectiveCamera => {
    const camera = new THREE.PerspectiveCamera(FRAME_FOV, safeAspect, 0.1, 5000);
    camera.position.set(...framing.position);
    camera.lookAt(new THREE.Vector3(...framing.target));
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    return camera;
  };

  // For a given distance, centre the projected vertical extent in the band.
  const evaluate = (distance: number): { framing: Framing; ratio: number } => {
    const eyeRise = options.eyeRise ?? distance * elevationTan;
    const depthSq = distance * distance + eyeRise * eyeRise;
    let shiftY = targetShift(band, distance, eyeRise, tanV);
    let framing = framingAt(distance, shiftY);
    for (let pass = 0; pass < 6; pass += 1) {
      const camera = cameraForFraming(framing);
      let minY = Number.POSITIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (const point of corners) {
        const y = point.clone().project(camera).y;
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      const projectedCenter = (minY + maxY) / 2;
      const error = band.center - projectedCenter;
      if (Math.abs(error) < 1e-4) {
        break;
      }
      shiftY += (-error * depthSq * tanV) / distance;
      framing = framingAt(distance, shiftY);
    }
    const camera = cameraForFraming(framing);
    let ratio = 0;
    for (const point of corners) {
      const ndc = point.clone().project(camera);
      ratio = Math.max(
        ratio,
        Math.abs(ndc.x) / SAFE_X_MARGIN,
        Math.abs(ndc.y - band.center) / band.half,
      );
    }
    return { framing, ratio };
  };

  // Find the minimal horizontal distance whose projection fits the band.
  let lo = Math.max(
    height / (2 * band.half * tanV),
    width / (2 * SAFE_X_MARGIN * tanH),
  );
  let hi = lo;
  let ratio = evaluate(hi).ratio;
  while (ratio > 1.00001) {
    lo = hi;
    hi *= Math.max(1.1, ratio);
    ratio = evaluate(hi).ratio;
  }
  for (let iteration = 0; iteration < 24; iteration += 1) {
    const mid = (lo + hi) / 2;
    if (evaluate(mid).ratio <= 1.00001) {
      hi = mid;
    } else {
      lo = mid;
    }
  }

  return evaluate(hi).framing;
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
 * building from the cited parameters, never from hard-coded dimensions, and
 * are placed inside the clear band below the header.
 */
export function shotFraming(
  shot: "hero" | "struts" | "roof" | "exploded" | "provenance",
  aspect: number,
  options: FrameOptions = {},
): Framing {
  if (shot === "exploded") {
    return frameFor(aspect, true, options);
  }
  if (shot === "hero" || shot === "provenance") {
    return frameFor(aspect, false, options);
  }

  if (shot === "struts") {
    // Frame the whole pavilion (ornament included) inside the clear band so
    // the header sits over paper, with the pillar and struts in the lower half.
    return frameFor(aspect, false, {
      ...options,
      wholeComplex: false,
      elevationDeg: 22,
    });
  }

  const building = getBuilding();
  const band = bandFor(options);
  const tanV = Math.tan(THREE.MathUtils.degToRad(FRAME_FOV / 2));
  const roof = roofSpec(building);
  const centerY = (roof.eaveY + roof.ridgeY) / 2;
  const distance = 9;
  const eyeRise = 2.6;

  const target = new THREE.Vector3(0, centerY, 0);
  target.y += targetShift(band, distance, eyeRise, tanV);
  const position = new THREE.Vector3(
    target.x + VIEW_DIRECTION_XZ.x * distance,
    target.y + eyeRise,
    target.z + VIEW_DIRECTION_XZ.y * distance,
  );
  return {
    position: [position.x, position.y, position.z],
    target: [target.x, target.y, target.z],
    fov: FRAME_FOV,
  };
}
