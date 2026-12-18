import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import { roofSpec } from "@/geometry/roofCurve";
import { derived } from "@/geometry/derived";
import { getMonumentManifest } from "@/lib/monumentManifest";
import {
  BAND_MARGIN,
  FRAME_FOV,
  HERO_ELEVATION_DEG,
  HERO_FRAMING_BACKOFF,
  HERO_PAGODA_HEIGHT_FRACTION,
  HERO_RIGHT_BIAS,
  SAFE_X_MARGIN,
  frameFor,
  heroPoints,
  presetFraming,
  responsiveFixedDistanceScale,
  shotFraming,
  subjectBounds,
  subjectPoints,
} from "@/scene/camera";

const ASPECTS = [0.46, 1.0, 1.6, 2.2];
const DESKTOP_INSETS = {
  topInsetPx: 130,
  bottomInsetPx: 54,
  viewportHeightPx: 800,
};

function cameraFor(
  framing: ReturnType<typeof frameFor>,
  aspect: number,
): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(framing.fov, aspect, 0.1, 5000);
  camera.position.set(...framing.position);
  camera.lookAt(new THREE.Vector3(...framing.target));
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

function subjectCenter(exploded: boolean): THREE.Vector3 {
  return subjectBounds(exploded).getCenter(new THREE.Vector3());
}

