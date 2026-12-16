import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  FRAME_FOV,
  HERO_EYE_RISE,
  HERO_RIGHT_BIAS,
  boxCorners,
  frameFor,
  shotFraming,
  subjectBounds,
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
        for (const corner of boxCorners(subjectBounds(exploded))) {
          const ndc = corner.clone().project(camera);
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

  it("keeps the hero eye between 5 and 7 metres", () => {
    const { position } = frameFor(1.6, false);
    expect(position[1]).toBeGreaterThanOrEqual(5);
    expect(position[1]).toBeLessThanOrEqual(7);
  });

  it("centres the pagoda on a portrait frame", () => {
    const camera = cameraFor(frameFor(0.46, false), 0.46);
    const ndc = subjectCenter(false).clone().project(camera);
    expect(Math.abs(ndc.x)).toBeLessThan(0.05);
    expect(Math.abs(ndc.y)).toBeLessThan(0.05);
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
    expect(exploded.position[1] - exploded.target[1]).toBeCloseTo(
      HERO_EYE_RISE,
      6,
    );
    expect(flat.position[1] - flat.target[1]).toBeCloseTo(HERO_EYE_RISE, 6);
  });

  it("is deterministic", () => {
    expect(frameFor(1.6, true)).toEqual(frameFor(1.6, true));
  });
});

describe("shotFraming", () => {
  it("uses the hero and exploded framings for their shots", () => {
    expect(shotFraming("hero", 1.6)).toEqual(frameFor(1.6, false));
    expect(shotFraming("exploded", 1.6)).toEqual(frameFor(1.6, true));
    expect(shotFraming("provenance", 1.6)).toEqual(frameFor(1.6, false));
  });

  it("gives the closeups their own fixed poses", () => {
    const struts = shotFraming("struts", 1.6);
    const roof = shotFraming("roof", 1.6);
    const hero = shotFraming("hero", 1.6);
    expect(struts.position).not.toEqual(hero.position);
    expect(roof.position).not.toEqual(hero.position);
    expect(roof.target[1]).toBeGreaterThan(struts.target[1]);
    expect(struts.fov).toBe(FRAME_FOV);
  });
});
