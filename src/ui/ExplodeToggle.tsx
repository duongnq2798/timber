"use client";

import type { JSX } from "react";
import { t } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { getEra } from "@/lib/timeline";

/**
 * One button that pulls the joinery apart and puts it back together. Disabled
 * in the destroyed era, where there is no pavilion left to explode.
 */
export function ExplodeToggle(): JSX.Element {
  const exploded = useView((state) => state.exploded);
  const lang = useView((state) => state.lang);
  const eraId = useView((state) => state.eraId);
  const toggleExploded = useView((state) => state.toggleExploded);

  const destroyed = getEra(eraId).scene.structure === "destroyed";

  return (
    <button
      type="button"
      onClick={toggleExploded}
      disabled={destroyed}
      aria-pressed={exploded}
      className="w-full rounded-[10px] border border-bank/50 bg-straw/90 px-4 py-2 text-sm font-medium text-ink shadow-sm backdrop-blur-sm transition-colors hover:border-bank hover:bg-straw focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum disabled:cursor-not-allowed disabled:opacity-45"
    >
      {t(exploded ? "explode.close" : "explode.open", lang)}
    </button>
  );
}
