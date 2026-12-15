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
import { EyeIcon, EyeOffIcon } from "./icons";
import { InfoPanel } from "./InfoPanel";
import { usePanelCollapsed } from "./panelState";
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
 * timeline across the free width and a guide card on the right (the part info
 * panel takes the card's place while a part is selected). On mobile the same
 * controls become a tabbed bottom sheet.
 *
 * Each panel can collapse to a pill, and a focus toggle ("Hide interface", or
 * the H key) hides every panel so the 3D scene can take the screen.
 */
export function Dock(): JSX.Element {
  const lang = useView((state) => state.lang);
  const selectedPart = useView((state) => state.selectedPart);
  const { width, height } = useViewport();
  const { collapsed: guideCollapsed, setCollapsed: setGuideCollapsed } =
    usePanelCollapsed("guide");
  const [tab, setTab] = useState<Tab>("parts");
  const [hidden, setHidden] = useState(false);

  // H toggles the focus mode, except while typing in a field.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable === true
      ) {
        return;
      }
      if (event.key === "h" || event.key === "H") {
        event.preventDefault();
        setHidden((value) => !value);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // The right card is tall whenever it holds content: an open guide, or the
  // part info panel that takes its place.
  const rightOpen = !guideCollapsed || selectedPart !== null;
  const layout = useMemo(
    () => dockLayout(width, height, rightOpen),
    [width, height, rightOpen],
  );

  const floatingToggle = (
    <button
      type="button"
      onClick={() => setHidden((value) => !value)}
      aria-pressed={hidden}
      aria-label={t(hidden ? "interface.show" : "interface.hide", lang)}
      className="panel-surface pointer-events-auto fixed bottom-4 right-4 z-30 inline-flex items-center gap-2 rounded-md px-3 py-2 text-[13px] font-medium text-ui-text transition-colors hover:border-ui-gold/60 hover:text-ui-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold"
    >
      {hidden ? (
        <EyeOffIcon className="text-ui-gold" />
      ) : (
        <EyeIcon className="text-ui-gold" />
      )}
      <span>{t(hidden ? "interface.show" : "interface.hide", lang)}</span>
    </button>
  );

  if (hidden) {
    return floatingToggle;
  }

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
          <div className="flex shrink-0 items-center gap-1 border-b border-ui-border p-2">
            <div
              role="tablist"
              aria-label={t("dock.label", lang)}
              className="flex flex-1 gap-1"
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
                    onClick={() => {
                      setTab(item.id);
                      // Opening the "Ask" tab should show the guide expanded,
                      // not its collapsed pill.
                      if (item.id === "guide") {
                        setGuideCollapsed(false);
                      }
                    }}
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
            <button
              type="button"
              onClick={() => setHidden(true)}
              aria-pressed={false}
              aria-label={t("interface.hide", lang)}
              className="shrink-0 rounded-md p-1.5 text-ui-muted transition-colors hover:text-ui-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold"
            >
              <EyeIcon />
            </button>
          </div>

          <div
            role="tabpanel"
            id={`dock-panel-${tab}`}
            aria-labelledby={`dock-tab-${tab}`}
            className="no-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto p-3"
          >
            {tab === "parts" ? (
              <div className="flex flex-col gap-3">
                <ExplodeToggle />
                <PartsList />
              </div>
            ) : tab === "timeline" ? (
              <Timeline />
            ) : (
              <GuidePanel />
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
        className="no-scrollbar pointer-events-auto z-10 flex flex-col gap-2.5 overflow-y-auto"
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
        {selectedPart !== null ? <InfoPanel inline /> : <GuidePanel />}
      </div>

      {floatingToggle}
    </>
  );
}
