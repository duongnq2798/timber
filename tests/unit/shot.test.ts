import { describe, expect, it } from "vitest";
import { parseFinish, parseShot, shotState } from "@/lib/shot";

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

describe("?finish= finish tab parameter", () => {
  it("accepts the three finish tabs", () => {
    expect(parseFinish("?finish=wooden")).toBe("wooden");
    expect(parseFinish("?finish=materials")).toBe("materials");
    expect(parseFinish("?finish=heritage")).toBe("heritage");
    expect(parseFinish("?shot=heritage-hero&finish=materials")).toBe("materials");
  });

  it("ignores a missing, empty or unknown finish", () => {
    expect(parseFinish("")).toBeNull();
    expect(parseFinish("?finish=")).toBeNull();
    expect(parseFinish("?finish=Materials")).toBeNull();
    expect(parseFinish("?finish=gold")).toBeNull();
  });

  it("keeps the heritage shots on the Hoàn thiện tab", () => {
    expect(shotState("heritage-hero").finish).toBe("heritage");
    expect(shotState("lookdev").finish).toBe("heritage");
  });
});
