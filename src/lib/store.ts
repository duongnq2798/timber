import { create } from "zustand";
import type { PartId } from "@/geometry/parts";
import { easeOutCubic, stepForProgress } from "@/scene/assembly";
import { emitCameraReset } from "@/scene/camera";
import { ACTIVE_MONUMENT, MONUMENT_REGISTRY } from "@/lib/monument";
import type { Lang } from "./data/schema";

export type ViewMode = "overview" | "build" | "explode";
export type ShadingMode = "material" | "provenance";
export type FinishMode = "wooden" | "materials" | "heritage";
export type PartProvenance = "sourced" | "partial" | "estimated";
export type BuildSpeed = 0.5 | 1 | 2 | 4;
export type CameraPresetId = string;

export interface TimberStore {
  monumentId: string;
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
  finish: FinishMode;
  cameraPreset: CameraPresetId;
  cameraPresetTick: number;
  cameraResetTick: number;
}

type TimberActions = {
  setMonumentId(id: string): void;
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
  setFinish(finish: FinishMode): void;
  toggleUiHidden(): void;
  resetCamera(): void;
  selectCameraPreset(preset: CameraPresetId): void;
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

/** How long entering explode mode takes to separate the parts, in ms. */
export const EXPLODE_ANIMATION_MS = 900;

let explodeFrame: number | null = null;

function cancelExplodeAnimation(): void {
  if (explodeFrame !== null && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(explodeFrame);
  }
  explodeFrame = null;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Drives `explodeT` from 0 to 1 with an ease-out when the user enters explode
 * mode. Any slider input cancels it, and reduced motion jumps straight to 1.
 */
function startExplodeAnimation(
  setState: (partial: Partial<TimberStore>) => void,
  getState: () => TimberState,
): void {
  cancelExplodeAnimation();
  if (
    prefersReducedMotion() ||
    typeof requestAnimationFrame !== "function" ||
    typeof performance === "undefined"
  ) {
    setState({ explodeT: 1 });
    return;
  }
  const startedAt = performance.now();
  const tick = (now: number) => {
    explodeFrame = null;
    if (getState().mode !== "explode") {
      return;
    }
    const elapsed = Math.max(0, now - startedAt);
    const progress = Math.min(1, elapsed / EXPLODE_ANIMATION_MS);
    if (progress >= 1) {
      setState({ explodeT: 1 });
      return;
    }
    setState({ explodeT: easeOutCubic(progress) });
    explodeFrame = requestAnimationFrame(tick);
  };
  explodeFrame = requestAnimationFrame(tick);
}

export const INITIAL_TIMBER_STATE: TimberStore = {
  monumentId: ACTIVE_MONUMENT.id,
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
  finish: "wooden",
  cameraPreset: "hero",
  cameraPresetTick: 0,
  cameraResetTick: 0,
};

export const useTimber = create<TimberState>((set, get) => ({
  ...INITIAL_TIMBER_STATE,

  setMonumentId: (id) => {
    if (!MONUMENT_REGISTRY.monuments.some((monument) => monument.id === id)) {
      return;
    }
    cancelExplodeAnimation();
    set((state) => ({
      monumentId: id,
      selectedPartId: null,
      buildProgress: INITIAL_TIMBER_STATE.buildProgress,
      buildStep: 0,
      buildPlaying: false,
      explodeT: 0,
      cameraPreset: "hero",
      cameraPresetTick: state.cameraPresetTick + 1,
    }));
  },

  setMode: (mode) => {
    if (get().mode === mode) {
      return;
    }
    // Leaving or re-entering explode always drops any running animation.
    cancelExplodeAnimation();
    set((state) => {
      const next: Partial<TimberStore> = { mode };
      // Leaving build pauses the build; entering build starts the animation
      // right away from the empty stage.
      if (state.mode === "build") {
        next.buildPlaying = false;
      }
      if (mode === "build" && state.mode !== "build") {
        next.buildProgress = 0;
        next.buildStep = 0;
        next.buildPlaying = true;
        // Entering build glides the camera back to the hero overview.
        next.cameraPreset = "hero";
        next.cameraPresetTick = state.cameraPresetTick + 1;
      }
      // Leaving explode resets explodeT to 0 so overview and build always
      // show the assembled pagoda; entering starts from the assembled pose
      // and animates the parts apart.
      if (state.mode === "explode" || mode === "explode") {
        next.explodeT = 0;
      }
      return next;
    });
    if (mode === "explode") {
      startExplodeAnimation(set, get);
    }
  },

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
    set((state) => ({
      mode: "build",
      buildProgress: 0,
      buildStep: 0,
      buildPlaying: true,
      // Replaying also glides the camera back to the hero overview.
      cameraPreset: "hero",
      cameraPresetTick: state.cameraPresetTick + 1,
    })),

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

  setExplodeT: (t) => {
    // Slider input takes ownership immediately and stops the entry animation.
    cancelExplodeAnimation();
    set({ explodeT: clamp01(t) });
  },

  setLang: (lang) => set({ lang }),

  setUiHidden: (uiHidden) => set({ uiHidden }),

  setFinish: (finish) => set({ finish }),

  toggleUiHidden: () => set((state) => ({ uiHidden: !state.uiHidden })),

  resetCamera: () => {
    set((state) => ({
      cameraPreset: "hero",
      cameraResetTick: state.cameraResetTick + 1,
    }));
    emitCameraReset();
  },

  selectCameraPreset: (cameraPreset) =>
    set((state) => ({
      cameraPreset,
      cameraPresetTick: state.cameraPresetTick + 1,
    })),
}));
