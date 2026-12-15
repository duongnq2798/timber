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
      className="panel-surface w-full rounded-md p-2.5"
    >
      <h2 className="font-serif text-[13px] font-medium uppercase tracking-[0.04em] text-ui-muted">
        {t("parts.label", lang)}
      </h2>
      <ul className="mt-1.5 flex flex-wrap gap-1">
        {PART_ORDER.map((id) => {
          const selected = selectedPart === id;
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => selectPart(id)}
                aria-pressed={selected}
                className={`rounded-full border px-2.5 py-0.5 text-[13px] font-medium leading-[18px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold ${
                  selected
                    ? "border-ui-gold text-ui-gold"
                    : "border-ui-border text-ui-text hover:border-ui-gold/60 hover:text-ui-gold"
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
