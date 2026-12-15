import { create } from "zustand";
import type { PartId } from "@/geometry/parts";
import { shouldAutoplay, stepForProgress } from "@/scene/assembly";
import type { Lang } from "./data/schema";
import { DEFAULT_ERA_ID, getEra } from "./timeline";

/**
 * The "Dựng chùa" build state, shared by the assembly, the controls and the
 * scene's lantern finale. `progress` runs 0..1; `step` and `total` are the
 * piece counter ("412 / 1 640 cấu kiện"). Readers default to a completed
 * build when the state is missing.
 */
export type BuildState = {
  progress: number;
  playing: boolean;
  step: number;
  total: number;
};

export type BuildSpeed = 0.5 | 1 | 2 | 4;

export type ViewState = {
  lang: Lang;
  eraId: string;
  exploded: boolean;
  selectedPart: PartId | null;
  lighting: "day" | "dusk";
  build: BuildState;
  buildSpeed: BuildSpeed;
};

type ViewActions = {
  setLang(lang: Lang): void;
  setEra(id: string): void;
  toggleExploded(): void;
  selectPart(id: PartId | null): void;
  setLighting(lighting: "dusk" | "day"): void;
  setBuildProgress(progress: number, step?: number): void;
  setBuildTotal(total: number): void;
  setBuildPlaying(playing: boolean): void;
  toggleBuildPlaying(): void;
  startBuild(): void;
  resetBuild(): void;
  scrubBuild(progress: number): void;
  setBuildSpeed(speed: BuildSpeed): void;
  /** Apply the client-only build state once, right after mount. */
  hydrateBuild(): void;
};

export const DEFAULT_BUILD: BuildState = {
  progress: 1,
  playing: false,
  step: 0,
  total: 0,
};

/** Session flag: the "Dựng chùa" autoplay happens once per browser session. */
export const BUILD_AUTOPLAY_KEY = "timber.build.autoplayed.v1";

/**
 * The build's first state. A first visit starts empty and playing, so the
 * finished pagoda never paints before the assembly begins; a repeat visit (or
 * reduced motion) starts complete.
 */
export function initialBuildState(
  seen: boolean,
  reducedMotion: boolean,
): BuildState {
  const autoplay = shouldAutoplay(seen, reducedMotion);
  return {
    progress: autoplay ? 0 : 1,
    playing: autoplay,
    step: 0,
    total: 0,
  };
}

function clientBuildState(): BuildState {
  if (typeof window === "undefined") {
    return { ...DEFAULT_BUILD };
  }
  let seen = false;
  try {
    seen = window.sessionStorage.getItem(BUILD_AUTOPLAY_KEY) === "1";
  } catch {
    seen = false;
  }
  const reducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return initialBuildState(seen, reducedMotion);
}

/** Guards `hydrateBuild` so it runs at most once per client session. */
let buildHydrated = false;

function clamp01(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

function clampStep(step: number, total: number): number {
  const rounded = Math.max(0, Math.round(step));
  return total > 0 ? Math.min(total, rounded) : rounded;
}

export const useView = create<ViewState & ViewActions>((set, get) => ({
  lang: "vi",
  eraId: DEFAULT_ERA_ID,
  exploded: false,
  selectedPart: null,
  lighting: "day",
  // The server and the first client render must agree, so start from the
  // completed build; the client-only state (sessionStorage / reduced motion)
  // is applied by `hydrateBuild` right after mount.
  build: { ...DEFAULT_BUILD },
  buildSpeed: 1,

  setLang: (lang) => set({ lang }),

  setEra: (id) => {
    // Throws on an unknown id before touching state, so a bad id is a no-op.
    getEra(id);
    set({ eraId: id, exploded: false, selectedPart: null });
  },

  toggleExploded: () =>
    set((state) => {
      // Exploding a half-built pagoda would mix two animations; the toggle
      // stays inert until the build has finished.
      if (state.build.playing || state.build.progress < 1) {
        return state;
      }
      return { exploded: !state.exploded };
    }),

  selectPart: (selectedPart) => set({ selectedPart }),

  setLighting: (lighting) => set({ lighting }),

  setBuildProgress: (progress, step) =>
    set((state) => {
      const next = clamp01(progress);
      return {
        build: {
          ...state.build,
          progress: next,
          step:
            step === undefined
              ? stepForProgress(next, state.build.total)
              : clampStep(step, state.build.total),
        },
      };
    }),

  setBuildTotal: (total) =>
    set((state) => {
      const next = Math.max(0, Math.round(total));
      return {
        build: {
          ...state.build,
          total: next,
          step: stepForProgress(state.build.progress, next),
        },
      };
    }),

  setBuildPlaying: (playing) =>
    set((state) => {
      // Pressing play at the end restarts the build from the empty stage.
      if (playing && state.build.progress >= 1) {
        return {
          build: { ...state.build, progress: 0, step: 0, playing: true },
          exploded: false,
        };
      }
      return { build: { ...state.build, playing } };
    }),

  toggleBuildPlaying: () => {
    get().setBuildPlaying(!get().build.playing);
  },

  startBuild: () =>
    set((state) => ({
      build: { ...state.build, progress: 0, step: 0, playing: true },
      exploded: false,
    })),

  resetBuild: () =>
    set((state) => ({
      build: { ...state.build, progress: 0, step: 0, playing: false },
      exploded: false,
    })),

  scrubBuild: (progress) =>
    set((state) => {
      const next = clamp01(progress);
      return {
        build: {
          ...state.build,
          progress: next,
          step: stepForProgress(next, state.build.total),
          playing: false,
        },
        exploded: false,
      };
    }),

  setBuildSpeed: (buildSpeed) => set({ buildSpeed }),

  hydrateBuild: () => {
    if (buildHydrated) {
      return;
    }
    buildHydrated = true;
    set((state) => {
      const next = clientBuildState();
      // Never clobber a total the census has already measured; recompute the
      // counter for the hydrated progress instead.
      const total = state.build.total;
      return {
        build: {
          ...next,
          total,
          step: total > 0 ? stepForProgress(next.progress, total) : next.step,
        },
      };
    });
  },
}));

/** Reset the one-shot hydration guard. Tests only. */
export function resetBuildHydrationForTests(): void {
  buildHydrated = false;
}
