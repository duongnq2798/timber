import { create } from "zustand";
import type { PartId } from "@/geometry/parts";
import { stepForProgress } from "@/scene/assembly";
import { emitCameraReset } from "@/scene/camera";
import type { Lang } from "./data/schema";

export type ViewMode = "overview" | "build" | "explode";
export type ShadingMode = "material" | "provenance";
export type PartProvenance = "sourced" | "partial" | "estimated";
export type BuildSpeed = 0.5 | 1 | 2 | 4;

export interface TimberStore {
  mode: ViewMode;
  shading: ShadingMode;
  selectedPartId: PartId | null;
  partsDrawerOpen: boolean;
  infoOpen: boolean;
  buildProgress: number; // 0..1
  buildPlaying: boolean;
  buildSpeed: 0.5 | 1 | 2 | 4;
  buildStep: number;
  buildTotal: number;
  explodeT: number; // 0..1
  lang: "vi" | "en";
  uiHidden: boolean;
}

type TimberActions = {
  setMode(mode: ViewMode): void;
  setShading(shading: ShadingMode): void;
  selectPart(id: PartId | null): void;
  setPartsDrawerOpen(open: boolean): void;
  togglePartsDrawer(): void;
  setInfoOpen(open: boolean): void;
  toggleInfo(): void;
  setBuildProgress(progress: number, step?: number): void;
  setBuildTotal(total: number): void;
  setBuildPlaying(playing: boolean): void;
  toggleBuildPlaying(): void;
  replayBuild(): void;
  scrubBuild(progress: number): void;
  setBuildSpeed(speed: BuildSpeed): void;
  setExplodeT(t: number): void;
  setLang(lang: Lang): void;
  setUiHidden(hidden: boolean): void;
  toggleUiHidden(): void;
  resetCamera(): void;
};

export type TimberState = TimberStore & TimberActions;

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

export const INITIAL_TIMBER_STATE: TimberStore = {
  mode: "overview",
  shading: "material",
  selectedPartId: null,
  partsDrawerOpen: false,
  infoOpen: false,
  // No forced autoplay: the build opens on the completed pagoda, paused.
  buildProgress: 1,
  buildPlaying: false,
  buildSpeed: 1,
  buildStep: 0,
  buildTotal: 0,
  explodeT: 0,
  lang: "vi",
  uiHidden: false,
};

export const useTimber = create<TimberState>((set, get) => ({
  ...INITIAL_TIMBER_STATE,

  setMode: (mode) =>
    set((state) => {
      if (state.mode === mode) {
        return state;
      }
      const next: Partial<TimberStore> = { mode };
      // Leaving build pauses the build.
      if (state.mode === "build") {
        next.buildPlaying = false;
      }
      // Leaving explode resets explodeT to 0 so overview and build always
      // show the assembled pagoda.
      if (state.mode === "explode") {
        next.explodeT = 0;
      }
      return next;
    }),

  setShading: (shading) => set({ shading }),

  selectPart: (selectedPartId) => set({ selectedPartId }),

  setPartsDrawerOpen: (open) =>
    set(open ? { partsDrawerOpen: true, infoOpen: false } : { partsDrawerOpen: false }),

  togglePartsDrawer: () => {
    get().setPartsDrawerOpen(!get().partsDrawerOpen);
  },

  setInfoOpen: (open) =>
    set(open ? { infoOpen: true, partsDrawerOpen: false } : { infoOpen: false }),

  toggleInfo: () => {
    get().setInfoOpen(!get().infoOpen);
  },

  setBuildProgress: (progress, step) =>
    set((state) => {
      const next = clamp01(progress);
      return {
        buildProgress: next,
        buildStep:
          step === undefined
            ? stepForProgress(next, state.buildTotal)
            : clampStep(step, state.buildTotal),
      };
    }),

  setBuildTotal: (total) =>
    set((state) => {
      const next = Math.max(0, Math.round(total));
      return {
        buildTotal: next,
        buildStep: stepForProgress(state.buildProgress, next),
      };
    }),

  setBuildPlaying: (playing) =>
    set((state) => {
      // Pressing play at the end restarts the build from the empty stage.
      if (playing && state.buildProgress >= 1) {
        return { buildProgress: 0, buildStep: 0, buildPlaying: true };
      }
      return { buildPlaying: playing };
    }),

  toggleBuildPlaying: () => {
    get().setBuildPlaying(!get().buildPlaying);
  },

  replayBuild: () =>
    set({
      mode: "build",
      buildProgress: 0,
      buildStep: 0,
      buildPlaying: true,
    }),

  scrubBuild: (progress) =>
    set((state) => {
      const next = clamp01(progress);
      return {
        buildProgress: next,
        buildStep: stepForProgress(next, state.buildTotal),
        buildPlaying: false,
      };
    }),

  setBuildSpeed: (buildSpeed) => set({ buildSpeed }),

  setExplodeT: (t) => set({ explodeT: clamp01(t) }),

  setLang: (lang) => set({ lang }),

  setUiHidden: (uiHidden) => set({ uiHidden }),

  toggleUiHidden: () => set((state) => ({ uiHidden: !state.uiHidden })),

  resetCamera: () => {
    emitCameraReset();
  },
}));
