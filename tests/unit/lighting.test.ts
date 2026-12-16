import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildingBounds } from "@/geometry/extents";
import { SUN_POSITION, shadowFrustumFor } from "@/scene/Lighting";
import { boxCorners } from "@/scene/camera";

describe("Light Studio shadow frustum", () => {
  it("covers the whole scene (including the exploded stack) with a tight frustum", () => {
    const frustum = shadowFrustumFor();
    expect(frustum.mapSize).toBeGreaterThanOrEqual(2048);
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
