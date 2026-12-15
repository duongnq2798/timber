"use client";

import { useEffect, type JSX } from "react";
import { tourCopy } from "@/lib/i18n/tour";
import { useView } from "@/lib/store";
import {
  TOUR_LAST_INDEX,
  TOUR_STOPS,
  factSourceUrl,
  useTour,
} from "@/lib/tour";
import { useInterfaceHidden } from "./interfaceState";
import { usePanelCollapsed } from "./panelState";

const PANEL =
  "pointer-events-auto w-full rounded-[6px] border " +
  "border-[rgba(255,226,180,0.14)] bg-[rgba(12,15,30,0.78)] p-2 " +
  "text-[#F1E6D0] shadow-[0_10px_40px_rgba(0,0,0,0.45)] backdrop-blur-[8px] " +
  "sm:w-[26rem] sm:p-3";

const GHOST =
  "rounded-[6px] border border-[rgba(255,226,180,0.28)] px-2.5 py-1 text-xs " +
  "font-medium text-[#F1E6D0] transition-colors hover:border-[#D4A24C] " +
  "hover:text-[#D4A24C] focus-visible:outline-2 focus-visible:outline-offset-2 " +
  "focus-visible:outline-[#D4A24C] disabled:cursor-not-allowed disabled:opacity-40";

const GOLD =
  "rounded-[6px] border border-[#D4A24C] px-2.5 py-1 text-xs font-medium " +
  "text-[#D4A24C] transition-colors hover:bg-[rgba(212,162,76,0.12)] " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 " +
  "focus-visible:outline-[#D4A24C]";

/**
 * "Tham quan" entry button and the in-tour caption panel. The button sits in
 * the open sky below the header; the panel replaces it while the tour runs.
 * The final stop offers "Hỏi hướng dẫn viên", which opens the guide card.
 */
