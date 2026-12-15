import * as THREE from "three";
import { create } from "zustand";
import { getBuilding, getSource, p } from "@/lib/data/load";
import { getEra } from "@/lib/timeline";
import type { PartId } from "@/geometry/parts";
import { getFacts } from "@/server/guide/facts";
import { useView } from "@/lib/store";
import { frameFor, type Framing } from "@/scene/camera";

/**
 * The "Tham quan" guided tour: a short, cited script that drives the camera,
 * the timeline eras and the explode view. All numbers come from `data/`; the
 * captions live in `src/lib/i18n/tour.ts`.
 */

export type TourPose = {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
};

export type TourCue = {
  eraId: string;
  exploded: boolean;
  selectedPart: PartId | null;
};

export type TourStopId =
  | "arrival"
  | "legend"
  | "founding"
  | "pillar"
  | "joinery"
  | "destroyed"
  | "rebuilt"
  | "today";

export type TourStop = {
  id: TourStopId;
  /** Time to fly from the previous pose to this one (0 for the first stop). */
  flightMs: number;
  /** Time held at this pose before advancing. */
  holdMs: number;
  /** Fact ids the caption cites; the UI links each to its first source. */
  factIds: string[];
  cue: TourCue;
  /** Slow dolly toward the target during the hold, as a fraction of distance. */
  pushIn?: number;
  /** The final stop shows the "Ask the guide" call to action. */
  cta?: boolean;
};

/** About 72 s: 18 s of camera flights and 54 s of held shots. */
export const TOUR_STOPS: readonly TourStop[] = [
  {
    id: "arrival",
    flightMs: 0,
    holdMs: 6500,
    factIds: [],
    cue: { eraId: "today", exploded: false, selectedPart: null },
    pushIn: 0.08,
  },
  {
    id: "legend",
    flightMs: 2500,
    holdMs: 6500,
    factIds: ["F02"],
    cue: { eraId: "today", exploded: false, selectedPart: null },
  },
  {
    id: "founding",
    flightMs: 2500,
    holdMs: 7000,
    factIds: ["F01", "F03"],
    cue: { eraId: "founding", exploded: false, selectedPart: null },
  },
  {
    id: "pillar",
    flightMs: 2500,
    holdMs: 7000,
    factIds: ["F14", "F15", "F16"],
    cue: { eraId: "today", exploded: false, selectedPart: null },
  },
  {
    id: "joinery",
    flightMs: 3000,
    holdMs: 8000,
    factIds: ["F21", "F17", "F20", "F23", "F06", "F22"],
    cue: { eraId: "today", exploded: true, selectedPart: null },
  },
  {
    id: "destroyed",
    flightMs: 2500,
    holdMs: 6000,
    factIds: ["F09", "F10"],
    cue: { eraId: "destroyed", exploded: false, selectedPart: null },
  },
  {
    id: "rebuilt",
    flightMs: 2500,
    holdMs: 6000,
    factIds: ["F11"],
    cue: { eraId: "rebuilt", exploded: false, selectedPart: null },
  },
  {
    id: "today",
    flightMs: 2500,
    holdMs: 7000,
    factIds: [],
    cue: { eraId: "today", exploded: false, selectedPart: null },
    cta: true,
  },
];

export const TOUR_LAST_INDEX = TOUR_STOPS.length - 1;

/** The three-quarter plan direction from the target to the camera. */
const VIEW_DIRECTION_XZ = new THREE.Vector2(1, -1).normalize();
/**
 * A more side-on approach for the pillar shot: it avoids the near railing
 * lantern on the pond's diagonal, which would otherwise sit in front of the
 * lens and hide the pillar.
 */
const PILLAR_VIEW_XZ = new THREE.Vector2(1, -0.35).normalize();

function heroPose(aspect: number, exploded: boolean): TourPose {
  const framing: Framing = frameFor(aspect, exploded);
  return {
    position: framing.position,
    target: framing.target,
    fov: framing.fov,
  };
}

/** Move the camera along the target→position ray by `factor` (1 = unchanged). */
function scalePose(pose: TourPose, factor: number): TourPose {
  const target = new THREE.Vector3(...pose.target);
  const position = new THREE.Vector3(...pose.position)
    .sub(target)
    .multiplyScalar(factor)
    .add(target);
  return {
    position: [position.x, position.y, position.z],
    target: pose.target,
    fov: pose.fov,
  };
}

/**
 * The camera pose for a stop at a viewport aspect. Wide shots reuse the hero
 * framing so the pagoda keeps its right-third composition; the close shots
 * (lotus, pillar) are computed from the cited dimensions.
 */
