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
      className="flex overflow-hidden rounded-[10px] border border-bank/60 bg-haze/70 text-sm font-medium backdrop-blur-sm"
    >
      {LANGS.map((code) => {
        const active = code === lang;
        return (
          <button
            key={code}
            type="button"
            onClick={() => setLang(code)}
            aria-pressed={active}
            className={`px-3 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum ${
              active ? "bg-bank text-haze" : "text-bank hover:bg-straw"
            }`}
          >
            {code.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}
