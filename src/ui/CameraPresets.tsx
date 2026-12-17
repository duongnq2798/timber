"use client";

import type { JSX } from "react";
import { t, type StringKey } from "@/lib/i18n/strings";
import { useTimber, type CameraPresetId } from "@/lib/store";

const PRESETS: readonly { id: CameraPresetId; key: StringKey }[] = [
  { id: "hero", key: "camera.preset.hero" },
  { id: "roof", key: "camera.preset.roof" },
  { id: "struts", key: "camera.preset.struts" },
  { id: "pillar", key: "camera.preset.pillar" },
];

/**
 * Compact guided camera views above the mode switch: four bilingual buttons
 * with their keyboard number, active one in lacquer brown for WCAG AA.
 */
export function CameraPresets(): JSX.Element {
  const lang = useTimber((state) => state.lang);
  const activePreset = useTimber((state) => state.cameraPreset);
  const selectCameraPreset = useTimber((state) => state.selectCameraPreset);

  return (
    <div
      role="group"
      aria-label={t("camera.presets", lang)}
      className="paper-grain pointer-events-auto flex max-w-[min(46rem,calc(100vw-1.5rem))] flex-wrap items-center justify-center gap-0.5 rounded-[2px] border border-ke bg-giay p-0.5"
    >
      {PRESETS.map((preset) => {
        const active = activePreset === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            aria-pressed={active}
            onClick={() => selectCameraPreset(preset.id)}
            className={`ui-transition rounded-[2px] px-2.5 py-1 font-ui text-[12px] font-medium ${
              active ? "bg-then text-giay" : "text-muc hover:text-sen"
            }`}
          >
            {t(preset.key, lang)}
          </button>
        );
      })}
    </div>
  );
}
