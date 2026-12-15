"use client";

import type { JSX } from "react";
import { PARTS, type PartId } from "@/geometry/parts";
import { t } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";

const PART_ORDER = Object.keys(PARTS) as PartId[];

/**
 * A keyboard- and screen-reader-reachable list of every part. Selecting one
 * opens the same info panel a pointer click in the scene does, and the scene
 * outline highlights the part.
 */
export function PartsList(): JSX.Element {
  const lang = useView((state) => state.lang);
  const selectedPart = useView((state) => state.selectedPart);
  const selectPart = useView((state) => state.selectPart);

  return (
    <section
      aria-label={t("parts.label", lang)}
      className="max-w-[15rem] rounded-[10px] border border-bank/40 bg-straw/90 p-3 backdrop-blur-sm"
    >
      <h2 className="font-serif text-xs font-medium uppercase tracking-wider text-bank">
        {t("parts.label", lang)}
      </h2>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {PART_ORDER.map((id) => {
          const selected = selectedPart === id;
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => selectPart(id)}
                aria-pressed={selected}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum ${
                  selected
                    ? "border-plum bg-plum text-haze"
                    : "border-bank/40 bg-haze/60 text-ink hover:border-bank hover:bg-haze"
                }`}
              >
                {PARTS[id].label[lang]}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
