import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_BUILD, initialBuildState, useView } from "@/lib/store";

const DEFAULTS = {
  lang: "vi" as const,
  eraId: "today",
  exploded: false,
  selectedPart: null,
  lighting: "day" as const,
};

beforeEach(() => {
  useView.setState({
    ...DEFAULTS,
    build: { ...DEFAULT_BUILD },
    buildSpeed: 1,
  });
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

describe("build state", () => {
  it("starts complete, so readers that ignore the build see the whole pagoda", () => {
    const { build, buildSpeed } = useView.getState();
    expect(build).toEqual({ progress: 1, playing: false, step: 0, total: 0 });
    expect(buildSpeed).toBe(1);
  });

  it("starts a replay from the empty stage and clears the explode", () => {
    useView.setState({ exploded: true });
    useView.getState().startBuild();
    const { build, exploded } = useView.getState();
    expect(build).toEqual({ progress: 0, playing: true, step: 0, total: 0 });
    expect(exploded).toBe(false);
  });

  it("resets to the empty stage and pauses", () => {
    useView.getState().setBuildProgress(0.5, 20);
    useView.getState().resetBuild();
    const { build } = useView.getState();
    expect(build.progress).toBe(0);
    expect(build.playing).toBe(false);
    expect(build.step).toBe(0);
  });

  it("tracks the piece counter from the total and the progress", () => {
    useView.getState().setBuildTotal(1640);
    useView.getState().setBuildProgress(0.25);
    expect(useView.getState().build.step).toBe(410);
    useView.getState().setBuildProgress(1);
    expect(useView.getState().build.step).toBe(1640);
  });

  it("accepts an exact piece count from the scene census", () => {
    useView.getState().setBuildTotal(412);
    useView.getState().setBuildProgress(0.5, 137);
    expect(useView.getState().build.step).toBe(137);
    // Never past the total, never negative.
    useView.getState().setBuildProgress(0.5, 9999);
    expect(useView.getState().build.step).toBe(412);
    useView.getState().setBuildProgress(0.5, -3);
    expect(useView.getState().build.step).toBe(0);
  });

  it("clamps the progress into 0..1", () => {
    useView.getState().setBuildProgress(3);
    expect(useView.getState().build.progress).toBe(1);
    useView.getState().setBuildProgress(-1);
    expect(useView.getState().build.progress).toBe(0);
  });

  it("pauses while scrubbing", () => {
    useView.getState().startBuild();
    useView.getState().setBuildTotal(100);
    useView.getState().scrubBuild(0.4);
    const { build } = useView.getState();
    expect(build.playing).toBe(false);
    expect(build.progress).toBeCloseTo(0.4, 10);
    expect(build.step).toBe(40);
  });

  it("restarts from the end when play is pressed again", () => {
    useView.getState().setBuildTotal(100);
    useView.getState().setBuildPlaying(true);
    const { build } = useView.getState();
    expect(build.progress).toBe(0);
    expect(build.playing).toBe(true);
  });

  it("toggles playing", () => {
    useView.getState().setBuildTotal(100);
    useView.getState().scrubBuild(0.5);
    useView.getState().toggleBuildPlaying();
    expect(useView.getState().build.playing).toBe(true);
    useView.getState().toggleBuildPlaying();
    expect(useView.getState().build.playing).toBe(false);
  });

  it("refuses to explode while the pagoda is still going up", () => {
    useView.getState().setBuildTotal(100);
    useView.getState().scrubBuild(0.5);
    useView.getState().toggleExploded();
    expect(useView.getState().exploded).toBe(false);

    useView.getState().setBuildProgress(1);
    useView.getState().toggleExploded();
    expect(useView.getState().exploded).toBe(true);
  });

  it("stores the playback speed", () => {
    useView.getState().setBuildSpeed(4);
    expect(useView.getState().buildSpeed).toBe(4);
  });
});

describe("initial build state", () => {
  it("starts empty and playing on a first visit", () => {
    expect(initialBuildState(false, false)).toEqual({
      progress: 0,
      playing: true,
      step: 0,
      total: 0,
    });
  });

  it("starts complete on a repeat visit", () => {
    expect(initialBuildState(true, false)).toEqual(DEFAULT_BUILD);
  });

  it("starts complete, paused, when reduced motion is set", () => {
    expect(initialBuildState(false, true)).toEqual(DEFAULT_BUILD);
    expect(initialBuildState(true, true)).toEqual(DEFAULT_BUILD);
  });
});
