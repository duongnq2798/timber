"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import { t } from "@/lib/i18n/strings";
import { useTimber } from "@/lib/store";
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

/**
 * Option C "Tĩnh": a full-bleed Light Studio canvas under a calm editorial
 * frame. No panel opens on load.
 */
export default function Home() {
  const lang = useTimber((state) => state.lang);
  const uiHidden = useTimber((state) => state.uiHidden);
  const webgl = useSyncExternalStore(
    subscribeToWebgl,
    getWebglSnapshot,
    getServerWebglSnapshot,
  );
  useShortcuts();

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-giay text-muc">
      <div className="absolute inset-0 z-0">
        {webgl === false ? <WebGLNotice /> : <Scene />}
      </div>

      <div
        className="paper-grain pointer-events-none absolute inset-0 z-[2]"
        aria-hidden="true"
      />

      {uiHidden ? null : (
        <>
          <div className="fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3 sm:p-4">
            <div className="flex items-center gap-4">
              <PartsDrawer />
              <InfoSheet />
            </div>
            <div className="flex flex-col items-end gap-1.5 lg:flex-row lg:items-center lg:gap-4">
              <ProvenanceToggle />
              <LangToggle />
            </div>
          </div>

          <header className="pointer-events-none fixed inset-x-0 top-[92px] z-10 px-3 text-center lg:top-4">
            <span className="inline-grid h-11 w-11 place-items-center rounded-[2px] bg-son font-display text-[13px] font-medium leading-[1.05] tracking-[0.02em] text-[#F3E2D0]">
              Mộc
              <br />
              Bản
            </span>
            <h1 className="mt-3 font-display text-[22px] font-normal leading-none tracking-[0.14em] text-muc sm:text-[30px]">
              CHÙA MỘT CỘT
            </h1>
            <p className="mt-2 font-text text-[14px] italic leading-none text-muc-nhat sm:text-[15px]">
              {t("app.subtitle", lang)}
            </p>
          </header>

          <Inspector />

          <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-4">
            <ModeBar />
          </footer>
        </>
      )}
    </main>
  );
}
