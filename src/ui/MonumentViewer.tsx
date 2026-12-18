"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type JSX,
} from "react";
import { ACTIVE_MONUMENT, getMonument, listMonuments } from "@/lib/monument";
import { useTimber } from "@/lib/store";
import { FinishToggle } from "@/ui/FinishToggle";
import { InfoSheet } from "@/ui/InfoSheet";
import { Inspector } from "@/ui/Inspector";
import { LangToggle } from "@/ui/LangToggle";
import { ModeBar } from "@/ui/ModeBar";
import { PartsDrawer } from "@/ui/PartsDrawer";
import { ProvenanceToggle } from "@/ui/ProvenanceToggle";
import { WebGLNotice, hasWebGL } from "@/ui/WebGLNotice";
import { useShortcuts } from "@/ui/useShortcuts";

const Scene = dynamic(() => import("@/scene/Scene").then((mod) => mod.Scene), {
  ssr: false,
  loading: () => null,
});

/** Minimum clear height the 3D stage keeps between the chrome insets. */
const MIN_STAGE_HEIGHT_PX = 160;

// The WebGL probe is an external, browser-only value: read it once through
// useSyncExternalStore so the server and the first client render agree (null),
// then the real answer arrives without a setState-in-effect cascade.
let webglCache: boolean | null = null;
function getWebglSnapshot(): boolean {
  if (webglCache === null) {
    webglCache = hasWebGL();
  }
  return webglCache;
}
function getServerWebglSnapshot(): boolean | null {
  return null;
}
const subscribeToWebgl = () => () => {};

export type MonumentViewerProps = {
  /** Monument id from the route; unknown ids fall back to the active one. */
  monumentId?: string;
  /** Show the thin `← Atlat Di sản` link back to the atlas home. */
  showBackToAtlas?: boolean;
};

/**
 * Option C "Tĩnh": a full-bleed Light Studio canvas under a calm editorial
 * frame. No panel opens on load.
 */
