import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { FRAME_FOV, frameFor } from "@/scene/camera";
import { buildingBounds } from "@/geometry/extents";
import {
  LABEL_GAP,
  explodedLabelAnchors,
  separateLabelYs,
} from "@/scene/labels";

const ASPECTS = [0.46, 1.0, 1.6, 2.2];

function corners(exploded: boolean): THREE.Vector3[] {
  const box = buildingBounds(exploded);
  const { min, max } = box;
  const result: THREE.Vector3[] = [];
  for (const x of [min.x, max.x]) {
    for (const y of [min.y, max.y]) {
      for (const z of [min.z, max.z]) {
        result.push(new THREE.Vector3(x, y, z));
      }
    }
  }
  return result;
}

function cameraFor(aspect: number, exploded: boolean): THREE.PerspectiveCamera {
  const framing = frameFor(aspect, exploded);
  const camera = new THREE.PerspectiveCamera(framing.fov, aspect, 0.1, 5000);
  camera.position.set(...framing.position);
  camera.lookAt(new THREE.Vector3(...framing.target));
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  return camera;
}

describe("frameFor", () => {
  it("returns the shared field of view", () => {
    expect(frameFor(1, false).fov).toBe(FRAME_FOV);
  });

  it("frames the whole building inside NDC ±0.92 for every aspect", () => {
    for (const aspect of ASPECTS) {
      for (const exploded of [false, true]) {
        const camera = cameraFor(aspect, exploded);
        for (const corner of corners(exploded)) {
          const ndc = corner.clone().project(camera);
          expect(Math.abs(ndc.x)).toBeLessThanOrEqual(0.92 + 1e-6);
          expect(Math.abs(ndc.y)).toBeLessThanOrEqual(0.92 + 1e-6);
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
