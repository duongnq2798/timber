"use client";

import { useSyncExternalStore, type JSX } from "react";
import { t } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { getEra } from "@/lib/timeline";

// The client is always "mounted"; the server snapshot is false, so the first
// client render matches the server and the real state arrives after hydration.
const subscribeToMount = () => () => {};
const getMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

/**
 * One button that pulls the joinery apart and puts it back together. Disabled
 * in the destroyed era, where there is no pavilion left to explode, and while
 * the "Dựng chùa" assembly is still building: exploding a half-built pagoda
 * would mix two animations.
 */
export function ExplodeToggle(): JSX.Element {
  const exploded = useView((state) => state.exploded);
  const lang = useView((state) => state.lang);
  const eraId = useView((state) => state.eraId);
  const build = useView((state) => state.build);
  const toggleExploded = useView((state) => state.toggleExploded);
  // The store's autoplay state differs between the server (complete) and the
  // first client render (empty, playing), so gate on mount to avoid a
  // hydration mismatch on `disabled`.
  const mounted = useSyncExternalStore(
    subscribeToMount,
    getMountedSnapshot,
    getServerMountedSnapshot,
  );

  const destroyed = getEra(eraId).scene.structure === "destroyed";
  const building = mounted && (build.playing || build.progress < 1);
  const disabled = destroyed || building;

  return (
    <button
      type="button"
      onClick={toggleExploded}
      disabled={disabled}
      aria-disabled={disabled}
      aria-pressed={exploded}
      title={building ? t("explode.building", lang) : undefined}
      className="panel-surface w-full rounded-md px-4 py-2 text-sm font-medium text-ui-text transition-colors hover:border-ui-gold/60 hover:text-ui-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold aria-pressed:border-ui-gold aria-pressed:text-ui-gold disabled:cursor-not-allowed disabled:opacity-45"
    >
      {t(exploded ? "explode.close" : "explode.open", lang)}
    </button>
  );
}