export function MonumentViewer({
  monumentId = ACTIVE_MONUMENT.id,
  showBackToAtlas = false,
}: MonumentViewerProps): JSX.Element {
  const lang = useTimber((state) => state.lang);
  const uiHidden = useTimber((state) => state.uiHidden);
  const monumentIdInStore = useTimber((state) => state.monumentId);
  const webgl = useSyncExternalStore(
    subscribeToWebgl,
    getWebglSnapshot,
    getServerWebglSnapshot,
  );
  useShortcuts();

  const requestedId = listMonuments().some(
    (entry) => entry.id === monumentId,
  )
    ? monumentId
    : ACTIVE_MONUMENT.id;

  // Keep the single store on the monument the route asks for.
  useEffect(() => {
    if (useTimber.getState().monumentId !== requestedId) {
      useTimber.getState().setMonumentId(requestedId);
    }
  }, [requestedId]);

  const monument = getMonument(monumentIdInStore);

  // Measure the chrome around the canvas so the camera frames the building in
  // the clear band between the header and the mode bar, derived from the
  // actual layout rather than per-screen constants.
  const controlsRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const [insets, setInsets] = useState<{ top: number; bottom: number } | null>(
    null,
  );

  useLayoutEffect(() => {
    if (uiHidden) {
      return;
    }
    const measure = () => {
      const height = window.innerHeight;
      const rawTop = Math.max(
        controlsRef.current?.getBoundingClientRect().bottom ?? 0,
        headerRef.current?.getBoundingClientRect().bottom ?? 0,
      );
      const footerTop = footerRef.current?.getBoundingClientRect().top ?? height;
      let top = Math.max(0, Math.round(rawTop));
      let bottom = Math.max(0, Math.round(height - footerTop));
      // Never let the chrome squeeze the 3D stage below a usable clear band.
      const maxChrome = Math.max(0, height - MIN_STAGE_HEIGHT_PX);
      if (top + bottom > maxChrome) {
        const scale = maxChrome / (top + bottom);
        top = Math.round(top * scale);
        bottom = Math.round(bottom * scale);
      }
      const next = { top, bottom };
      setInsets((current) =>
        current !== null &&
        current.top === next.top &&
        current.bottom === next.bottom
          ? current
          : next,
      );
    };
    measure();
    window.addEventListener("resize", measure);
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (observer !== null) {
      if (controlsRef.current !== null) observer.observe(controlsRef.current);
      if (headerRef.current !== null) observer.observe(headerRef.current);
      if (footerRef.current !== null) observer.observe(footerRef.current);
    }
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [uiHidden, lang, webgl]);

  const effectiveInsets = uiHidden
    ? { top: 0, bottom: 0 }
    : (insets ?? { top: 0, bottom: 0 });

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-giay text-muc">
      <div className="absolute inset-0 z-0">
        {webgl === false ? (
          <WebGLNotice />
        ) : uiHidden || insets !== null ? (
          <Scene
            topInsetPx={effectiveInsets.top}
            bottomInsetPx={effectiveInsets.bottom}
          />
        ) : null}
      </div>

      <div
        className="paper-grain pointer-events-none absolute inset-0 z-[2]"
        aria-hidden="true"
      />

      {uiHidden ? null : (
        <>
          <div
            ref={controlsRef}
            data-viewer-top-chrome="true"
            className="pointer-events-none fixed inset-x-0 top-0 z-30 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-2 px-3 py-2.5 sm:gap-x-2 sm:px-4 sm:py-3 lg:block lg:p-4"
          >
            <div
              data-viewer-nav-row="true"
              className="pointer-events-auto order-1 flex flex-1 items-center gap-2.5 whitespace-nowrap sm:gap-4 lg:order-none lg:flex-none"
            >
              {showBackToAtlas ? (
                <Link
                  href="/"
                  className="ui-transition rounded-[2px] font-ui text-[12px] font-medium text-muc-nhat underline decoration-[1px] underline-offset-4 hover:text-sen"
                >
                  <span className="sm:hidden">
                    {lang === "vi" ? "← Atlat" : "← Atlas"}
                  </span>
                  <span className="hidden sm:inline">
                    {lang === "vi" ? "← Atlat Di sản" : "← Heritage Atlas"}
                  </span>
                </Link>
              ) : null}
              <PartsDrawer />
              <InfoSheet />
            </div>

            <div className="contents lg:absolute lg:right-4 lg:top-4 lg:flex lg:items-center lg:gap-4">
              <div className="pointer-events-auto order-4 lg:order-none">
                <FinishToggle />
              </div>
              <div className="pointer-events-auto order-2 lg:order-none">
                <LangToggle />
              </div>
            </div>

            <div className="pointer-events-auto order-5 lg:order-none lg:absolute lg:left-4 lg:top-14">
              <ProvenanceToggle />
            </div>

            <header
              ref={headerRef}
              data-viewer-header="true"
              className="pointer-events-none order-3 basis-full px-1 text-center lg:order-none lg:absolute lg:inset-x-0 lg:top-4 lg:px-3"
            >
              <div className="flex items-center justify-center gap-2.5 lg:flex-col lg:gap-0">
                <span className="inline-grid h-8 w-8 shrink-0 place-items-center rounded-[2px] bg-son font-display text-[10px] font-medium leading-[1.05] tracking-[0.02em] text-[#F3E2D0] lg:h-11 lg:w-11 lg:text-[13px]">
                  Mộc
                  <br />
                  Bản
                </span>
                <h1 className="font-display text-[16px] font-normal leading-none tracking-[0.1em] text-muc sm:text-[20px] lg:mt-3 lg:text-[30px] lg:tracking-[0.14em]">
                  {monument.name.vi.toUpperCase()}
                </h1>
              </div>
              <p className="mt-2 hidden font-text text-[15px] italic leading-none text-muc-nhat lg:block">
                {monument.name.en}, {monument.location[lang]}
              </p>
            </header>
          </div>

          <Inspector />

          <footer
            ref={footerRef}
            data-viewer-footer="true"
            className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-4"
          >
            <ModeBar />
          </footer>
        </>
      )}
    </main>
  );
}