export function stopPose(id: TourStopId, aspect: number): TourPose {
  const building = getBuilding();
  const floorTop =
    p(building, "pillar.height") + p(building, "floor.zoneHeight");
  const portrait = aspect < 1;
  const distanceScale = portrait ? 1.18 : 1;

  switch (id) {
    case "arrival":
      return scalePose(heroPose(aspect, false), 1.05);
    case "founding":
      return scalePose(heroPose(aspect, false), 1.08);
    case "rebuilt":
      return heroPose(aspect, false);
    case "today":
      // A wider closing pull-back that shows the pond and the moon.
      return scalePose(heroPose(aspect, false), 1.45);
    case "joinery":
      // Pull back far enough that the whole exploded stack AND its label
      // column sit below the header (the plain exploded framing puts the top
      // part at the very edge of the frame).
      return scalePose(heroPose(aspect, true), 1.65);
    case "legend": {
      // Close on the lotus throne under the pavilion.
      const distance = 12 * distanceScale;
      const target: [number, number, number] = [0, floorTop - 0.1, 0];
      return {
        position: [
          target[0] + VIEW_DIRECTION_XZ.x * distance,
          target[1] + 1.4,
          target[2] + VIEW_DIRECTION_XZ.y * distance,
        ],
        target,
        fov: 42,
      };
    }
    case "pillar": {
      // Low angle on the stone pillar, side-on so no railing lantern sits
      // between the camera and the pillar.
      const distance = 14 * distanceScale;
      const target: [number, number, number] = [
        0,
        p(building, "pillar.height") / 2,
        0,
      ];
      return {
        position: [
          target[0] + PILLAR_VIEW_XZ.x * distance,
          1.9,
          target[2] + PILLAR_VIEW_XZ.y * distance,
        ],
        target,
        fov: 42,
      };
    }
    case "destroyed": {
      // The remains are low: look at the surviving pillar and struts.
      const distance = 16 * distanceScale;
      const target: [number, number, number] = [0, 3, 0];
      return {
        position: [
          target[0] + VIEW_DIRECTION_XZ.x * distance,
          target[1] + 1.65,
          target[2] + VIEW_DIRECTION_XZ.y * distance,
        ],
        target,
        fov: 42,
      };
    }
  }
}

export type TourEntry = {
  id: TourStopId;
  index: number;
  /** When the flight to this stop begins. */
  startMs: number;
  /** When the pose is reached. */
  poseMs: number;
  /** When the hold ends and the next stop may begin. */
  endMs: number;
};

/** Absolute timeline for the whole tour. */
export function tourTimeline(): { totalMs: number; entries: TourEntry[] } {
  let cursor = 0;
  const entries = TOUR_STOPS.map((stop, index) => {
    const startMs = cursor;
    const poseMs = startMs + stop.flightMs;
    const endMs = poseMs + stop.holdMs;
    cursor = endMs;
    return { id: stop.id, index, startMs, poseMs, endMs };
  });
  return { totalMs: cursor, entries };
}

export function totalTourMs(): number {
  return tourTimeline().totalMs;
}

/** Reduced motion cuts between poses instead of flying. */
export function effectiveFlightMs(stop: TourStop, reducedMotion: boolean): number {
  return reducedMotion ? 0 : stop.flightMs;
}

export type TourFrame = "idle" | "fly" | "hold" | "advance";

/**
 * What the camera engine should do this frame.
 *
 * A navigation made while paused (a progress dot, Previous or Next) still
 * flies to the chosen stop — `forceFlight` — and then holds there without
 * auto-advancing. A plain pause freezes the frame entirely.
 */
export function tourFrameAction({
  active,
  playing,
  forceFlight,
  elapsedMs,
  flightMs,
  holdMs,
}: {
  active: boolean;
  playing: boolean;
  forceFlight: boolean;
  elapsedMs: number;
  flightMs: number;
  holdMs: number;
}): TourFrame {
  if (!active) {
    return "idle";
  }
  if (!playing && !forceFlight) {
    return "idle";
  }
  if (elapsedMs < flightMs) {
    return "fly";
  }
  const holdT = (elapsedMs - flightMs) / Math.max(1, holdMs);
  return playing && holdT >= 1 ? "advance" : "hold";
}

export type TourProgress = {
  index: number;
  phase: "flight" | "hold";
  /** 0..1 within the current phase. */
  progress: number;
};

