import { describe, expect, it } from "vitest";
import { GROUND_SEED, moundGeometry } from "@/scene/Ground";

describe("horizon mounds", () => {
  it("builds a merged mound geometry with positions", () => {
    const geometry = moundGeometry(GROUND_SEED);
    expect(geometry).not.toBeNull();
    expect(geometry?.getAttribute("position")).toBeDefined();
    expect(geometry?.getAttribute("position").count).toBeGreaterThan(0);
  });

  it("is deterministic for a seed", () => {
    const first = moundGeometry(7)?.getAttribute("position").array;
    const second = moundGeometry(7)?.getAttribute("position").array;
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect(Array.from(first ?? [])).toEqual(Array.from(second ?? []));
  });
});
