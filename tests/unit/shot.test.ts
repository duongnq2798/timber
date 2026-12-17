import { describe, expect, it } from "vitest";
import { parseShot, shotState } from "@/lib/shot";

describe("deterministic capture contract", () => {
  it("parses the five shot names", () => {
    expect(parseShot("?shot=hero")).toBe("hero");
    expect(parseShot("?shot=struts")).toBe("struts");
    expect(parseShot("?shot=roof")).toBe("roof");
    expect(parseShot("?shot=exploded")).toBe("exploded");
    expect(parseShot("?shot=provenance")).toBe("provenance");
    expect(parseShot("?shot=heritage-lotus")).toBe("heritage-lotus");
    expect(parseShot("?shot=heritage-shrine")).toBe("heritage-shrine");
  });

  it("ignores missing or unknown shots", () => {
    expect(parseShot("")).toBeNull();
    expect(parseShot("?shot=nope")).toBeNull();
  });

  it("sets the mode and shading each shot needs", () => {
    expect(shotState("hero")).toMatchObject({
      mode: "overview",
      shading: "material",
    });
    expect(shotState("exploded")).toMatchObject({
      mode: "explode",
      explodeT: 1,
    });
    expect(shotState("provenance")).toMatchObject({
      mode: "overview",
      shading: "provenance",
    });
    expect(shotState("heritage-lotus")).toMatchObject({
      mode: "overview",
      shading: "material",
      finish: "heritage",
    });
    expect(shotState("heritage-shrine")).toMatchObject({
      mode: "overview",
      shading: "material",
      finish: "heritage",
    });
  });

  it("closes panels for every shot", () => {
    for (const shot of ["hero", "struts", "roof", "exploded", "provenance"] as const) {
      const state = shotState(shot);
      expect(state.selectedPartId).toBeNull();
      expect(state.partsDrawerOpen).toBe(false);
      expect(state.infoOpen).toBe(false);
      expect(state.uiHidden).toBe(false);
    }
  });
});
