"use client";

import { useEffect, useState, type JSX } from "react";
import {
  buildString,
  formatCounter,
  formatSpeed,
  stageString,
} from "@/lib/i18n/build";
import { useView, type BuildSpeed } from "@/lib/store";
import { progressForStep, shouldAutoplay, stageAt } from "@/scene/assembly";

/** Session flag: autoplay happens once per browser session, not per visit. */
const AUTOPLAY_KEY = "timber.build.autoplayed.v1";

const SPEEDS: readonly BuildSpeed[] = [0.5, 1, 2, 4];

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function hasAutoplayed(): boolean {
  try {
    return window.sessionStorage.getItem(AUTOPLAY_KEY) === "1";
  } catch {
    return false;
  }
}

function markAutoplayed(): void {
  try {
    window.sessionStorage.setItem(AUTOPLAY_KEY, "1");
  } catch {
    // Private mode or a blocked storage API: autoplay may repeat, which is
    // harmless; never let storage throw into the render tree.
  }
}

const PANEL =
  "rounded-[6px] border border-[rgba(255,226,180,0.14)] " +
  "bg-[rgba(12,15,30,0.72)] text-[#F1E6D0] shadow-[0_10px_40px_rgba(0,0,0,0.35)] " +
  "backdrop-blur-[8px]";

const GHOST =
  "rounded-[6px] border border-[rgba(255,226,180,0.28)] px-2.5 py-1 text-xs " +
  "font-medium text-[#F1E6D0] transition-colors hover:border-[#D4A24C] " +
  "hover:text-[#D4A24C] focus-visible:outline-2 focus-visible:outline-offset-2 " +
  "focus-visible:outline-[#D4A24C] disabled:cursor-not-allowed disabled:opacity-40";

const ACTIVE =
  "rounded-[6px] border border-[#D4A24C] px-2.5 py-1 text-xs font-medium " +
  "text-[#D4A24C] focus-visible:outline-2 focus-visible:outline-offset-2 " +
  "focus-visible:outline-[#D4A24C]";

/**
 * "Dựng chùa" controls: play/pause, reset, a scrubber, the piece counter and
 * the 0.5x–4x speed switch. Autoplays the first time a session opens the page,
 * unless the visitor prefers reduced motion.
 *
 * The stage name and the scrubber follow `build.progress` (time); `step` only
 * drives the counter, because piece density differs wildly between stages.
 * Once the pagoda is complete the panel folds into a small "Dựng chùa" button
 * that expands it again, so every control stays reachable.
 *
 * It floats bottom-right on desktop (clear of the timeline and parts rail) and
 * above the mobile sheet on small screens.
 */
export function BuildControls(): JSX.Element | null {
  const lang = useView((state) => state.lang);
  const progress = useView((state) => state.build.progress);
  const playing = useView((state) => state.build.playing);
  const step = useView((state) => state.build.step);
  const total = useView((state) => state.build.total);
  const speed = useView((state) => state.buildSpeed);
  const startBuild = useView((state) => state.startBuild);
  const resetBuild = useView((state) => state.resetBuild);
  const toggleBuildPlaying = useView((state) => state.toggleBuildPlaying);
  const scrubBuild = useView((state) => state.scrubBuild);
  const setBuildSpeed = useView((state) => state.setBuildSpeed);
  const [expanded, setExpanded] = useState(false);

  // Wait for the scene's census: before it runs there is no piece count, and
  // starting an animation nobody can drive would leave a dead Pause button.
  useEffect(() => {
    if (total <= 0) {
      return;
    }
    const seen = hasAutoplayed();
    markAutoplayed();
    if (shouldAutoplay(seen, prefersReducedMotion())) {
      startBuild();
    }
  }, [total, startBuild]);

  if (total <= 0) {
    return null;
  }

  const stage = stageAt(progress);
  const finished = !playing && progress >= 1;
  const sliderValue = Math.round(progress * total);

  // Bottom-right on desktop, clear of the timeline and the parts rail; right
  // above the mobile sheet on phones.
  const WRAP =
    "pointer-events-none absolute inset-x-0 bottom-[calc(46dvh+12px)] z-10 " +
    "flex justify-center px-3 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:block sm:px-0";

  if (finished && !expanded) {
    return (
      <div className={WRAP}>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-expanded={false}
          className={`pointer-events-auto px-3 py-1.5 ${GHOST} ${PANEL}`}
        >
          {buildString("build.replay", lang)}
        </button>
      </div>
    );
  }

  return (
    <div className={WRAP}>
      <section
        aria-label={buildString("build.title", lang)}
        className={`pointer-events-auto w-[min(94vw,460px)] p-2.5 sm:w-[300px] sm:p-3 ${PANEL}`}
      >
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="shrink-0 whitespace-nowrap font-serif text-sm tracking-[0.04em] text-[#F1E6D0]">
            {buildString("build.title", lang)}
          </h2>
          <p
            className="min-w-0 flex-1 truncate text-xs text-[#A89F8E]"
            aria-live="polite"
          >
            {stageString(stage.id, lang)}
          </p>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={toggleBuildPlaying}
            aria-pressed={playing}
            className={GHOST}
          >
            {buildString(playing ? "build.pause" : "build.play", lang)}
          </button>
          <button type="button" onClick={resetBuild} className={GHOST}>
            {buildString("build.reset", lang)}
          </button>
          <button type="button" onClick={startBuild} className={GHOST}>
            {buildString("build.replay", lang)}
          </button>

          {/* A compact segmented speed switch, present on every viewport. */}
          <div className="flex items-center gap-1.5">
            <span
              className="mx-0.5 hidden h-4 w-px bg-[rgba(255,226,180,0.2)] sm:block"
              aria-hidden
            />
            <span className="hidden text-[11px] text-[#A89F8E] sm:inline">
              {buildString("build.speed", lang)}
            </span>
            {SPEEDS.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setBuildSpeed(value)}
                aria-pressed={speed === value}
                aria-label={`${buildString("build.speed", lang)} ${formatSpeed(value, lang)}`}
                className={speed === value ? ACTIVE : GHOST}
              >
                {formatSpeed(value, lang)}
              </button>
            ))}
          </div>
        </div>

        <label className="mt-2 flex items-center gap-2">
          <span className="shrink-0 text-[11px] tabular-nums text-[#A89F8E]">
            {formatCounter(step, total, lang)}
          </span>
          <input
            type="range"
            aria-label={buildString("build.scrub", lang)}
            min={0}
            max={total}
            step={1}
            value={sliderValue}
            onChange={(event) => {
              scrubBuild(progressForStep(Number(event.target.value), total));
            }}
            className="h-1 w-full cursor-pointer accent-[#D4A24C]"
          />
        </label>
      </section>
    </div>
  );
}
