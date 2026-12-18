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
import { MonumentSwitcher } from "@/ui/MonumentSwitcher";
import { PartsDrawer } from "@/ui/PartsDrawer";
import { WebGLNotice, hasWebGL } from "@/ui/WebGLNotice";
import { useShortcuts } from "@/ui/useShortcuts";

const Scene = dynamic(() => import("@/scene/Scene").then((mod) => mod.Scene), {
  ssr: false,
  loading: () => null,
});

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

  // Keep the single store on the monument the route asks for, then follow any
  // switch made through MonumentSwitcher.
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
      const top = Math.max(
        controlsRef.current?.getBoundingClientRect().bottom ?? 0,
        headerRef.current?.getBoundingClientRect().bottom ?? 0,
      );
      const footerTop = footerRef.current?.getBoundingClientRect().top ?? height;
      const next = {
        top: Math.max(0, Math.round(top)),
        bottom: Math.max(0, Math.round(height - footerTop)),
      };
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
            className="fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3 sm:p-4"
          >
            <div className="flex items-center gap-4">
              {showBackToAtlas ? (
                <Link
                  href="/"
                  className="ui-transition rounded-[2px] font-ui text-[12px] font-medium text-muc-nhat underline decoration-[1px] underline-offset-4 hover:text-sen"
                >
                  {lang === "vi" ? "← Atlat Di sản" : "← Heritage Atlas"}
                </Link>
              ) : null}
              <PartsDrawer />
              <InfoSheet />
            </div>
            <div className="flex flex-col items-end gap-1.5 lg:flex-row lg:items-center lg:gap-4">
              <FinishToggle />
              <LangToggle />
            </div>
          </div>

          <header
            ref={headerRef}
            className="pointer-events-none fixed inset-x-0 top-[92px] z-10 px-3 text-center lg:top-4"
          >
            <span className="inline-grid h-11 w-11 place-items-center rounded-[2px] bg-son font-display text-[13px] font-medium leading-[1.05] tracking-[0.02em] text-[#F3E2D0]">
              Mộc
              <br />
              Bản
            </span>
            <h1 className="mt-3 font-display text-[22px] font-normal leading-none tracking-[0.14em] text-muc sm:text-[30px]">
              {monument.name.vi.toUpperCase()}
            </h1>
            <p className="mt-2 font-text text-[14px] italic leading-none text-muc-nhat sm:text-[15px]">
              {monument.name.en}, {monument.location[lang]}
            </p>
            <MonumentSwitcher />
          </header>

          <Inspector />

          <footer
            ref={footerRef}
            className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-4"
          >
            <ModeBar />
          </footer>
        </>
      )}
    </main>
  );
}
