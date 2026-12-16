import { describe, expect, it } from "vitest";
import { SCENE, contrastRatio } from "@/lib/theme";

describe("scene material tokens", () => {
  it("keeps only the tokens still consumed by geometry", () => {
    expect(Object.keys(SCENE).sort()).toEqual(
      [
        "gold",
        "lawnDeep",
        "lawnLight",
        "lacquerRed",
        "moss",
        "roofTile",
        "stone",
      ].sort(),
    );
  });

  it("has no night / Đêm rằm tokens left", () => {
    const text = JSON.stringify(SCENE);
    for (const token of [
      "nightZenith",
      "nightHorizon",
      "duskGlow",
      "moon",
      "lantern",
      "waterDark",
      "groundNight",
      "silhouette",
      "fog",
    ]) {
      expect(text).not.toContain(token);
    }
  });

  it("computes WCAG contrast ratios", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 1);
    expect(contrastRatio("#3A2213", "#EFE6D3")).toBeGreaterThanOrEqual(4.5);
  });
});
