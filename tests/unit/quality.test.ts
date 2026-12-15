import { describe, expect, it } from "vitest";
import {
  HIGH_TIER_MAX_DPR,
  LOW_TIER_FPS,
  LOW_TIER_MAX_DPR,
  aoEnabled,
  bloomEnabled,
  maxDpr,
  pickTier,
  reflectionsEnabled,
} from "@/scene/quality";

describe("quality tiers", () => {
  it("keeps a desktop scene on the high tier at 40 fps or more", () => {
    expect(pickTier(60, false)).toBe("high");
    expect(pickTier(LOW_TIER_FPS, false)).toBe("high");
  });

  it("drops a desktop scene below 40 fps to the low tier", () => {
    expect(pickTier(39.9, false)).toBe("low");
    expect(pickTier(20, false)).toBe("low");
    expect(pickTier(0, false)).toBe("low");
  });

  it("starts mobile on the low tier whatever the frame rate", () => {
    expect(pickTier(60, true)).toBe("low");
    expect(pickTier(120, true)).toBe("low");
  });

  it("caps the device pixel ratio at 1.5 on high and 1 on low", () => {
    expect(HIGH_TIER_MAX_DPR).toBe(1.5);
    expect(LOW_TIER_MAX_DPR).toBe(1);
    expect(maxDpr("high")).toBe(1.5);
    expect(maxDpr("low")).toBe(1);
  });

  it("turns ambient occlusion, bloom and reflections off on the low tier", () => {
    expect(aoEnabled("high")).toBe(true);
    expect(aoEnabled("low")).toBe(false);
    expect(bloomEnabled("high")).toBe(true);
    expect(bloomEnabled("low")).toBe(false);
    expect(reflectionsEnabled("high")).toBe(true);
    expect(reflectionsEnabled("low")).toBe(false);
  });
});
