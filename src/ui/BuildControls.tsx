"use client";

import type { JSX } from "react";
import {
  formatCounter,
  formatSpeed,
  stageCaption,
  stageString,
} from "@/lib/i18n/build";
import { t } from "@/lib/i18n/strings";
import { useTimber, type BuildSpeed } from "@/lib/store";
import { getAssemblyForMonument, stageAt } from "@/scene/assembly";

const SPEEDS: readonly BuildSpeed[] = [0.5, 1, 2, 4];

/**
 * Compact `Dựng` scrubber: one dynamic play/pause/replay button, slider,
 * speeds 0.5x-4x, the stage name and `buildStep / buildTotal`. Entering the
 * build mode starts the animation from the store; the page itself never
 * autoplays on load.
 */
export function BuildControls(): JSX.Element {
  const lang = useTimber((state) => state.lang);
  const progress = useTimber((state) => state.buildProgress);
  const playing = useTimber((state) => state.buildPlaying);
  const speed = useTimber((state) => state.buildSpeed);
  const step = useTimber((state) => state.buildStep);
  const total = useTimber((state) => state.buildTotal);
  const toggleBuildPlaying = useTimber((state) => state.toggleBuildPlaying);
  const replayBuild = useTimber((state) => state.replayBuild);
  const scrubBuild = useTimber((state) => state.scrubBuild);
  const setBuildSpeed = useTimber((state) => state.setBuildSpeed);
  const monumentId = useTimber((state) => state.monumentId);

  const assembly = getAssemblyForMonument(monumentId);
  const stage = stageAt(progress, assembly);
  const finished = !playing && progress >= 1;
  const actionLabel = playing
    ? t("build.pause", lang)
    : finished
      ? t("build.replay", lang)
      : t("build.play", lang);
  const onAction = () => {
    if (!playing && finished) {
      replayBuild();
    } else {
      toggleBuildPlaying();
    }
  };

  return (
    <section
      aria-label={t("build.controls", lang)}
      className="paper-grain pointer-events-auto flex max-w-[min(46rem,calc(100vw-1.5rem))] flex-wrap items-center justify-center gap-2 rounded-[2px] border border-ke bg-giay px-3 py-2"
    >
      <button
        type="button"
        onClick={onAction}
        className="ui-transition rounded-[2px] border border-ke px-2.5 py-1 font-ui text-[12px] font-medium text-muc hover:border-sen hover:text-sen"
      >
        {actionLabel}
      </button>

      <input
        type="range"
        min={0}
        max={1}
        step={0.001}
        value={progress}
        aria-label={t("build.scrub", lang)}
        onChange={(event) => scrubBuild(Number(event.target.value))}
        className="w-36 sm:w-48"
      />

      <span className="font-ui text-[12px] tabular-nums text-muc-nhat">
        {stageString(stage.id, lang, monumentId)} · {formatCounter(step, total, lang)}
      </span>

      <div
        role="group"
        aria-label={t("build.speed", lang)}
        className="flex items-center gap-1"
      >
        {SPEEDS.map((value) => {
          const label = formatSpeed(value, lang);
          const active = speed === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={active}
              aria-label={`${t("build.speed", lang)} ${label}`}
              onClick={() => setBuildSpeed(value)}
              className={`ui-transition rounded-[2px] border px-1.5 py-0.5 font-ui text-[11px] ${
                active
                  ? "border-sen text-sen"
                  : "border-ke text-muc-nhat hover:text-sen"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      <p
        aria-live="polite"
        className="w-full basis-full text-center text-[12px] text-muc-nhat"
      >
        {stageCaption(stage.id, lang, monumentId)}
      </p>
    </section>
  );
}
