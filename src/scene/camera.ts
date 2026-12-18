import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { PARTS, type PartId } from "@/geometry/parts";
import { buildingBounds, monumentBounds, partBaseTops } from "@/geometry/extents";
import {
  DAU_DAO_TIP_RADIUS,
  dauDaoSpec,
  roofSpec,
} from "@/geometry/roofCurve";
import { POND_COPING_OVERHANG, STEP_WALL_THICKNESS } from "@/geometry/dimensions";
import { derived } from "@/geometry/derived";
import { gateSpec } from "@/geometry/gate";
import {
  LOOKDEV_CENTER,
  LOOKDEV_SPHERE_RADIUS,
} from "@/scene/LookdevScene";
import {
  SHRINE_CENTRE_Z_M,
  lotusClusterCentroid,
} from "@/geometry/heritageDecor";
import type { CameraPresetId } from "@/lib/store";
import { ACTIVE_MONUMENT } from "@/lib/monument";
import {
  getMonumentManifest,
  type MonumentManifest,
} from "@/lib/monumentManifest";

export type Vec3 = [number, number, number];

/** Vertical field of view shared by every framing. */
export const FRAME_FOV = 42;

/** NDC x the pagoda centre sits at; 0 centres the pagoda (Option C). */
export const HERO_RIGHT_BIAS = 0;

/** Hero camera elevation above the horizon (degrees): a calm 3/4 view. */
export const HERO_ELEVATION_DEG = 18;

/** Desktop hero target: pagoda height (pillar base to ornament) / viewport height. */
export const HERO_PAGODA_HEIGHT_FRACTION = 0.55;

/**
 * v1.0 breathing room: pull the default hero camera back 7% from the fitted
 * distance so all four plinth corners and the gate foot sit inside the frame
 * with a calm margin.
 */
export const HERO_FRAMING_BACKOFF = 1.07;

/** How far inside the pond edge the stair-foot framing sample sits (metres). */
export const STAIR_FOOT_LEAD_IN = 0.5;

/** Explicit eye rise for callers that want a fixed vertical offset. */
export const HERO_EYE_RISE = 6;

/** Horizontal safety margin inside the viewport (NDC half width). */
export const SAFE_X_MARGIN = 0.92;
/** Vertical safety margin inside the clear band between header and footer. */
export const BAND_MARGIN = 0.94;

/**
 * Direction from the target to the camera in plan: a three-quarter view from
 * the stair side (-z) and the -x side, matching the reference photo where the
 * stair is on the left and the gable end on the right.
 */
const VIEW_DIRECTION_XZ = new THREE.Vector2(-1, -1).normalize();

/**
 * The struts close-up looks between the hanging corner and mid-side posts
 * (22.5° off the x axis) from below the slim lower ring, so the strut seats
 * on the pillar shaft and the pillar head read clearly under the frame.
 */
const STRUTS_VIEW_XZ = new THREE.Vector2(
  Math.cos(Math.PI / 8),
  -Math.sin(Math.PI / 8),
);

export type Framing = {
  position: Vec3;
  target: Vec3;
  fov: number;
};

/** Lookdev lab bounds: 5 spheres top row, 4 bottom row, 2 rows apart. */
const LOOKDEV_HALF_WIDTH = 4.05;
const LOOKDEV_HALF_HEIGHT = 1.575;
const LOOKDEV_MARGIN = 1.08;
const LOOKDEV_EYE_RISE = 1.0;

/**
 * Frontal framing of the nine lookdev calibration spheres, fitted to the lab's
 * width and height so the whole 2x(5/4) grid sits inside the frame.
 */
export function lookdevFraming(aspect: number): Framing {
  const tanV = Math.tan(THREE.MathUtils.degToRad(FRAME_FOV / 2));
  const safeAspect = Math.max(aspect, 1e-3);
  const distance =
    Math.max(
      (LOOKDEV_HALF_HEIGHT * LOOKDEV_MARGIN) / tanV,
      (LOOKDEV_HALF_WIDTH * LOOKDEV_MARGIN) / (tanV * safeAspect),
    ) + LOOKDEV_SPHERE_RADIUS;
  const [cx, cy, cz] = LOOKDEV_CENTER;
  return {
    position: [cx, cy + LOOKDEV_EYE_RISE, cz - distance],
    target: [cx, cy, cz],
    fov: FRAME_FOV,
  };
}

