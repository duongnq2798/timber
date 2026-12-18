import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onCameraReset } from "@/scene/camera";
import { easeOutCubic } from "@/scene/assembly";
import {
  EXPLODE_ANIMATION_MS,
  INITIAL_TIMBER_STATE,
  useTimber,
} from "@/lib/store";

beforeEach(() => {
  useTimber.setState({ ...INITIAL_TIMBER_STATE });
});

afterEach(() => {
  // Stop any pending explode animation before restoring globals.
  useTimber.getState().setExplodeT(0);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("TimberStore defaults", () => {
  it("starts in overview with no panel open and no forced autoplay", () => {
    const state = useTimber.getState();
    expect({
      mode: state.mode,
      shading: state.shading,
      selectedPartId: state.selectedPartId,
      partsDrawerOpen: state.partsDrawerOpen,
      infoOpen: state.infoOpen,
      buildProgress: state.buildProgress,
      buildPlaying: state.buildPlaying,
      buildSpeed: state.buildSpeed,
      buildStep: state.buildStep,
      buildTotal: state.buildTotal,
      explodeT: state.explodeT,
      lang: state.lang,
      uiHidden: state.uiHidden,
      finish: state.finish,
    }).toEqual({
      mode: "overview",
      shading: "material",
      selectedPartId: null,
      partsDrawerOpen: false,
      infoOpen: false,
      buildProgress: 1,
      buildPlaying: false,
      buildSpeed: 1,
      buildStep: 0,
      buildTotal: 0,
      explodeT: 0,
      lang: "en",
      uiHidden: false,
      finish: "wooden",
    });
  });
});

describe("mode transitions", () => {
  it("keeps overview, build and explode mutually exclusive", () => {
    useTimber.getState().setMode("build");
    expect(useTimber.getState().mode).toBe("build");
    useTimber.getState().setMode("explode");
    expect(useTimber.getState().mode).toBe("explode");
    useTimber.getState().setMode("overview");
    expect(useTimber.getState().mode).toBe("overview");
  });

  it("pauses the build when leaving build", () => {
    useTimber.getState().setMode("build");
    useTimber.getState().setBuildPlaying(true);
    expect(useTimber.getState().buildPlaying).toBe(true);
    useTimber.getState().setMode("overview");
    expect(useTimber.getState().buildPlaying).toBe(false);
  });

  it("starts the build animation when entering build", () => {
    useTimber.getState().setBuildProgress(1);
    useTimber.getState().setMode("build");
    const state = useTimber.getState();
    expect(state.mode).toBe("build");
    expect(state.buildProgress).toBe(0);
    expect(state.buildStep).toBe(0);
    expect(state.buildPlaying).toBe(true);
  });

  it("does not restart the build when setMode is called with build again", () => {
    useTimber.getState().setMode("build");
    useTimber.getState().scrubBuild(0.4);
    useTimber.getState().setMode("build");
    expect(useTimber.getState().buildProgress).toBeCloseTo(0.4, 10);
    expect(useTimber.getState().buildPlaying).toBe(false);
  });

  it("resets explodeT to 0 when leaving explode", () => {
    useTimber.getState().setMode("explode");
    useTimber.getState().setExplodeT(0.6);
    expect(useTimber.getState().explodeT).toBe(0.6);
    useTimber.getState().setMode("overview");
    expect(useTimber.getState().explodeT).toBe(0);
  });

  it("clamps explodeT into 0..1", () => {
    useTimber.getState().setExplodeT(4);
    expect(useTimber.getState().explodeT).toBe(1);
    useTimber.getState().setExplodeT(-2);
    expect(useTimber.getState().explodeT).toBe(0);
  });
});

describe("explode entry animation", () => {
  type Frame = { id: number; callback: FrameRequestCallback };

  function installAnimationClock() {
    let now = 0;
    let nextId = 1;
    const frames: Frame[] = [];
    vi.spyOn(performance, "now").mockImplementation(() => now);
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      const id = nextId;
      nextId += 1;
      frames.push({ id, callback });
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => {
      const index = frames.findIndex((frame) => frame.id === id);
      if (index >= 0) {
        frames.splice(index, 1);
      }
    });
    return {
      frames,
      advance(ms: number) {
        now = ms;
        const due = frames.splice(0, frames.length);
        for (const frame of due) {
          frame.callback(ms);
        }
      },
    };
  }

  function stubReducedMotion(reduce: boolean) {
    vi.stubGlobal("window", {
      matchMedia: (query: string) => ({
        matches: reduce && query === "(prefers-reduced-motion: reduce)",
      }),
    });
  }

  it("animates explodeT from 0 to 1 with an ease-out on entering explode", () => {
    const clock = installAnimationClock();
    useTimber.getState().setMode("explode");
    expect(useTimber.getState().explodeT).toBe(0);
    expect(clock.frames).toHaveLength(1);

    clock.advance(EXPLODE_ANIMATION_MS / 2);
    expect(useTimber.getState().explodeT).toBeCloseTo(easeOutCubic(0.5), 10);
    expect(useTimber.getState().explodeT).toBeGreaterThan(0.5);
    expect(clock.frames).toHaveLength(1);

    clock.advance(EXPLODE_ANIMATION_MS);
    expect(useTimber.getState().explodeT).toBe(1);
    expect(clock.frames).toHaveLength(0);
  });

  it("cancels the animation as soon as the slider is moved", () => {
    const clock = installAnimationClock();
    useTimber.getState().setMode("explode");
    clock.advance(EXPLODE_ANIMATION_MS / 3);
    const mid = useTimber.getState().explodeT;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);

    useTimber.getState().setExplodeT(0.25);
    expect(useTimber.getState().explodeT).toBe(0.25);
    expect(clock.frames).toHaveLength(0);

    // Time passing no longer drives the value.
    clock.advance(EXPLODE_ANIMATION_MS * 2);
    expect(useTimber.getState().explodeT).toBe(0.25);
  });

  it("jumps straight to 1 with prefers-reduced-motion", () => {
    const clock = installAnimationClock();
    stubReducedMotion(true);
    useTimber.getState().setMode("explode");
    expect(useTimber.getState().explodeT).toBe(1);
    expect(clock.frames).toHaveLength(0);
  });

  it("resets to 0 and stops the animation when leaving explode", () => {
    const clock = installAnimationClock();
    useTimber.getState().setMode("explode");
    clock.advance(EXPLODE_ANIMATION_MS / 3);
    expect(useTimber.getState().explodeT).toBeGreaterThan(0);

    useTimber.getState().setMode("overview");
    expect(useTimber.getState().explodeT).toBe(0);
    expect(clock.frames).toHaveLength(0);
    clock.advance(EXPLODE_ANIMATION_MS * 2);
    expect(useTimber.getState().explodeT).toBe(0);
  });

  it("restarts from 0 when re-entering explode mid-animation", () => {
    const clock = installAnimationClock();
    useTimber.getState().setMode("explode");
    clock.advance(EXPLODE_ANIMATION_MS / 2);
    expect(useTimber.getState().explodeT).toBeGreaterThan(0);

    useTimber.getState().setMode("build");
    expect(useTimber.getState().explodeT).toBe(0);
    useTimber.getState().setMode("explode");
    expect(useTimber.getState().explodeT).toBe(0);
    expect(clock.frames).toHaveLength(1);
  });
});

