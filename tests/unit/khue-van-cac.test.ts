import { describe, expect, it } from "vitest";
import { getBuilding, getSource } from "@/lib/data/load";
import { getFacts } from "@/lib/facts";
import { getTimelineEvents } from "@/lib/data/timeline";
import { citationsForParam } from "@/lib/citations";
import { getMonument } from "@/lib/monument";
import { getMonumentManifest } from "@/lib/monumentManifest";
import { presetFraming } from "@/scene/camera";
import { INITIAL_TIMBER_STATE, useTimber } from "@/lib/store";
import { handleKey } from "@/lib/shortcuts";

describe("Khuê Văn Các integration", () => {
  it("parses its building data and manifest against the shared schemas", () => {
    const building = getBuilding("khue-van-cac");
    expect(building.id).toBe("khue-van-cac");
    expect(building.params["plan.side"].value).toBe(6.8);
    expect(building.params["overall.height"].value).toBe(8.9);

    const manifest = getMonumentManifest("khue-van-cac");
    expect(manifest.parts).toHaveLength(10);
    expect(manifest.parts.map((part) => part.id)).toEqual([
      "plinth",
      "pillars",
      "lowerBeams",
      "galleryFloor",
      "balustrade",
      "upperWalls",
      "sunWindows",
      "lowerRoof",
      "upperRoof",
      "roofOrnaments",
    ]);
    expect(manifest.cameraPresets.map((preset) => preset.id)).toEqual([
      "hero",
      "roof",
      "sunWindow",
      "pillars",
    ]);
  });

  it("resolves every fact F01-F20 to at least one real source url", () => {
    const facts = getFacts("khue-van-cac");
    expect(facts.map((fact) => fact.id)).toEqual(
      Array.from({ length: 20 }, (_, index) => `F${String(index + 1).padStart(2, "0")}`),
    );
    for (const fact of facts) {
      expect(fact.sourceIds.length, fact.id).toBeGreaterThan(0);
      for (const sourceId of fact.sourceIds) {
        const source = getSource(sourceId);
        expect(source.url).toMatch(/^https?:\/\//);
      }
    }
  });

  it("resolves timeline events and every cited parameter to real citations", () => {
    const events = getTimelineEvents("khue-van-cac");
    expect(events.length).toBeGreaterThan(0);
    for (const event of events) {
      for (const sourceId of event.sourceIds) {
        expect(getSource(sourceId).id).toBe(sourceId);
      }
    }

    const manifest = getMonumentManifest("khue-van-cac");
    const keys = new Set<string>();
    for (const part of manifest.parts) {
      for (const key of [...part.paramKeys, ...(part.extraParamKeys ?? [])]) {
        keys.add(key);
      }
    }
    for (const key of keys) {
      const citations = citationsForParam(
        key as Parameters<typeof citationsForParam>[0],
        "khue-van-cac",
      );
      expect(citations.length, key).toBeGreaterThan(0);
      for (const citation of citations) {
        expect(citation.sources.length).toBeGreaterThan(0);
      }
    }
  });

  it("frames all four Khue Van Cac presets from its fixed manifest poses", () => {
    for (const preset of ["hero", "roof", "sunWindow", "pillars"]) {
      const framing = presetFraming(preset, 16 / 9, {
        monumentId: "khue-van-cac",
      });
      expect(framing.position).toHaveLength(3);
      expect(framing.target).toHaveLength(3);
      expect(framing.fov).toBeGreaterThan(0);
    }
  });

  it("sits the ground flush with its plinth and maps 1-4 to its own presets", () => {
    expect(getMonument("khue-van-cac").groundY).toBe(0);
    expect(getMonument("chua-mot-cot").groundY).toBe(-0.24);

    useTimber.setState({ ...INITIAL_TIMBER_STATE, monumentId: "khue-van-cac" });
    expect(handleKey("3")).toBe(true);
    expect(useTimber.getState().cameraPreset).toBe("sunWindow");
    expect(handleKey("4")).toBe(true);
    expect(useTimber.getState().cameraPreset).toBe("pillars");
    useTimber.setState({ ...INITIAL_TIMBER_STATE });
  });
});
