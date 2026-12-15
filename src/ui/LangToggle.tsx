"use client";

import type { JSX } from "react";
import type { Lang } from "@/lib/data/schema";
import { t } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";

const LANGS: Lang[] = ["vi", "en"];

/** Two-state language switch with a thin bank outline. */
export function LangToggle(): JSX.Element {
  const lang = useView((state) => state.lang);
  const setLang = useView((state) => state.setLang);

  return (
    <div
      role="group"
      aria-label={t("lang.switch", lang)}
      className="panel-surface flex overflow-hidden rounded-md text-sm font-medium"
    >
      {LANGS.map((code) => {
        const active = code === lang;
        return (
          <button
            key={code}
            type="button"
            onClick={() => setLang(code)}
            aria-pressed={active}
            className={`px-3 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold ${
              active
                ? "text-ui-gold underline decoration-ui-gold decoration-2 underline-offset-4"
                : "text-ui-muted hover:text-ui-text"
            }`}
          >
            {code.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}