describe("UI state actions", () => {
  it("switches shading, language and UI visibility", () => {
    useTimber.getState().setShading("provenance");
    expect(useTimber.getState().shading).toBe("provenance");
    useTimber.getState().setLang("vi");
    expect(useTimber.getState().lang).toBe("vi");
    useTimber.getState().setLang("en");
    expect(useTimber.getState().lang).toBe("en");
    useTimber.getState().toggleUiHidden();
    expect(useTimber.getState().uiHidden).toBe(true);
    useTimber.getState().toggleUiHidden();
    expect(useTimber.getState().uiHidden).toBe(false);
  });

  it("defaults finish to wooden and switches between the three finishes", () => {
    expect(useTimber.getState().finish).toBe("wooden");
    useTimber.getState().setFinish("materials");
    expect(useTimber.getState().finish).toBe("materials");
    useTimber.getState().setFinish("heritage");
    expect(useTimber.getState().finish).toBe("heritage");
    useTimber.getState().setFinish("wooden");
    expect(useTimber.getState().finish).toBe("wooden");
  });

  it("selects and clears a part", () => {
    useTimber.getState().selectPart("pillar");
    expect(useTimber.getState().selectedPartId).toBe("pillar");
    useTimber.getState().selectPart(null);
    expect(useTimber.getState().selectedPartId).toBeNull();
  });

  it("keeps the parts drawer and info sheet from opening together", () => {
    useTimber.getState().setInfoOpen(true);
    expect(useTimber.getState().infoOpen).toBe(true);
    useTimber.getState().setPartsDrawerOpen(true);
    expect(useTimber.getState().partsDrawerOpen).toBe(true);
    expect(useTimber.getState().infoOpen).toBe(false);
    useTimber.getState().setInfoOpen(true);
    expect(useTimber.getState().infoOpen).toBe(true);
    expect(useTimber.getState().partsDrawerOpen).toBe(false);
  });

  it("emits a camera reset event", () => {
    let resets = 0;
    const unsubscribe = onCameraReset(() => {
      resets += 1;
    });
    useTimber.getState().resetCamera();
    expect(resets).toBe(1);
    unsubscribe();
    useTimber.getState().resetCamera();
    expect(resets).toBe(1);
  });
});