export function TourControls(): JSX.Element {
  const lang = useView((state) => state.lang);
  const active = useTour((state) => state.active);
  const playing = useTour((state) => state.playing);
  const index = useTour((state) => state.index);
  const start = useTour((state) => state.start);
  const stop = useTour((state) => state.stop);
  const next = useTour((state) => state.next);
  const previous = useTour((state) => state.previous);
  const togglePlaying = useTour((state) => state.togglePlaying);
  const setIndex = useTour((state) => state.setIndex);
  const { setCollapsed: setGuideCollapsed } = usePanelCollapsed("guide");
  // Re-apply the stage hiding if the interface is hidden and re-shown, since
  // the Dock (and its left rail) remounts.
  const interfaceHidden = useInterfaceHidden();
  const copy = tourCopy(lang);

  // Esc skips the tour.
  useEffect(() => {
    if (!active) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        stop();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, stop]);

  // On a narrow screen the exploded part labels are fixed-size pills whose
  // column is taller than the visible band, so they would collide with the
  // header. Hide them for the tour (the caption carries the parts and facts);
  // the class hides any label that mounts later too.
  useEffect(() => {
    if (
      !active ||
      typeof window === "undefined" ||
      window.innerWidth >= 768
    ) {
      return;
    }
    const sceneRoot = document.querySelector(
      "div:has(> div > canvas)",
    )?.parentElement;
    if (!sceneRoot) {
      return;
    }
    sceneRoot.classList.add("timber-tour-labels-hidden");
    return () => sceneRoot.classList.remove("timber-tour-labels-hidden");
  }, [active]);

  // While the tour runs, clear the parts rail and the explode control from the
  // stage (on mobile, the timeline tab takes their place), then restore them.
  useEffect(() => {
    if (!active) {
      return;
    }
    const left = document.querySelector<HTMLElement>(
      '[data-dock-region="left"]',
    );
    const previousDisplay = left?.style.display ?? "";
    if (left !== null) {
      left.style.display = "none";
    }
    const selectedTab = document.querySelector<HTMLElement>(
      '[role="tab"][aria-selected="true"]',
    );
    const previousTabId = selectedTab?.id ?? null;
    document.getElementById("dock-tab-timeline")?.click();

    // Collapse the mobile sheet to just the timeline so the scene has a tall
    // visible band; the tab bar is hidden and the sheet keeps only its panel.
    const sheet = document.querySelector<HTMLElement>(
      '[data-dock-region="sheet"]',
    );
    const tabBar = sheet?.firstElementChild as HTMLElement | null;
    const previousSheet = {
      top: sheet?.style.top ?? "",
      height: sheet?.style.height ?? "",
      tabBarDisplay: tabBar?.style.display ?? "",
    };
    if (sheet !== null && sheet !== undefined) {
      sheet.style.height = "150px";
      sheet.style.top = `${Math.max(0, window.innerHeight - 150)}px`;
    }
    if (tabBar !== null && tabBar !== undefined) {
      tabBar.style.display = "none";
    }

    // The "Dựng chùa" panel is not part of the tour stage.
    const buildSection = document.querySelector<HTMLElement>(
      'section[aria-label="Dựng chùa"], section[aria-label="Building the pagoda"]',
    );
    const buildButton = buildSection
      ? null
      : [...document.querySelectorAll<HTMLElement>("button")].find((button) =>
          /^(Dựng chùa|Build again)$/.test((button.textContent ?? "").trim()),
        ) ?? null;
    const buildRoot = (buildSection ?? buildButton)?.parentElement ?? null;
    const previousBuildDisplay = buildRoot?.style.display ?? "";
    if (buildRoot !== null) {
      buildRoot.style.display = "none";
    }

    return () => {
      if (left !== null) {
        left.style.display = previousDisplay;
      }
      if (previousTabId !== null) {
        document.getElementById(previousTabId)?.click();
      }
      if (sheet !== null && sheet !== undefined) {
        sheet.style.top = previousSheet.top;
        sheet.style.height = previousSheet.height;
      }
      if (tabBar !== null && tabBar !== undefined) {
        tabBar.style.display = previousSheet.tabBarDisplay;
      }
      if (buildRoot !== null) {
        buildRoot.style.display = previousBuildDisplay;
      }
    };
  }, [active, interfaceHidden]);

  if (!active) {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-24 z-20 flex justify-center">
        <button type="button" className={`${GHOST} pointer-events-auto`} onClick={start}>
          {copy.button}
        </button>
      </div>
    );
  }

  const stopData = TOUR_STOPS[index];
  const stopCopy = copy.stops[stopData.id];
  const isLast = index === TOUR_LAST_INDEX;

  const openGuide = (): void => {
    setGuideCollapsed(false);
    // On mobile the guide lives behind a tab; on desktop the card is already
    // in the right column and expanding it is enough.
    document.getElementById("dock-tab-guide")?.click();
    stop();
  };

  return (
    <>
      <style>{`@media (max-width: 767px) {
        .timber-tour-labels-hidden button { display: none !important; }
        .timber-tour-sheet-collapsed { bottom: 10rem !important; }
      }`}</style>
      <div className="timber-tour-sheet-collapsed pointer-events-none absolute inset-x-0 bottom-[calc(46dvh+0.25rem)] z-20 flex justify-start px-3 sm:inset-x-auto sm:bottom-28 sm:left-6 sm:px-0">
      <section
        className={PANEL}
        aria-label={copy.button}
        aria-live="polite"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.14em] text-[#A89F8E]">
              {copy.counter(index + 1, TOUR_STOPS.length)}
            </p>
            <h2 className="mt-0.5 font-serif text-sm tracking-[0.04em] text-[#F1E6D0]">
              {stopCopy.title}
            </h2>
          </div>
          <button type="button" className={GHOST} onClick={stop}>
            {copy.skip}
          </button>
        </div>

        <p className="mt-1.5 line-clamp-1 text-[13px] leading-snug text-[#F1E6D0]/90 sm:mt-2 sm:line-clamp-2">
          {stopCopy.caption}
        </p>

        {/* Fact links live outside the clamp so a long caption can never hide
            them, even at 375 px. */}
        {stopData.factIds.length > 0 ? (
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[10px] leading-none">
            {stopData.factIds.map((factId) => {
              const url = factSourceUrl(factId);
              return url === null ? (
                <span key={factId} className="text-[#A89F8E]">
                  {factId}
                </span>
              ) : (
                <a
                  key={factId}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#D4A24C] underline-offset-2 hover:underline"
                >
                  {factId}
                </a>
              );
            })}
          </p>
        ) : null}

        <div className="mt-2 flex items-center justify-between gap-2 sm:mt-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className={GHOST}
              onClick={previous}
              disabled={index === 0}
            >
              {copy.previous}
            </button>
            <button type="button" className={GHOST} onClick={togglePlaying}>
              {playing ? copy.pause : copy.play}
            </button>
            <button type="button" className={GHOST} onClick={next}>
              {copy.next}
            </button>
          </div>
          <div className="flex items-center gap-1">
            {TOUR_STOPS.map((stopItem, dotIndex) => (
              <button
                key={stopItem.id}
                type="button"
                aria-label={copy.stops[stopItem.id].title}
                aria-current={dotIndex === index ? "step" : undefined}
                onClick={() => setIndex(dotIndex)}
                className={`h-1.5 w-1.5 rounded-full transition-colors ${
                  dotIndex === index
                    ? "bg-[#D4A24C]"
                    : "bg-[#F1E6D0]/25 hover:bg-[#F1E6D0]/50"
                }`}
              />
            ))}
          </div>
        </div>

        {isLast ? (
          <button type="button" className={`${GOLD} mt-2 w-full sm:mt-3`} onClick={openGuide}>
            {copy.askGuide}
          </button>
        ) : null}
      </section>
      </div>
    </>
  );
}
