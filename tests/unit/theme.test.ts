import { describe, expect, it } from "vitest";
import { PALETTE, SCENE, contrastRatio } from "@/lib/theme";

describe("Đồng lúa theme", () => {
  it("exposes exactly the nine palette tokens from the constraints", () => {
    expect(PALETTE).toEqual({
      haze: "#F3F1E4",
      straw: "#EADBB8",
      riceRipe: "#CFC75A",
      riceYoung: "#86B43C",
      bank: "#3E6E2B",
      earth: "#C4865C",
      earthDeep: "#9A5F40",
      plum: "#6A2D5C",
      ink: "#26281C",
    });
  });

  it("reaches WCAG AA on the documented text pairs", () => {
    expect(contrastRatio(PALETTE.ink, PALETTE.haze)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(PALETTE.ink, PALETTE.straw)).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(PALETTE.ink, PALETTE.riceYoung),
    ).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FFFFFF", PALETTE.earthDeep)).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(contrastRatio(PALETTE.haze, PALETTE.plum)).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it("exposes the scene sky, sun and Nắng sớm colours", () => {
    expect(SCENE).toEqual({
      skyHorizon: "#C9D6BD",
      skyZenith: "#DCE3D0",
      sunDay: "#FFF3D6",
      sunDusk: "#FFB86B",
      sunMorning: "#FFD9A0",
      shadowTint: "#4A5A5E",
      hazeWarm: "#EAD9B8",
    });
  });
});
