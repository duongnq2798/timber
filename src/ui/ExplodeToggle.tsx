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
      className="panel-surface w-full rounded-md px-4 py-2 text-sm font-medium text-ui-text transition-colors hover:border-ui-gold/60 hover:text-ui-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold aria-pressed:border-ui-gold aria-pressed:text-ui-gold disabled:cursor-not-allowed disabled:opacity-45"
    >
      {t(exploded ? "explode.close" : "explode.open", lang)}
    </button>
  );
}