/** Where the tour is at an absolute time; clamped to the ends. */
export function stopAtTime(ms: number): TourProgress {
  const { entries } = tourTimeline();
  const clamped = Math.max(0, Math.min(totalTourMs() - 1, ms));
  const entry = entries.find((candidate) => clamped < candidate.endMs) ?? entries[entries.length - 1];
  if (clamped < entry.poseMs && entry.poseMs > entry.startMs) {
    return {
      index: entry.index,
      phase: "flight",
      progress: (clamped - entry.startMs) / (entry.poseMs - entry.startMs),
    };
  }
  const holdMs = Math.max(1, entry.endMs - entry.poseMs);
  return {
    index: entry.index,
    phase: "hold",
    progress: Math.min(1, Math.max(0, (clamped - entry.poseMs) / holdMs)),
  };
}

/** First stop index, clamped. */
export function clampStop(index: number): number {
  if (Number.isNaN(index)) {
    return 0;
  }
  return Math.max(0, Math.min(TOUR_LAST_INDEX, Math.round(index)));
}

export function nextStopIndex(index: number): number {
  return clampStop(index + 1);
}

export function previousStopIndex(index: number): number {
  return clampStop(index - 1);
}

/** Script validity: every cited fact and era must exist in `data/`. */
export function validateTour(): string[] {
  const errors: string[] = [];
  const facts = new Set(getFacts().map((fact) => fact.id));
  for (const stop of TOUR_STOPS) {
    for (const factId of stop.factIds) {
      if (!facts.has(factId)) {
        errors.push(`${stop.id} cites unknown fact ${factId}`);
      }
    }
    try {
      getEra(stop.cue.eraId);
    } catch {
      errors.push(`${stop.id} uses unknown era ${stop.cue.eraId}`);
    }
    if (stop.flightMs < 0 || stop.holdMs <= 0) {
      errors.push(`${stop.id} has invalid timing`);
    }
  }
  return errors;
}

/** First source URL for a fact, for the caption's superscript link. */
export function factSourceUrl(factId: string): string | null {
  const fact = getFacts().find((candidate) => candidate.id === factId);
  if (fact === undefined || fact.sourceIds.length === 0) {
    return null;
  }
  try {
    return getSource(fact.sourceIds[0]).url;
  } catch {
    return null;
  }
}

type SavedView = {
  eraId: string;
  exploded: boolean;
  selectedPart: PartId | null;
};

let savedView: SavedView | null = null;

export type TourState = {
  active: boolean;
  playing: boolean;
  index: number;
  /** Bumped on every navigation so the scene restarts its flight. */
  transition: number;
  start(): void;
  stop(): void;
  setIndex(index: number): void;
  next(): void;
  previous(): void;
  togglePlaying(): void;
};

function applyCue(cue: TourCue): void {
  const view = useView.getState();
  view.setEra(cue.eraId);
  if (cue.exploded) {
    view.toggleExploded();
  }
  if (cue.selectedPart !== null) {
    view.selectPart(cue.selectedPart);
  }
}

/**
 * The tour's shared state. The scene (Tour.tsx) reads it to animate the
 * camera; the controls read it to render the caption and progress.
 */
export const useTour = create<TourState>((set, get) => ({
  active: false,
  playing: false,
  index: 0,
  transition: 0,

  start: () => {
    if (get().active) {
      return;
    }
    const view = useView.getState();
    savedView = {
      eraId: view.eraId,
      exploded: view.exploded,
      selectedPart: view.selectedPart,
    };
    // A half-built pagoda would make the tour fight the assembly.
    if (view.build.progress < 1 || view.build.playing) {
      view.setBuildPlaying(false);
      view.setBuildProgress(1);
    }
    set({
      active: true,
      playing: true,
      index: 0,
      transition: get().transition + 1,
    });
    applyCue(TOUR_STOPS[0].cue);
  },

  stop: () => {
    if (!get().active) {
      return;
    }
    set({
      active: false,
      playing: false,
      index: 0,
      transition: get().transition + 1,
    });
    const view = useView.getState();
    if (savedView !== null) {
      view.setEra(savedView.eraId);
      if (savedView.exploded) {
        view.toggleExploded();
      }
      view.selectPart(savedView.selectedPart);
      savedView = null;
    }
  },

  setIndex: (index) => {
    const next = clampStop(index);
    const current = get();
    if (!current.active) {
      return;
    }
    set({ index: next, transition: current.transition + 1 });
    applyCue(TOUR_STOPS[next].cue);
  },

  next: () => {
    const current = get();
    if (!current.active) {
      return;
    }
    if (current.index >= TOUR_LAST_INDEX) {
      current.stop();
      return;
    }
    current.setIndex(current.index + 1);
  },

  previous: () => {
    const current = get();
    if (!current.active) {
      return;
    }
    current.setIndex(Math.max(0, current.index - 1));
  },

  togglePlaying: () => set((state) => ({ playing: !state.playing })),
}));