describe("build actions", () => {
  it("tracks the piece counter from the total and progress", () => {
    useTimber.getState().setBuildTotal(1640);
    useTimber.getState().setBuildProgress(0.25);
    expect(useTimber.getState().buildStep).toBe(410);
    useTimber.getState().setBuildProgress(1);
    expect(useTimber.getState().buildStep).toBe(1640);
  });

  it("accepts an exact piece count and clamps it", () => {
    useTimber.getState().setBuildTotal(412);
    useTimber.getState().setBuildProgress(0.5, 137);
    expect(useTimber.getState().buildStep).toBe(137);
    useTimber.getState().setBuildProgress(0.5, 9999);
    expect(useTimber.getState().buildStep).toBe(412);
    useTimber.getState().setBuildProgress(0.5, -3);
    expect(useTimber.getState().buildStep).toBe(0);
  });

  it("clamps progress into 0..1 and pauses while scrubbing", () => {
    useTimber.getState().setBuildPlaying(true);
    useTimber.getState().scrubBuild(0.4);
    const state = useTimber.getState();
    expect(state.buildProgress).toBeCloseTo(0.4, 10);
    expect(state.buildPlaying).toBe(false);
    useTimber.getState().setBuildProgress(3);
    expect(useTimber.getState().buildProgress).toBe(1);
    useTimber.getState().setBuildProgress(-1);
    expect(useTimber.getState().buildProgress).toBe(0);
  });

  it("restarts from the end when play is pressed again", () => {
    useTimber.getState().setBuildTotal(100);
    useTimber.getState().setBuildProgress(1);
    useTimber.getState().setBuildPlaying(true);
    const state = useTimber.getState();
    expect(state.buildProgress).toBe(0);
    expect(state.buildPlaying).toBe(true);
  });

  it("replays from the empty stage in build mode", () => {
    useTimber.getState().setMode("overview");
    useTimber.getState().setBuildProgress(1);
    useTimber.getState().replayBuild();
    const state = useTimber.getState();
    expect(state.mode).toBe("build");
    expect(state.buildProgress).toBe(0);
    expect(state.buildPlaying).toBe(true);
  });

  it("toggles play and stores speed", () => {
    useTimber.getState().setBuildProgress(0.5);
    useTimber.getState().toggleBuildPlaying();
    expect(useTimber.getState().buildPlaying).toBe(true);
    useTimber.getState().toggleBuildPlaying();
    expect(useTimber.getState().buildPlaying).toBe(false);
    useTimber.getState().setBuildSpeed(4);
    expect(useTimber.getState().buildSpeed).toBe(4);
  });
});
