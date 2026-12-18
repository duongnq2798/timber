"use client";

import type { JSX } from "react";
import { nfc, t } from "@/lib/i18n/strings";
import { getMonumentManifest } from "@/lib/monumentManifest";
import { useTimber } from "@/lib/store";

/**
 * Compact guided camera views above the mode switch: one bilingual button per
 * preset in the active monument manifest, with its keyboard number. The active
 * one sits in lacquer brown for WCAG AA.
 */
export function CameraPresets(): JSX.Element {
  const lang = useTimber((state) => state.lang);
  const monumentId = useTimber((state) => state.monumentId);
  const activePreset = useTimber((state) => state.cameraPreset);
  const selectCameraPreset = useTimber((state) => state.selectCameraPreset);
  const presets = getMonumentManifest(monumentId).cameraPresets;

  return (
    <div
      role="group"
      aria-label={t("camera.presets", lang)}
      className="paper-grain no-scrollbar pointer-events-auto flex max-w-[calc(100vw-1.5rem)] flex-nowrap items-center justify-start gap-0.5 overflow-x-auto whitespace-nowrap rounded-[2px] border border-ke bg-giay p-0.5 sm:max-w-[min(46rem,calc(100vw-1.5rem))] sm:flex-wrap sm:justify-center"
    >
      {presets.map((preset) => {
        const active = activePreset === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            aria-pressed={active}
            onClick={() => selectCameraPreset(preset.id)}
            className={`ui-transition shrink-0 rounded-[2px] px-2 py-1 font-ui text-[11px] font-medium sm:px-2.5 sm:text-[12px] ${
              active ? "bg-then text-giay" : "text-muc hover:text-sen"
            }`}
          >
            {preset.shortcut} {nfc(preset.label[lang])}
          </button>
        );
      })}
    </div>
  );
}
