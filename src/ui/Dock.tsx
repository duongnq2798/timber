"use client";

import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type JSX,
} from "react";
import { t } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { DOCK, dockLayout, type Rect } from "./dockLayout";
import { ExplodeToggle } from "./ExplodeToggle";
import { GuidePanel } from "./GuidePanel";
import { InfoPanel } from "./InfoPanel";
import { PartsList } from "./PartsList";
import { Timeline } from "./Timeline";

type Tab = "parts" | "timeline" | "guide";

const DEFAULT_VIEWPORT = { width: 1280, height: 800 };

function useViewport(): { width: number; height: number } {
  const [viewport, setViewport] = useState(DEFAULT_VIEWPORT);

  useEffect(() => {
    const measure = () =>
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  return viewport;
}

function rectStyle(rect: Rect): CSSProperties {
  return {
    position: "absolute",
    left: rect.x,
    top: rect.y,
    width: rect.width,
    height: rect.height,
  };
}

/**
 * The interface dock. On desktop it places a parts rail on the left, a slim
 * timeline across the free width and a collapsible guide card on the right
 * (the part info panel takes the card's place while a part is selected). On
 * mobile the same controls become a tabbed bottom sheet.
 *
 * Positions come from `dockLayout`, so the regions never overlap and the side
 * panels stay within a quarter of the viewport.
 */
export function Dock(): JSX.Element {
  const lang = useView((state) => state.lang);
  const selectedPart = useView((state) => state.selectedPart);
  const { width, height } = useViewport();
  const [guideOpen, setGuideOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("parts");

  // The right card is tall whenever it holds content: an open guide, or the
  // part info panel that takes its place.
  const rightOpen = guideOpen || selectedPart !== null;
  const layout = useMemo(
    () => dockLayout(width, height, rightOpen),
    [width, height, rightOpen],
  );

  if (layout.mode === "mobile" && layout.sheet !== null) {
    const tabs: { id: Tab; label: string }[] = [
      { id: "parts", label: t("parts.label", lang) },
      { id: "timeline", label: t("timeline.label", lang) },
      { id: "guide", label: t("dock.guideTab", lang) },
    ];

    return (
      <>
        <div
          data-dock-region="sheet"
          style={rectStyle(layout.sheet)}
          className="panel-surface pointer-events-auto z-10 flex flex-col rounded-t-md"
        >
          <div
            role="tablist"
            aria-label={t("dock.label", lang)}
            className="flex shrink-0 gap-1 border-b border-ui-border p-2"
          >
            {tabs.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  id={`dock-tab-${item.id}`}
                  aria-selected={active}
                  aria-controls={`dock-panel-${item.id}`}
                  onClick={() => setTab(item.id)}
                  className={`flex-1 rounded-md border px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold ${
                    active
                      ? "border-ui-gold text-ui-gold"
                      : "border-transparent text-ui-muted hover:text-ui-text"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            id={`dock-panel-${tab}`}
            aria-labelledby={`dock-tab-${tab}`}
            className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3"
          >
            {tab === "parts" ? (
              <div className="flex flex-col gap-3">
                <ExplodeToggle />
                <PartsList />
              </div>
            ) : tab === "timeline" ? (
              <Timeline />
            ) : (
              <GuidePanel defaultOpen />
            )}
          </div>
        </div>

        {selectedPart !== null ? <InfoPanel /> : null}
      </>
    );
  }

  if (
    layout.left === null ||
    layout.timeline === null ||
    layout.right === null
  ) {
    return <></>;
  }

  return (
    <>
      <div
        data-dock-region="left"
        style={rectStyle(layout.left)}
        className="pointer-events-auto z-10 flex flex-col gap-2.5"
      >
        <ExplodeToggle />
        <PartsList />
      </div>

      {/* The timeline is anchored to the bottom edge so its expandable detail
          grows upward instead of forcing a scrollbar in a fixed box. */}
      <div
        data-dock-region="timeline"
        style={{
          position: "absolute",
          left: layout.timeline.x,
          width: layout.timeline.width,
          bottom: DOCK.margin,
        }}
        className="pointer-events-auto z-10"
      >
        <Timeline />
      </div>

      <div
        data-dock-region="right"
        style={rectStyle(layout.right)}
        className="pointer-events-auto z-20 overflow-hidden"
      >
        {selectedPart !== null ? (
          <InfoPanel inline />
        ) : (
          <GuidePanel open={guideOpen} onOpenChange={setGuideOpen} />
        )}
      </div>
    </>
  );
}
