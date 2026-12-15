"use client";

import type { JSX } from "react";
import { PARTS, type PartId } from "@/geometry/parts";
import { t } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { ChevronIcon, MinusIcon, PartsIcon } from "./icons";
import { usePanelCollapsed } from "./panelState";

const PART_ORDER = Object.keys(PARTS) as PartId[];

/**
 * A keyboard- and screen-reader-reachable list of every part. Selecting one
 * opens the same info panel a pointer click in the scene does, and the scene
 * outline highlights the part. The panel collapses to a pill so the scene can
 * take the screen.
 */
export function PartsList(): JSX.Element {
  const lang = useView((state) => state.lang);
  const selectedPart = useView((state) => state.selectedPart);
  const selectPart = useView((state) => state.selectPart);
  const { collapsed, toggle } = usePanelCollapsed("parts");
  const title = t("parts.label", lang);

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={toggle}
        aria-expanded={false}
        className="panel-surface inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-[13px] font-medium text-ui-text transition-colors hover:border-ui-gold/60 hover:text-ui-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold"
      >
        <PartsIcon className="text-ui-gold" />
        <span>{title}</span>
        <ChevronIcon className="text-ui-muted" />
      </button>
    );
  }

  return (
    <section
      aria-label={title}
      className="panel-surface w-full rounded-md p-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 font-serif text-[13px] font-medium uppercase tracking-[0.04em] text-ui-muted">
          <PartsIcon className="text-ui-gold" />
          {title}
        </h2>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={true}
          aria-label={t("panel.collapse", lang)}
          className="shrink-0 rounded p-1 text-ui-muted transition-colors hover:text-ui-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold"
        >
          <MinusIcon />
        </button>
      </div>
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
