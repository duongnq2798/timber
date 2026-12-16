import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import { roofSpec } from "@/geometry/roofCurve";
import {
  BAND_MARGIN,
  FRAME_FOV,
  HERO_ELEVATION_DEG,
  HERO_RIGHT_BIAS,
  SAFE_X_MARGIN,
  frameFor,
  shotFraming,
  subjectBounds,
  subjectPoints,
} from "@/scene/camera";

const ASPECTS = [0.46, 1.0, 1.6, 2.2];

function cameraFor(framing: ReturnType<typeof frameFor>, aspect: number): THREE.PerspectiveCamera {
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

  it("keeps the pagoda subject inside NDC ±0.95 for every aspect", () => {
    for (const aspect of ASPECTS) {
      for (const exploded of [false, true]) {
        const camera = cameraFor(frameFor(aspect, exploded), aspect);
        for (const point of subjectPoints(exploded)) {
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
    expect(position[0]).toBeGreaterThan(target[0]);
    expect(position[1]).toBeGreaterThan(target[1]);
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

  it("frames the whole complex, pond square included", () => {
    const box = subjectBounds(false);
    const pondHalf = p(getBuilding(), "pond.side") / 2;
    expect(box.max.x - box.min.x).toBeGreaterThanOrEqual(pondHalf * 2);
    expect(box.max.z - box.min.z).toBeGreaterThanOrEqual(pondHalf * 2);
    const exploded = subjectBounds(true);
    expect(exploded.max.y).toBeGreaterThan(box.max.y);
  });

  it("centres the complex on a portrait frame", () => {
    const camera = cameraFor(frameFor(0.46, false), 0.46);
    const ndc = subjectCenter(false).clone().project(camera);
    expect(Math.abs(ndc.x)).toBeLessThan(0.05);
    const ys = subjectPoints(false).map((point) => point.clone().project(camera).y);
    const projectedCenter = (Math.min(...ys) + Math.max(...ys)) / 2;
    expect(Math.abs(projectedCenter)).toBeLessThan(0.05);
  });

  it("pulls back for the taller exploded stack", () => {
    const distance = (exploded: boolean): number => {
      const { position, target } = frameFor(1.6, exploded);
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
    const topInsetPx = 130;
    const bottomInsetPx = 110;
    const viewportHeightPx = 800;
    const bandTop = 1 - (2 * topInsetPx) / viewportHeightPx;
    const bandBottom = -1 + (2 * bottomInsetPx) / viewportHeightPx;
    const bandCenter = (bandTop + bandBottom) / 2;
    const bandHalf = ((bandTop - bandBottom) / 2) * BAND_MARGIN;
    for (const exploded of [false, true]) {
      const framing = frameFor(1.6, exploded, {
        topInsetPx,
        bottomInsetPx,
        viewportHeightPx,
      });
      const camera = cameraFor(framing, 1.6);
      for (const point of subjectPoints(exploded)) {
        const ndc = point.clone().project(camera);
        expect(Math.abs(ndc.x)).toBeLessThanOrEqual(SAFE_X_MARGIN + 1e-3);
        expect(Math.abs(ndc.y - bandCenter)).toBeLessThanOrEqual(bandHalf + 1e-3);
      }
    }
  });
});

describe("shotFraming", () => {
  it("uses the hero and exploded framings for their shots", () => {
    expect(shotFraming("hero", 1.6)).toEqual(frameFor(1.6, false));
    expect(shotFraming("exploded", 1.6)).toEqual(frameFor(1.6, true));
    expect(shotFraming("provenance", 1.6)).toEqual(frameFor(1.6, false));
  });

  it("gives the closeups their own fixed poses below the header", () => {
    const options = {
      topInsetPx: 130,
      bottomInsetPx: 110,
      viewportHeightPx: 800,
    };
    const struts = shotFraming("struts", 1.6, options);
    const roof = shotFraming("roof", 1.6, options);
    const hero = shotFraming("hero", 1.6, options);
    expect(struts.position).not.toEqual(hero.position);
    expect(roof.position).not.toEqual(hero.position);
    expect(roof.target[1]).toBeGreaterThan(struts.target[1]);
    expect(struts.fov).toBe(FRAME_FOV);

    const bandTop =
      1 - (2 * options.topInsetPx) / options.viewportHeightPx;
    const spec = roofSpec(getBuilding());
    // The struts closeup fits the whole pavilion below the header, so the
    // header sits over paper.
    const strutsCamera = cameraFor(struts, 1.6);
    const strutsOrnamentTop = new THREE.Vector3(
      0,
      spec.ridgeY + spec.ornamentHeight,
      0,
    ).project(strutsCamera);
    expect(strutsOrnamentTop.y).toBeLessThan(bandTop);
    for (const x of [-spec.eaveHalf, spec.eaveHalf]) {
      for (const z of [-spec.eaveHalf, spec.eaveHalf]) {
        const eave = new THREE.Vector3(
          x,
          spec.eaveY + spec.cornerLift,
          z,
        ).project(strutsCamera);
        expect(eave.y).toBeLessThan(bandTop);
      }
    }
    // The pillar and struts are in view.
    const strutsCenter = new THREE.Vector3(
      0,
      p(getBuilding(), "pillar.height") + p(getBuilding(), "floor.zoneHeight") * 0.35,
      0,
    ).project(strutsCamera);
    expect(Math.abs(strutsCenter.y)).toBeLessThan(1);
    expect(strutsCenter.y).toBeLessThan(bandTop);
    // The roof closeup keeps the ridge ornament below the header.
    const roofCamera = cameraFor(roof, 1.6);
    const roofOrnamentTop = new THREE.Vector3(
      0,
      spec.ridgeY + spec.ornamentHeight,
      0,
    ).project(roofCamera);
    expect(roofOrnamentTop.y).toBeLessThan(bandTop);
  });
});
