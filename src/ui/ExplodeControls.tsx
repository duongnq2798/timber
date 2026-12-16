"use client";

import type { JSX } from "react";
import { t } from "@/lib/i18n/strings";
import { useTimber } from "@/lib/store";

/**
 * Compact `Tách kết cấu` bar: a 0% -> 100% slider bound continuously to
 * `explodeT`.
 */
export function ExplodeControls(): JSX.Element {
  const lang = useTimber((state) => state.lang);
  const explodeT = useTimber((state) => state.explodeT);
  const setExplodeT = useTimber((state) => state.setExplodeT);
  const percent = Math.round(explodeT * 100);

  return (
    <section
      aria-label={t("explode.controls", lang)}
      className="paper-grain pointer-events-auto flex items-center gap-3 rounded-[2px] border border-ke bg-giay px-3 py-2"
    >
      <span className="font-ui text-[12px] text-muc-nhat">
        {t("explode.scrub", lang)}
      </span>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={percent}
        aria-label={t("explode.scrub", lang)}
        onChange={(event) => setExplodeT(Number(event.target.value) / 100)}
        className="w-44 sm:w-56"
      />
      <output className="w-9 text-right font-ui text-[12px] tabular-nums text-muc">
        {percent}%
      </output>
    </section>
  );
}
