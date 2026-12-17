"use client";

import { Fragment, type JSX } from "react";
import { t, type StringKey } from "@/lib/i18n/strings";
import { useTimber, type ViewMode } from "@/lib/store";
import { BuildControls } from "./BuildControls";
import { CameraPresets } from "./CameraPresets";
import { ExplodeControls } from "./ExplodeControls";

const MODES: readonly { id: ViewMode; key: StringKey }[] = [
  { id: "overview", key: "mode.overview" },
  { id: "build", key: "mode.build" },
];

/**
 * Bottom bar: the mode switch `Xem | Dựng` with the active mode's compact
 * action bar above it. Explode stays reachable only through state (for
 * example `?shot=exploded`), never as a button on the main HUD.
 */
export function ModeBar(): JSX.Element {
  const lang = useTimber((state) => state.lang);
  const mode = useTimber((state) => state.mode);
  const setMode = useTimber((state) => state.setMode);

  return (
    <div className="pointer-events-auto flex flex-col items-center gap-2">
      {mode === "overview" ? <CameraPresets /> : null}
      {mode === "build" ? <BuildControls /> : null}
      {mode === "explode" ? <ExplodeControls /> : null}

      <nav
        aria-label={t("mode.label", lang)}
        className="paper-grain flex items-center rounded-[2px] border border-ke bg-giay p-0.5"
      >
        {MODES.map((item, index) => {
          const active = mode === item.id;
          return (
            <Fragment key={item.id}>
              {index > 0 ? (
                <span aria-hidden="true" className="mx-1 h-4 w-px bg-ke" />
              ) : null}
              <button
                type="button"
                aria-pressed={active}
                onClick={() => setMode(item.id)}
                className={`ui-transition rounded-[2px] px-3 py-1.5 font-ui text-[13px] font-medium ${
                  active ? "bg-then text-giay" : "text-muc hover:text-sen"
                }`}
              >
                {t(item.key, lang)}
              </button>
            </Fragment>
          );
        })}
      </nav>
    </div>
  );
}
