import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  FRAME_FOV,
  HERO_EYE_RISE,
  boxCorners,
  frameFor,
  subjectBounds,
} from "@/scene/camera";
import {
  LABEL_GAP,
  explodedLabelAnchors,
  separateLabelYs,
} from "@/scene/labels";

const ASPECTS = [0.46, 1.0, 1.6, 2.2];

function cameraFor(aspect: number, exploded: boolean): THREE.PerspectiveCamera {
  const framing = frameFor(aspect, exploded);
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

  it("keeps the pagoda subject inside NDC ±0.95 for every aspect", () => {
    for (const aspect of ASPECTS) {
      for (const exploded of [false, true]) {
        const camera = cameraFor(aspect, exploded);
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

  it("puts the pagoda on the right third of a landscape frame", () => {
    const camera = cameraFor(1.6, false);
    const ndc = subjectCenter(false).clone().project(camera);
    expect(ndc.x).toBeGreaterThan(0.3);
    expect(ndc.x).toBeLessThan(0.55);
  });

  it("centres the pagoda on a portrait frame", () => {
    const camera = cameraFor(0.46, false);
    const ndc = subjectCenter(false).clone().project(camera);
    expect(Math.abs(ndc.x)).toBeLessThan(0.05);
  });

  it("lifts the pagoda above the mobile dock on a portrait frame", () => {
    const camera = cameraFor(0.46, false);
    const ndc = subjectCenter(false).clone().project(camera);
    // The dock covers the bottom ~45%, so the pagoda centre must sit high.
    expect(ndc.y).toBeGreaterThan(0.25);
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

describe("exploded labels", () => {
  it("keeps every label at least LABEL_GAP apart", () => {
    const resolved = separateLabelYs(explodedLabelAnchors());
    const ys = [...resolved.values()].sort((a, b) => a - b);

    expect(ys).toHaveLength(explodedLabelAnchors().length);
    for (let i = 1; i < ys.length; i += 1) {
      expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(LABEL_GAP - 1e-9);
    }
  });

  it("separates the pond and stair labels, which share a low height", () => {
    const anchors = explodedLabelAnchors();
    const resolved = separateLabelYs(anchors);
    const pond = resolved.get("pond");
    const steps = resolved.get("steps");
    expect(pond).toBeDefined();
    expect(steps).toBeDefined();
    expect(Math.abs((steps ?? 0) - (pond ?? 0))).toBeGreaterThanOrEqual(
      LABEL_GAP - 1e-9,
    );
  });

  it("never pulls a label below its part", () => {
    const anchors = explodedLabelAnchors();
    const resolved = separateLabelYs(anchors);
    for (const anchor of anchors) {
      expect(resolved.get(anchor.id)).toBeGreaterThanOrEqual(anchor.desiredY);
    }
  });
});
