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

  it("exposes the đêm rằm palette and the retained daylight tokens", () => {
    expect(SCENE).toEqual({
      nightZenith: "#0B1230",
      nightHorizon: "#2A2D58",
      duskGlow: "#6E4A6A",
      moon: "#FFF1D0",
      moonLight: "#9FB4E6",
      fog: "#161A36",
      lantern: "#FFB45A",
      interiorGlow: "#FFC77A",
      lacquerRed: "#9E2B25",
      gold: "#D4A24C",
      roofTile: "#5A2E22",
      stone: "#8E8A80",
      moss: "#4F5A3A",
      waterDark: "#07121A",
      groundNight: "#1A2216",
      silhouette: "#121828",
      skyHorizon: "#F6E2B8",
      skyZenith: "#A9C6C8",
      sunDay: "#FFF3D6",
      sunDusk: "#FFB86B",
      sunMorning: "#FFD9A0",
      shadowTint: "#3E5A5C",
      hazeWarm: "#EFE3C8",
      lawnDeep: "#8FB04A",
      lawnLight: "#A9BF5A",
      pathEarth: "#C4865C",
      pathEdge: "#A8714E",
    });
  });
});
