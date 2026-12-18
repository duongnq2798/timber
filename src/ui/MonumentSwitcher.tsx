"use client";

import type { JSX } from "react";
import { nfc, t } from "@/lib/i18n/strings";
import { listMonuments, type MonumentEntry } from "@/lib/monument";
import { useTimber } from "@/lib/store";

export type MonumentSwitcherProps = {
  /** Override the registry list, used by tests and embedded previews. */
  monuments?: readonly MonumentEntry[];
};

/**
 * Monument pills for the header. Renders nothing while the registry holds a
 * single monument, so the Chùa Một Cột header stays exactly as before; once a
 * second monument is registered the switcher appears automatically.
 */
export function MonumentSwitcher({
  monuments = listMonuments(),
}: MonumentSwitcherProps): JSX.Element | null {
  const lang = useTimber((state) => state.lang);
  const monumentId = useTimber((state) => state.monumentId);
  const setMonumentId = useTimber((state) => state.setMonumentId);

  if (monuments.length <= 1) {
    return null;
  }

  return (
    <div
      role="group"
      aria-label={t("monument.switcher", lang)}
      className="paper-grain pointer-events-auto mt-2 inline-flex flex-wrap items-center justify-center gap-0.5 rounded-[2px] border border-ke bg-giay p-0.5"
    >
      {monuments.map((monument) => {
        const active = monument.id === monumentId;
        return (
          <button
            key={monument.id}
            type="button"
            aria-pressed={active}
            onClick={() => setMonumentId(monument.id)}
            className={`ui-transition rounded-[2px] px-2.5 py-1 font-ui text-[12px] font-medium ${
              active ? "bg-then text-giay" : "text-muc hover:text-sen"
            }`}
          >
            {nfc(monument.name[lang])}
          </button>
        );
      })}
    </div>
  );
}
