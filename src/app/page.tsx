"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import { t } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { ExplodeToggle } from "@/ui/ExplodeToggle";
import { GuidePanel } from "@/ui/GuidePanel";
import { InfoPanel } from "@/ui/InfoPanel";
import { LangToggle } from "@/ui/LangToggle";
import { PartsList } from "@/ui/PartsList";
import { WebGLNotice, hasWebGL } from "@/ui/WebGLNotice";
import { Timeline } from "@/ui/Timeline";
import { Wordmark } from "@/ui/Wordmark";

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

export default function Home() {
  const lang = useView((state) => state.lang);
  const webgl = useSyncExternalStore(
    subscribeToWebgl,
    getWebglSnapshot,
    getServerWebglSnapshot,
  );

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-haze text-ink">
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-4 p-5 sm:p-6">
        <div className="pointer-events-auto">
          <Wordmark />
          <p className="mt-2 max-w-[22rem] font-serif text-xs leading-relaxed text-ink/70">
            {t("app.tagline", lang)}
          </p>
        </div>
        <div className="pointer-events-auto">
          <LangToggle />
        </div>
      </header>

      <div className="absolute inset-0">
        {webgl === false ? <WebGLNotice /> : <Scene />}
      </div>

      {/* Timeline (T9) — kept in its own block so parallel tasks merge cleanly. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 p-4 sm:p-6">
        <div className="pointer-events-auto mx-auto w-full max-w-2xl">
          <Timeline />
        </div>
      </div>

      {/* Explode + parts list (T8) — left column, clear of the centred timeline. */}
      <div className="absolute left-5 top-1/2 z-10 flex -translate-y-1/2 flex-col items-start gap-3">
        <ExplodeToggle />
        <PartsList />
      </div>

      <InfoPanel />

      {/* T11: guide panel (kept in its own block so parallel page edits stay mergeable). */}
      <GuidePanel />
    </main>
  );
}
