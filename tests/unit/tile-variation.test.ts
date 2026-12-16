import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  TILE_VARIATION,
  applyTileVariation,
  tileTint,
} from "@/geometry/tileVariation";

describe("tile variation", () => {
  it("keeps every channel within the spec's ±12% range around white", () => {
    const [low, high] = TILE_VARIATION.valueRange;
    expect(low).toBe(0.88);
    expect(high).toBe(1.12);
    for (let index = 0; index < 400; index += 1) {
      const color = tileTint(index);
      for (const channel of [color.r, color.g, color.b]) {
        expect(channel).toBeGreaterThanOrEqual(low - 1e-9);
        expect(channel).toBeLessThanOrEqual(high + 1e-9);
      }
    }
  });

  it("is deterministic per tile index and varies across tiles", () => {
    const first = tileTint(42);
    const second = tileTint(42);
    expect(first.r).toBe(second.r);
    expect(first.g).toBe(second.g);
    expect(first.b).toBe(second.b);

    const seen = new Set<string>();
    for (let index = 0; index < 40; index += 1) {
      const color = tileTint(index);
      seen.add(`${color.r.toFixed(4)},${color.g.toFixed(4)},${color.b.toFixed(4)}`);
    }
    expect(seen.size).toBeGreaterThan(30);
  });

  it("is not a flat white multiplier", () => {
    const color = tileTint(0);
    expect(color.r === 1 && color.g === 1 && color.b === 1).toBe(false);
  });

  it("stays in the warm terracotta family (red >= green >= blue) on every tile", () => {
    for (let index = 0; index < 400; index += 1) {
      const color = tileTint(index);
      expect(color.r).toBeGreaterThanOrEqual(color.g - 1e-9);
      expect(color.g).toBeGreaterThanOrEqual(color.b - 1e-9);
    }
  });

  it("writes instanceColor onto an InstancedMesh", () => {
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial(),
      6,
    );
    expect(mesh.instanceColor).toBeNull();
    applyTileVariation(mesh);
    expect(mesh.instanceColor).not.toBeNull();
    const color = new THREE.Color();
    mesh.getColorAt(3, color);
    const expected = tileTint(3);
    expect(color.r).toBeCloseTo(expected.r, 6);
    expect(color.g).toBeCloseTo(expected.g, 6);
    expect(color.b).toBeCloseTo(expected.b, 6);
  });
});