describe("frameFor", () => {
  it("returns the shared field of view", () => {
    expect(frameFor(1, false).fov).toBe(FRAME_FOV);
  });

  it("centres the pagoda on a landscape frame (HERO_RIGHT_BIAS = 0)", () => {
    expect(HERO_RIGHT_BIAS).toBe(0);
    const camera = cameraFor(frameFor(1.6, false), 1.6);
    const ndc = subjectCenter(false).clone().project(camera);
    expect(Math.abs(ndc.x)).toBeLessThan(0.05);
  });

  it("keeps the framed points inside NDC ±0.95 for every aspect", () => {
    for (const aspect of ASPECTS) {
      for (const exploded of [false, true]) {
        const camera = cameraFor(frameFor(aspect, exploded), aspect);
        const points = exploded ? subjectPoints(true) : heroPoints();
        for (const point of points) {
          const ndc = point.clone().project(camera);
          expect(Math.abs(ndc.x)).toBeLessThanOrEqual(0.95 + 1e-6);
          expect(Math.abs(ndc.y)).toBeLessThanOrEqual(0.95 + 1e-6);
          expect(ndc.z).toBeGreaterThanOrEqual(-1);
          expect(ndc.z).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("views the building from the stair side, above the target", () => {
    const { position, target } = frameFor(1.6, false);
    expect(position[2]).toBeLessThan(target[2]);
    // Three-quarter view from the -x, -z quadrant, matching the reference
    // photo: the stair (on -z) is on the left and the gable end on the right.
    expect(position[0]).toBeLessThan(target[0]);
    expect(position[1]).toBeGreaterThan(target[1]);
  });

  it("composes the hero like the reference photo: stair on the left, gable on the right", () => {
    const framing = frameFor(1.6, false, DESKTOP_INSETS);
    const camera = cameraFor(framing, 1.6);
    const building = getBuilding();
    const d = derived(building);
    const stairFoot = new THREE.Vector3(
      0,
      d.bankHeight,
      -d.pondHalf + 0.5,
    ).project(camera);
    // The visible gable end is the one facing the camera side (-x).
    const gableEnd = new THREE.Vector3(
      -d.ridgeHalf,
      d.gableBaseY,
      0,
    ).project(camera);
    expect(stairFoot.x).toBeLessThan(gableEnd.x);
    expect(stairFoot.x).toBeLessThan(0);
    expect(gableEnd.x).toBeGreaterThan(0);
  });

  it("keeps the eye at the hero elevation above the look-at target", () => {
    for (const exploded of [false, true]) {
      const { position, target } = frameFor(1.6, exploded);
      const horizontal = Math.hypot(
        position[0] - target[0],
        position[2] - target[2],
      );
      expect(
        THREE.MathUtils.radToDeg(
          Math.atan2(position[1] - target[1], horizontal),
        ),
      ).toBeCloseTo(HERO_ELEVATION_DEG, 5);
    }
  });

  it("frames the whole complex, pond square included in the bounds", () => {
    const box = subjectBounds(false);
    const pondHalf = p(getBuilding(), "pond.side") / 2;
    expect(box.max.x - box.min.x).toBeGreaterThanOrEqual(pondHalf * 2);
    expect(box.max.z - box.min.z).toBeGreaterThanOrEqual(pondHalf * 2);
    const exploded = subjectBounds(true);
    expect(exploded.max.y).toBeGreaterThan(box.max.y);
  });

  it("gives the hero pagoda at least 50% of the desktop viewport height", () => {
    const framing = frameFor(1.6, false, DESKTOP_INSETS);
    const camera = cameraFor(framing, 1.6);
    const d = derived(getBuilding());
    const top = new THREE.Vector3(0, d.ornamentTopY, 0).project(camera);
    const base = new THREE.Vector3(0, d.pillarBaseY, 0).project(camera);
    const fraction = Math.abs(top.y - base.y) / 2;
    expect(fraction).toBeGreaterThanOrEqual(0.5);
    expect(fraction).toBeCloseTo(HERO_PAGODA_HEIGHT_FRACTION / HERO_FRAMING_BACKOFF, 1);
  });

  it("keeps the stairs foot and top, and the ornament top, in frame on the hero", () => {
    const framing = frameFor(1.6, false, DESKTOP_INSETS);
    const camera = cameraFor(framing, 1.6);
    const building = getBuilding();
    const d = derived(building);
    const pondHalf = d.pondHalf + 0.06;
    const stairsFoot = new THREE.Vector3(
      p(building, "steps.width") / 2 + 0.16,
      d.bankHeight,
      -pondHalf + 0.5,
    ).project(camera);
    const stairsTop = new THREE.Vector3(
      p(building, "steps.width") / 2 + 0.16,
      d.floorTopY,
      -d.floorSide / 2,
    ).project(camera);
    const ornamentTop = new THREE.Vector3(0, d.ornamentTopY, 0).project(camera);
    for (const ndc of [stairsFoot, stairsTop, ornamentTop]) {
      expect(Math.abs(ndc.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(ndc.y)).toBeLessThanOrEqual(1);
    }
  });

  it("centres the pagoda horizontally on a portrait frame", () => {
    const camera = cameraFor(frameFor(0.46, false), 0.46);
    const spec = roofSpec(getBuilding());
    const mid = new THREE.Vector3(
      0,
      (spec.ridgeY + spec.ornamentHeight) / 2,
      0,
    ).project(camera);
    expect(Math.abs(mid.x)).toBeLessThan(0.05);
    expect(Math.abs(mid.y)).toBeLessThan(1);
  });

  it("pulls back for the taller exploded stack", () => {
    const distance = (exploded: boolean): number => {
      const { position, target } = frameFor(1.6, exploded, DESKTOP_INSETS);
      return Math.hypot(
        position[0] - target[0],
        position[1] - target[1],
        position[2] - target[2],
      );
    };
    expect(distance(true)).toBeGreaterThan(distance(false));
  });

  it("raises the eye with the exploded subject centre", () => {
    const flat = frameFor(1.6, false);
    const exploded = frameFor(1.6, true);
    expect(exploded.position[1]).toBeGreaterThan(flat.position[1]);
    expect(exploded.target[1]).toBeGreaterThan(flat.target[1]);
  });

  it("is deterministic", () => {
    expect(frameFor(1.6, true)).toEqual(frameFor(1.6, true));
  });

  it("keeps the building inside the clear band between header and footer", () => {
    const { topInsetPx, bottomInsetPx, viewportHeightPx } = DESKTOP_INSETS;
    const bandTop = 1 - (2 * topInsetPx) / viewportHeightPx;
    const bandBottom = -1 + (2 * bottomInsetPx) / viewportHeightPx;
    const bandCenter = (bandTop + bandBottom) / 2;
    const bandHalf = ((bandTop - bandBottom) / 2) * BAND_MARGIN;
    for (const exploded of [false, true]) {
      const framing = frameFor(1.6, exploded, DESKTOP_INSETS);
      const camera = cameraFor(framing, 1.6);
      const points = exploded ? subjectPoints(true) : heroPoints();
      for (const point of points) {
        const ndc = point.clone().project(camera);
        expect(Math.abs(ndc.x)).toBeLessThanOrEqual(SAFE_X_MARGIN + 1e-3);
        expect(Math.abs(ndc.y - bandCenter)).toBeLessThanOrEqual(bandHalf + 1e-3);
      }
    }
  });
});

describe("responsiveFixedDistanceScale", () => {
  it("leaves landscape and square viewports untouched", () => {
    for (const aspect of [1, 1.6, 2.2]) {
      expect(responsiveFixedDistanceScale(aspect)).toBe(1);
    }
  });

  it("backs off on a narrow portrait phone frame", () => {
    expect(responsiveFixedDistanceScale(0.56)).toBeGreaterThan(1.3);
    expect(responsiveFixedDistanceScale(0.56)).toBeCloseTo(1 / (0.56 * 1.15), 5);
    // Very narrow frames clamp the backoff so the eye never leaves the scene.
    expect(responsiveFixedDistanceScale(0.3)).toBeCloseTo(1 / 0.58, 5);
  });

  it("scales a manifest fixed pose along the target ray on portrait", () => {
    const desktop = presetFraming("hero", 1.6, { monumentId: "khue-van-cac" });
    const portrait = presetFraming("hero", 0.56, { monumentId: "khue-van-cac" });
    const hero = getMonumentManifest("khue-van-cac").cameraPresets.find(
      (preset) => preset.id === "hero",
    );
    expect(desktop.position).toEqual(hero?.fixedPose?.position);
    expect(portrait.target).toEqual(desktop.target);
    const target = new THREE.Vector3(...desktop.target);
    const desktopDistance = new THREE.Vector3(...desktop.position)
      .sub(target)
      .length();
    const portraitDistance = new THREE.Vector3(...portrait.position)
      .sub(target)
      .length();
    expect(portraitDistance / desktopDistance).toBeCloseTo(
      responsiveFixedDistanceScale(0.56),
      5,
    );
  });
});

describe("shotFraming", () => {
  it("uses the hero and exploded framings for their shots", () => {
    expect(shotFraming("hero", 1.6)).toEqual(frameFor(1.6, false));
    expect(shotFraming("exploded", 1.6)).toEqual(frameFor(1.6, true));
    expect(shotFraming("provenance", 1.6)).toEqual(frameFor(1.6, false));
  });

  it("gives the closeups their own fixed poses", () => {
    const options = DESKTOP_INSETS;
    const struts = shotFraming("struts", 1.6, options);
    const roof = shotFraming("roof", 1.6, options);
    const hero = shotFraming("hero", 1.6, options);
    expect(struts.position).not.toEqual(hero.position);
    expect(roof.position).not.toEqual(hero.position);
    expect(roof.target[1]).toBeGreaterThan(struts.target[1]);
    expect(struts.fov).toBe(FRAME_FOV);
  });

  it("makes the struts shot a low, slightly upward close-up filling the frame", () => {
    const framing = shotFraming("struts", 1.6, DESKTOP_INSETS);
    const camera = cameraFor(framing, 1.6);
    // Low and slightly looking up: the eye is below the look-at target.
    expect(framing.position[1]).toBeLessThan(framing.target[1]);
    const horizontal = Math.hypot(
      framing.position[0] - framing.target[0],
      framing.position[2] - framing.target[2],
    );
    expect(horizontal).toBeLessThan(6);

    const building = getBuilding();
    const d = derived(building);
    const pillarTop = d.pillarTopY;
    const floorTop = d.floorTopY;
    const rootY = d.strutRootY;
    const root = new THREE.Vector3(0, rootY, 0).project(camera);
    const floor = new THREE.Vector3(0, floorTop, 0).project(camera);
    const pillarTopNdc = new THREE.Vector3(0, pillarTop, 0).project(camera);
    const pillarLow = new THREE.Vector3(0, pillarTop - 1.6, 0).project(camera);
    // Struts and pillar top are in view and fill at least half the frame.
    for (const ndc of [root, floor, pillarTopNdc]) {
      expect(Math.abs(ndc.y)).toBeLessThanOrEqual(1.1);
    }
    const visibleLow = Math.max(-1, pillarLow.y);
    expect(Math.abs(floor.y - visibleLow) / 2).toBeGreaterThanOrEqual(0.5);
  });

  it("keeps the roof ornament below the header in the roof close-up", () => {
    const framing = shotFraming("roof", 1.6, DESKTOP_INSETS);
    const camera = cameraFor(framing, 1.6);
    const bandTop = 1 - (2 * DESKTOP_INSETS.topInsetPx) / DESKTOP_INSETS.viewportHeightPx;
    const spec = roofSpec(getBuilding());
    const ornamentTop = new THREE.Vector3(
      0,
      spec.ridgeY + spec.ornamentHeight,
      0,
    ).project(camera);
    expect(ornamentTop.y).toBeLessThan(bandTop);
  });
});
