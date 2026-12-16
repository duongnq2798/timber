import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildingBounds } from "@/geometry/extents";
import {
  AMBIENT_INTENSITY,
  HEMISPHERE_INTENSITY,
  SHADOW_BIAS,
  SHADOW_MAP_SIZE,
  SHADOW_NORMAL_BIAS,
  SHADOW_RADIUS,
  SUN_INTENSITY,
  SUN_POSITION,
  TONE_MAPPING_EXPOSURE,
  shadowFrustumFor,
} from "@/scene/Lighting";
import { boxCorners } from "@/scene/camera";

describe("Light Studio shadow frustum", () => {
  it("uses the Light Studio values with the fill lifted for shade visibility", () => {
    expect(SUN_POSITION).toEqual([-23.5, 25.7, -19.7]);
    expect(SUN_INTENSITY).toBe(3.0);
    expect(HEMISPHERE_INTENSITY).toBe(2.4);
    expect(AMBIENT_INTENSITY).toBe(0.3);
    expect(SHADOW_MAP_SIZE).toBe(2048);
    expect(SHADOW_BIAS).toBe(-0.0004);
    expect(SHADOW_NORMAL_BIAS).toBe(0.02);
    expect(SHADOW_RADIUS).toBe(1.5);
    expect(TONE_MAPPING_EXPOSURE).toBe(1.05);
  });

  it("covers the whole scene (including the exploded stack) with a tight frustum", () => {
    const frustum = shadowFrustumFor();
    expect(frustum.mapSize).toBe(SHADOW_MAP_SIZE);
    expect(frustum.right).toBeGreaterThan(frustum.left);
    expect(frustum.top).toBeGreaterThan(frustum.bottom);
    expect(frustum.near).toBeGreaterThan(0);
    expect(frustum.far).toBeGreaterThan(frustum.near);

    // The orthographic extents stay well inside the old fixed ±18/20/-12 box.
    expect(frustum.right - frustum.left).toBeLessThan(36);
    expect(frustum.top - frustum.bottom).toBeLessThan(40);

    const light = new THREE.Vector3(...SUN_POSITION);
    const forward = new THREE.Vector3().subVectors(new THREE.Vector3(), light).normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const camUp = new THREE.Vector3().crossVectors(right, forward).normalize();
    for (const corner of boxCorners(buildingBounds(true))) {
      const rel = corner.clone().sub(light);
      const x = rel.dot(right);
      const y = rel.dot(camUp);
      const depth = rel.dot(forward);
      expect(x).toBeGreaterThanOrEqual(frustum.left);
      expect(x).toBeLessThanOrEqual(frustum.right);
      expect(y).toBeGreaterThanOrEqual(frustum.bottom);
      expect(y).toBeLessThanOrEqual(frustum.top);
      expect(depth).toBeGreaterThanOrEqual(frustum.near);
      expect(depth).toBeLessThanOrEqual(frustum.far);
    }
  });
});