/** The pagoda only (pavilion + sweeping corners + ridge ornament). */
export function pavilionBounds(
  exploded: boolean,
  building: Building = getBuilding(),
): THREE.Box3 {
  const d = derived(building);
  const half = d.eaveHalf + 0.75;
  let top = d.ornamentTopY;

  if (exploded) {
    const tops = partBaseTops(building);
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
export function complexBounds(
  exploded: boolean,
  building: Building = getBuilding(),
): THREE.Box3 {
  return buildingBounds(exploded, building);
}

export function subjectBounds(
  exploded: boolean,
  building: Building = getBuilding(),
): THREE.Box3 {
  return complexBounds(exploded, building);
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
 * Tight sample points for the exploded stack: the pond footprint and railing
 * top, the stair strip and the pavilion/stack.
 */
export function subjectPoints(
  exploded: boolean,
  building: Building = getBuilding(),
): THREE.Vector3[] {
  const d = derived(building);
  const pondHalf = d.pondHalf + POND_COPING_OVERHANG;
  const bankTop = d.railingTop;
  const floorTop = d.floorTopY;
  const halfStairs = p(building, "steps.width") / 2 + STEP_WALL_THICKNESS;
  const pondY = exploded ? PARTS.pond.explodeOffset[1] : 0;
  const stepsY = exploded ? PARTS.steps.explodeOffset[1] : 0;
  const gateY = exploded ? PARTS.gate.explodeOffset[1] : 0;
  const points: THREE.Vector3[] = [];

  for (const x of [-pondHalf, pondHalf]) {
    for (const z of [-pondHalf, pondHalf]) {
      for (const y of [0, bankTop]) {
        points.push(new THREE.Vector3(x, y + pondY, z));
      }
    }
  }
  for (const x of [-halfStairs, halfStairs]) {
    for (const z of [-pondHalf, -d.floorSide / 2]) {
      points.push(new THREE.Vector3(x, floorTop + stepsY, z));
    }
  }
  const gate = gateSpec(building);
  for (const leaf of gate.leaves) {
    for (const x of [leaf.min[0], leaf.max[0]]) {
      for (const y of [leaf.min[1], leaf.max[1]]) {
        for (const z of [leaf.min[2], leaf.max[2]]) {
          points.push(new THREE.Vector3(x, y + gateY, z));
        }
      }
    }
  }
  for (const post of gate.posts) {
    points.push(
      new THREE.Vector3(
        post.position[0],
        post.finialBaseY + post.finialHeight + gateY,
        post.position[2],
      ),
    );
  }
  points.push(...boxCorners(pavilionBounds(exploded, building)));
  return points;
}

/**
 * Hero sample points: the pagoda, the stairs foot/top and the near pond
 * corner. Far pond corners are deliberately omitted so they may run off the
 * left/right edges while the pagoda and stairs stay the subject.
 */
export function heroPoints(building: Building = getBuilding()): THREE.Vector3[] {
  const d = derived(building);
  const pondHalf = d.pondHalf + POND_COPING_OVERHANG;
  const floorTop = d.floorTopY;
  const halfStairs = p(building, "steps.width") / 2 + STEP_WALL_THICKNESS;
  const points: THREE.Vector3[] = [
    new THREE.Vector3(0, d.ornamentTopY, 0),
    new THREE.Vector3(0, d.pillarBaseY, 0),
  ];
  for (const piece of dauDaoSpec(roofSpec(building))) {
    points.push(
      new THREE.Vector3(
        piece.tip[0] + Math.sign(piece.tip[0]) * DAU_DAO_TIP_RADIUS,
        piece.tip[1] + DAU_DAO_TIP_RADIUS,
        piece.tip[2] + Math.sign(piece.tip[2]) * DAU_DAO_TIP_RADIUS,
      ),
    );
  }

  for (const x of [-halfStairs, halfStairs]) {
    // Stairs foot on the pond bank, and top at the floor edge.
    points.push(
      new THREE.Vector3(
        x,
        d.bankHeight,
        -pondHalf + STAIR_FOOT_LEAD_IN,
      ),
    );
    points.push(new THREE.Vector3(x, floorTop, -d.floorSide / 2));
  }
  const gate = gateSpec(building);
  for (const leaf of gate.leaves) {
    for (const x of [leaf.min[0], leaf.max[0]]) {
      for (const z of [leaf.min[2], leaf.max[2]]) {
        points.push(new THREE.Vector3(x, leaf.max[1], z));
      }
    }
  }
  for (const post of gate.posts) {
    points.push(
      new THREE.Vector3(
        post.position[0],
        post.finialBaseY + post.finialHeight,
        post.position[2],
      ),
    );
  }
  return points;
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
  /** Override the camera elevation in degrees. */
  elevationDeg?: number;
  /** Monument whose manifest supplies the camera preset. Defaults to active. */
  monumentId?: string;
  /** Explicit manifest override, used by multi-monument callers and tests. */
  manifest?: MonumentManifest;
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
 * Vertical shift of the look-at target so a point `shift` below the target
 * projects at `desiredY` NDC. `distance` is horizontal, `eyeRise` the vertical
 * offset of the eye above the target.
 */
function shiftForNdcY(
  desiredY: number,
  distance: number,
  eyeRise: number,
  tanV: number,
): number {
  const depthSq = distance * distance + eyeRise * eyeRise;
  return (-desiredY * tanV * depthSq) / distance;
}

function makeCamera(framing: Framing, aspect: number): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(FRAME_FOV, aspect, 0.1, 5000);
  camera.position.set(...framing.position);
  camera.lookAt(new THREE.Vector3(...framing.target));
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

function framingFromTarget(
  target: THREE.Vector3,
  distance: number,
  eyeRise: number,
  bias: number,
  tanH: number,
): Framing {
  const adjusted = target.clone();
  if (bias !== 0) {
    const shift = bias * distance * tanH;
    adjusted.x += shift * Math.SQRT1_2;
    adjusted.z += shift * Math.SQRT1_2;
  }
  const position = new THREE.Vector3(
    adjusted.x + VIEW_DIRECTION_XZ.x * distance,
    adjusted.y + eyeRise,
    adjusted.z + VIEW_DIRECTION_XZ.y * distance,
  );
  return {
    position: [position.x, position.y, position.z],
    target: [adjusted.x, adjusted.y, adjusted.z],
    fov: FRAME_FOV,
  };
}

/**
 * Hero framing (overview / provenance): the pagoda from pillar base to ridge
 * ornament spans `HERO_PAGODA_HEIGHT_FRACTION` of the viewport height, centred
 * in the clear band under the header, with the stairs and near pond corner in
 * frame.
 */
function heroFraming(aspect: number, options: FrameOptions): Framing {
  const safeAspect = Math.max(aspect, 1e-3);
  const band = bandFor(options);
  const tanV = Math.tan(THREE.MathUtils.degToRad(FRAME_FOV / 2));
  const tanH = tanV * safeAspect;
  const bias = options.rightBias ?? HERO_RIGHT_BIAS;
  const elevationTan = Math.tan(
    THREE.MathUtils.degToRad(options.elevationDeg ?? HERO_ELEVATION_DEG),
  );
  const building = getBuilding(options.monumentId);
  const d = derived(building);
  const pagodaTop = new THREE.Vector3(0, d.ornamentTopY, 0);
  const pagodaBase = new THREE.Vector3(0, d.pillarBaseY, 0);
  const points = heroPoints(building);

  const eyeRiseAt = (distance: number) =>
    options.eyeRise ?? distance * elevationTan;

  // Place the ridge ornament just below the header's clear band top so the
  // pagoda uses the full band height; the near pond corner then lands above
  // the mode bar at the chosen low elevation.
  const desiredTop = band.center + band.half - 0.04;
  const framingAt = (distance: number): Framing => {
    const eyeRise = eyeRiseAt(distance);
    let shiftY = shiftForNdcY(desiredTop, distance, eyeRise, tanV);
    const target = new THREE.Vector3(0, (pagodaTop.y + pagodaBase.y) / 2, 0);
    let framing = framingFromTarget(
      target.clone().setY(target.y + shiftY),
      distance,
      eyeRise,
      bias,
      tanH,
    );
    for (let pass = 0; pass < 8; pass += 1) {
      const camera = makeCamera(framing, safeAspect);
      const topY = pagodaTop.clone().project(camera).y;
      const error = desiredTop - topY;
      if (Math.abs(error) < 1e-4) {
        break;
      }
      shiftY += shiftForNdcY(error, distance, eyeRise, tanV);
      framing = framingFromTarget(
        target.clone().setY(target.y + shiftY),
        distance,
        eyeRise,
        bias,
        tanH,
      );
    }
    return framing;
  };

  const pagodaSpan = (distance: number): number => {
    const camera = makeCamera(framingAt(distance), safeAspect);
    return (
      pagodaTop.clone().project(camera).y - pagodaBase.clone().project(camera).y
    );
  };

  // Binary-search the distance whose pagoda span equals the target fraction.
  const targetSpan = HERO_PAGODA_HEIGHT_FRACTION * 2;
  let lo = 2;
  let hi = 500;
  for (let iteration = 0; iteration < 40; iteration += 1) {
    const mid = (lo + hi) / 2;
    if (pagodaSpan(mid) > targetSpan) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  let distance = (lo + hi) / 2;

  const fits = (framing: Framing): boolean => {
    const camera = makeCamera(framing, safeAspect);
    for (const point of points) {
      const ndc = point.clone().project(camera);
      if (
        Math.abs(ndc.x) > SAFE_X_MARGIN ||
        ndc.y > band.center + band.half + 1e-6 ||
        ndc.y < band.center - band.half - 1e-6
      ) {
        return false;
      }
    }
    return true;
  };

  // If the stairs foot or near pond corner would leave the band (e.g. on a
  // narrow phone), pull back until everything fits.
  let framing = framingAt(distance);
  if (!fits(framing)) {
    let loFit = distance;
    let hiFit = distance;
    while (!fits(framingAt(hiFit)) && hiFit < 500) {
      loFit = hiFit;
      hiFit *= 1.15;
    }
    for (let iteration = 0; iteration < 30; iteration += 1) {
      const mid = (loFit + hiFit) / 2;
      if (fits(framingAt(mid))) {
        hiFit = mid;
      } else {
        loFit = mid;
      }
    }
    distance = hiFit;
    framing = framingAt(distance);
  }
  distance *= HERO_FRAMING_BACKOFF;
  return framingAt(distance);
}

/**
 * Exploded framing: the full stack and pond fit the clear band between the
 * header and the footer.
 */
function stackFraming(aspect: number, options: FrameOptions): Framing {
  const safeAspect = Math.max(aspect, 1e-3);
  const band = bandFor(options);
  const tanV = Math.tan(THREE.MathUtils.degToRad(FRAME_FOV / 2));
  const tanH = tanV * safeAspect;
  const building = getBuilding(options.monumentId);
  const isChua = building.id === "chua-mot-cot";
  const box = isChua
    ? complexBounds(true, building)
    : monumentBounds(building.id, true);
  const center = box.getCenter(new THREE.Vector3());
  const height = box.max.y - box.min.y;
  const width = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  const bias = options.rightBias ?? HERO_RIGHT_BIAS;
  const elevationTan = Math.tan(
    THREE.MathUtils.degToRad(options.elevationDeg ?? HERO_ELEVATION_DEG),
  );
  const corners = isChua ? subjectPoints(true, building) : boxCorners(box);

  const framingAt = (distance: number, shiftY: number): Framing => {
    const eyeRise = options.eyeRise ?? distance * elevationTan;
    const target = center.clone();
    target.y += shiftY;
    return framingFromTarget(target, distance, eyeRise, bias, tanH);
  };

  const evaluate = (distance: number): { framing: Framing; ratio: number } => {
    const eyeRise = options.eyeRise ?? distance * elevationTan;
    const depthSq = distance * distance + eyeRise * eyeRise;
    let shiftY = shiftForNdcY(band.center, distance, eyeRise, tanV);
    let framing = framingAt(distance, shiftY);
    for (let pass = 0; pass < 6; pass += 1) {
      const camera = makeCamera(framing, safeAspect);
      let minY = Number.POSITIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;
      for (const point of corners) {
        const y = point.clone().project(camera).y;
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      const error = band.center - (minY + maxY) / 2;
      if (Math.abs(error) < 1e-4) {
        break;
      }
      shiftY += (-error * depthSq * tanV) / distance;
      framing = framingAt(distance, shiftY);
    }
    const camera = makeCamera(framing, safeAspect);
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
 * Distance multiplier for manifest `fixedPose` cameras on narrow portrait
 * viewports. Landscape and square frames keep the authored pose exactly (1);
 * below aspect 1 the horizontal field of view narrows, so the eye backs off
 * along the target ray to keep the whole building inside the frame.
 */
export function responsiveFixedDistanceScale(aspect: number): number {
  if (!Number.isFinite(aspect) || aspect >= 1) {
    return 1;
  }
  return 1 / Math.max(aspect * 1.15, 0.58);
}

type FixedPose = {
  position: readonly [number, number, number];
  target: readonly [number, number, number];
  fov?: number;
};

function fixedPoseFraming(pose: FixedPose, aspect: number): Framing {
  const scale = responsiveFixedDistanceScale(aspect);
  const target: Vec3 = [pose.target[0], pose.target[1], pose.target[2]];
  if (scale === 1) {
    return {
      position: [pose.position[0], pose.position[1], pose.position[2]],
      target,
      fov: pose.fov ?? FRAME_FOV,
    };
  }
  const position: Vec3 = [
    target[0] + (pose.position[0] - target[0]) * scale,
    target[1] + (pose.position[1] - target[1]) * scale,
    target[2] + (pose.position[2] - target[2]) * scale,
  ];
  return { position, target, fov: pose.fov ?? FRAME_FOV };
}

/**
 * Hero pose for a monument that declares a fixed hero preset in its manifest
 * (Khuê Văn Các). Returns null when the manifest uses a derived framing mode.
 */
function fixedHeroPose(manifest: MonumentManifest, aspect: number): Framing | null {
  const hero = manifest.cameraPresets.find((preset) => preset.id === "hero");
  if (hero?.framingMode !== "fixed" || hero.fixedPose === undefined) {
    return null;
  }
  return fixedPoseFraming(hero.fixedPose, aspect);
}

export function frameFor(
  aspect: number,
  exploded: boolean,
  options: FrameOptions = {},
): Framing {
  if (!exploded) {
    const building = getBuilding(options.monumentId);
    if (building.id !== "chua-mot-cot") {
      const manifest =
        options.manifest ??
        getMonumentManifestSafe(options.monumentId);
      const fixed = fixedHeroPose(manifest, aspect);
      if (fixed !== null) {
        return fixed;
      }
    }
  }
  return exploded
    ? stackFraming(aspect, options)
    : heroFraming(aspect, options);
}

function getMonumentManifestSafe(monumentId?: string): MonumentManifest {
  return getMonumentManifest(monumentId ?? ACTIVE_MONUMENT.id);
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

/** Duration of the smooth move between two camera presets, in ms. */
export const CAMERA_PRESET_ANIMATION_MS = 1100;

/** Cubic ease-in-out shared by the camera preset glide. */
function easeInOutCubic(progress: number): number {
  const t = Math.min(1, Math.max(0, progress));
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function mixVec3(a: Vec3, b: Vec3, k: number): Vec3 {
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

/** Wrap an angle delta into [-pi, pi] so the glide takes the short arc. */
function shortestAngleDelta(delta: number): number {
  return THREE.MathUtils.euclideanModulo(delta + Math.PI, Math.PI * 2) - Math.PI;
}

/**
 * Interpolate two framings with cubic ease-in-out (progress 0..1). The target
 * and fov lerp linearly on the eased curve; the camera position orbits the
 * target on a spherical shortest-arc path so it sweeps around the pagoda
 * instead of cutting straight through it.
 */
export function lerpFraming(
  from: Framing,
  to: Framing,
  progress: number,
): Framing {
  if (progress <= 0) {
    return {
      position: [...from.position],
      target: [...from.target],
      fov: from.fov,
    };
  }
  if (progress >= 1) {
    return {
      position: [...to.position],
      target: [...to.target],
      fov: to.fov,
    };
  }
  const k = easeInOutCubic(progress);
  const target = mixVec3(from.target, to.target, k);
  const targetVec = new THREE.Vector3(...target);
  const fromSpherical = new THREE.Spherical().setFromVector3(
    new THREE.Vector3(...from.position).sub(new THREE.Vector3(...from.target)),
  );
  const toSpherical = new THREE.Spherical().setFromVector3(
    new THREE.Vector3(...to.position).sub(new THREE.Vector3(...to.target)),
  );
  const theta =
    fromSpherical.theta +
    shortestAngleDelta(toSpherical.theta - fromSpherical.theta) * k;
  const spherical = new THREE.Spherical(
    fromSpherical.radius + (toSpherical.radius - fromSpherical.radius) * k,
    fromSpherical.phi + (toSpherical.phi - fromSpherical.phi) * k,
    theta,
  );
  const position = targetVec
    .clone()
    .add(new THREE.Vector3().setFromSpherical(spherical));
  return {
    position: [position.x, position.y, position.z],
    target,
    fov: from.fov + (to.fov - from.fov) * k,
  };
}

/**
 * Roof close-up: the tiled hip-and-gable roof, the luong long chau nguyet
 * ridge ornament and the four upturned dau dao corners, kept below the header.
 */
export function roofFraming(aspect: number, options: FrameOptions = {}): Framing {
  const building = getBuilding(options.monumentId);
  const band = bandFor(options);
  const tanV = Math.tan(THREE.MathUtils.degToRad(FRAME_FOV / 2));
  const elevationTan = Math.tan(
    THREE.MathUtils.degToRad(options.elevationDeg ?? HERO_ELEVATION_DEG),
  );
  const roof = roofSpec(building);
  const centerY = (roof.eaveY + roof.ridgeY) / 2;
  const distance = 9;
  const eyeRise = options.eyeRise ?? distance * elevationTan;
  const target = new THREE.Vector3(0, centerY, 0);
  target.y += shiftForNdcY(band.center, distance, eyeRise, tanV);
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

/**
 * Struts close-up: the eight diagonal timber struts and the pillar head,
 * seen from below the slim lower ring so the load path reads clearly.
 */
export function strutsFraming(aspect: number, options: FrameOptions = {}): Framing {
  const building = getBuilding(options.monumentId);
  const d = derived(building);
  const band = bandFor(options);
  const tanV = Math.tan(THREE.MathUtils.degToRad(FRAME_FOV / 2));
  const centerY = d.strutRootY + 0.15;
  const distance = 4.0;
  const eyeRise = -2.2;
  const desiredY = band.center - 0.15;
  const target = new THREE.Vector3(0, centerY, 0);
  target.y += shiftForNdcY(desiredY, distance, eyeRise, tanV);
  const position = new THREE.Vector3(
    target.x + STRUTS_VIEW_XZ.x * distance,
    target.y + eyeRise,
    target.z + STRUTS_VIEW_XZ.y * distance,
  );
  return {
    position: [position.x, position.y, position.z],
    target: [target.x, target.y, target.z],
    fov: FRAME_FOV,
  };
}

/**
 * Pillar close-up: a three-quarter view of the two-block stone pillar, the
 * Linh Chieu pond surface and the stair approach in front of it.
 */
export function pillarFraming(aspect: number, options: FrameOptions = {}): Framing {
  const building = getBuilding(options.monumentId);
  const d = derived(building);
  const band = bandFor(options);
  const tanV = Math.tan(THREE.MathUtils.degToRad(FRAME_FOV / 2));
  const distance = 7.5;
  const elevationTan = Math.tan(
    THREE.MathUtils.degToRad(options.elevationDeg ?? 12),
  );
  const eyeRise = options.eyeRise ?? distance * elevationTan;
  const target = new THREE.Vector3(0, (d.waterY + d.pillarTopY) / 2, 0);
  target.y += shiftForNdcY(band.center, distance, eyeRise, tanV);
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

/** The guided camera pose for a preset id, read from the monument manifest. */
export function presetFraming(
  preset: CameraPresetId,
  aspect: number,
  options: FrameOptions = {},
): Framing {
  const manifest =
    options.manifest ??
    getMonumentManifest(options.monumentId ?? ACTIVE_MONUMENT.id);
  const entry = manifest.cameraPresets.find(
    (candidate) => candidate.id === preset,
  );
  if (entry === undefined) {
    throw new Error(
      `Unknown camera preset "${preset}" for monument "${manifest.id}"`,
    );
  }
  switch (entry.framingMode) {
    case "hero":
      return frameFor(aspect, false, options);
    case "roof":
      return roofFraming(aspect, options);
    case "struts":
      return strutsFraming(aspect, options);
    case "pillar":
      return pillarFraming(aspect, options);
    case "fixed": {
      const pose = entry.fixedPose;
      if (pose === undefined) {
        throw new Error(
          `Camera preset "${preset}" on monument "${manifest.id}" is missing fixedPose`,
        );
      }
      return fixedPoseFraming(pose, aspect);
    }
  }
}

/**
 * Fixed camera pose for the deterministic capture contract
 * (`?shot=hero|struts|roof|exploded|provenance`). The closeups frame the
 * building from the cited parameters, never from hard-coded dimensions.
 */
export function shotFraming(
  shot:
    | "hero"
    | "struts"
    | "roof"
    | "exploded"
    | "provenance"
    | "lookdev"
    | "heritage-hero"
    | "heritage-struts"
    | "heritage-roof"
    | "heritage-lotus"
    | "heritage-shrine",
  aspect: number,
  options: FrameOptions = {},
): Framing {
  if (shot === "exploded") {
    return frameFor(aspect, true, options);
  }
  if (shot === "hero" || shot === "provenance" || shot === "heritage-hero") {
    return frameFor(aspect, false, options);
  }
  if (shot === "lookdev") {
    return lookdevFraming(aspect);
  }
  if (shot === "heritage-struts") {
    shot = "struts";
  } else if (shot === "heritage-roof") {
    shot = "roof";
  }

  const building = getBuilding(options.monumentId);
  if (shot === "heritage-lotus") {
    // Low pond framing: the lotus clusters fill the foreground with the
    // pagoda rising behind them.
    const d = derived(building);
    const centroid = lotusClusterCentroid();
    // Look across the pond from the open +x side, clear of the stair walls.
    const target = new THREE.Vector3(centroid.x - 0.5, d.waterY + 0.35, centroid.z);
    const position = new THREE.Vector3(
      target.x + 8.4,
      d.waterY + 2.9,
      target.z + 2.6,
    );
    return {
      position: [position.x, position.y, position.z],
      target: [target.x, target.y, target.z],
      fov: FRAME_FOV,
    };
  }
  if (shot === "heritage-shrine") {
    // Interior depth from the stair top, through the -z railing opening.
    const d = derived(building);
    const target = new THREE.Vector3(0, d.floorTopY + 0.55, SHRINE_CENTRE_Z_M);
    const position = new THREE.Vector3(0.85, d.floorTopY + 1.35, -2.7);
    return {
      position: [position.x, position.y, position.z],
      target: [target.x, target.y, target.z],
      fov: FRAME_FOV,
    };
  }
  if (shot === "struts") {
    return strutsFraming(aspect, options);
  }
  return roofFraming(aspect, options);
}
