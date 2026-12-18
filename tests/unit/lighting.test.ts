import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildingBounds, monumentBounds } from "@/geometry/extents";
import { getBuilding } from "@/lib/data/load";
import { getMonumentManifest } from "@/lib/monumentManifest";
import {
  AMBIENT_INTENSITY,
  ENVIRONMENT_INTENSITY,
  HEMISPHERE_INTENSITY,
  SHADOW_BIAS,
  SHADOW_MAP_SIZE,
  SHADOW_NORMAL_BIAS,
  SHADOW_RADIUS,
  STUDIO_SOFTBOXES,
  SUN_INTENSITY,
  SUN_POSITION,
  TONE_MAPPING_EXPOSURE,
  shadowFrustumFor,
} from "@/scene/Lighting";
import { GROUND_Y } from "@/scene/Ground";
import { boxCorners } from "@/scene/camera";

describe("Light Studio shadow frustum", () => {
  it("uses the v0.7 soft wooden-maquette studio values", () => {
    expect(SUN_POSITION).toEqual([-14, 20, -16]);
    expect(SUN_INTENSITY).toBe(2.2);
    expect(HEMISPHERE_INTENSITY).toBe(1.0);
    expect(AMBIENT_INTENSITY).toBe(0.1);
    expect(SHADOW_MAP_SIZE).toBe(2048);
    expect(SHADOW_BIAS).toBe(-0.0005);
    expect(SHADOW_NORMAL_BIAS).toBe(0.025);
    expect(SHADOW_RADIUS).toBe(2.0);
    expect(TONE_MAPPING_EXPOSURE).toBe(0.95);
    expect(ENVIRONMENT_INTENSITY).toBe(0.4);
  });

  it("keys the model from the front 3/4 stair side, never as a backlight", () => {
    // The hero camera sits on the (-x, -z) side of the pagoda, so the key
    // light shares that hemisphere and stays above the horizon.
    expect(SUN_POSITION[0]).toBeLessThan(0);
    expect(SUN_POSITION[2]).toBeLessThan(0);
    expect(SUN_POSITION[1]).toBeGreaterThan(0);
    const [x, , z] = SUN_POSITION;
    const length = Math.hypot(x, z);
    const cameraDir = [-1 / Math.SQRT2, -1 / Math.SQRT2];
    expect((x / length) * cameraDir[0] + (z / length) * cameraDir[1]).toBeGreaterThan(0.5);
  });

  it("builds a studio softbox environment (top and two sides) and sits the ground at the pond underside", () => {
    expect(STUDIO_SOFTBOXES.length).toBeGreaterThanOrEqual(3);
    expect(STUDIO_SOFTBOXES.some((box) => box.position[1] > 8)).toBe(true);
    expect(STUDIO_SOFTBOXES.some((box) => box.position[0] < 0)).toBe(true);
    expect(STUDIO_SOFTBOXES.some((box) => box.position[0] > 0)).toBe(true);
    expect(GROUND_Y).toBeCloseTo(-0.24, 6);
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

  it("covers the ground shadow of Khue Van Cac so it never clips the frustum", () => {
    const bounds = monumentBounds("khue-van-cac", true);
    const frustum = shadowFrustumFor(SUN_POSITION, bounds);
    const light = new THREE.Vector3(...SUN_POSITION);
    const forward = new THREE.Vector3().subVectors(new THREE.Vector3(), light).normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const camUp = new THREE.Vector3().crossVectors(right, forward).normalize();
    let projected = 0;
    for (const corner of boxCorners(bounds)) {
      if (corner.y <= bounds.min.y) continue;
      const t = (bounds.min.y - corner.y) / forward.y;
      const shadow = corner.clone().addScaledVector(forward, t);
      projected += 1;
      const rel = shadow.clone().sub(light);
      expect(rel.dot(right)).toBeGreaterThanOrEqual(frustum.left);
      expect(rel.dot(right)).toBeLessThanOrEqual(frustum.right);
      expect(rel.dot(camUp)).toBeGreaterThanOrEqual(frustum.bottom);
      expect(rel.dot(camUp)).toBeLessThanOrEqual(frustum.top);
      expect(rel.dot(forward)).toBeGreaterThanOrEqual(frustum.near);
      expect(rel.dot(forward)).toBeLessThanOrEqual(frustum.far);
    }
    expect(projected).toBeGreaterThan(0);
  });

  it("does not accumulate explode offsets when bounding a generic monument", () => {
    const params = getBuilding("khue-van-cac").params;
    const baseTop = params["overall.height"]?.value ?? 9;
    const offsets = getMonumentManifest("khue-van-cac").parts.map(
      (part) => part.explodeOffset[1],
    );
    const expectedTop = baseTop + Math.max(0, ...offsets);
    const bounds = monumentBounds("khue-van-cac", true);
    expect(bounds.max.y).toBeCloseTo(expectedTop, 6);
    expect(bounds.max.y).toBeLessThan(baseTop + offsets.reduce((sum, o) => sum + Math.max(0, o), 0));
  });
});
