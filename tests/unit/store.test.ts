import { beforeEach, describe, expect, it } from "vitest";
import { useView } from "@/lib/store";

const DEFAULTS = {
  lang: "vi" as const,
  eraId: "today",
  exploded: false,
  selectedPart: null,
  lighting: "day" as const,
};

beforeEach(() => {
  useView.setState(DEFAULTS);
});

describe("view store", () => {
  it("starts with the documented defaults", () => {
    const s = useView.getState();
    expect({
      lang: s.lang,
      eraId: s.eraId,
      exploded: s.exploded,
      selectedPart: s.selectedPart,
      lighting: s.lighting,
    }).toEqual(DEFAULTS);
  });

  it("throws on an unknown era and leaves state unchanged", () => {
    const before = useView.getState();
    expect(() => useView.getState().setEra("nope")).toThrow();
    const after = useView.getState();
    expect(after.eraId).toBe(before.eraId);
    expect(after.exploded).toBe(before.exploded);
    expect(after.selectedPart).toBe(before.selectedPart);
  });

  it("toggles exploded twice back to false", () => {
    useView.getState().toggleExploded();
    expect(useView.getState().exploded).toBe(true);
    useView.getState().toggleExploded();
    expect(useView.getState().exploded).toBe(false);
  });

  it("resets explode and selection when the era changes", () => {
    useView.getState().toggleExploded();
    useView.getState().selectPart("pillar");
    useView.getState().setEra("destroyed");
    const s = useView.getState();
    expect(s.eraId).toBe("destroyed");
    expect(s.exploded).toBe(false);
    expect(s.selectedPart).toBeNull();
  });

  it("switches language and lighting", () => {
    useView.getState().setLang("en");
    expect(useView.getState().lang).toBe("en");
    useView.getState().setLighting("dusk");
    expect(useView.getState().lighting).toBe("dusk");
  });
});
