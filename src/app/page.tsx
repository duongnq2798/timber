"use client";

import dynamic from "next/dynamic";
import { useEffect, useSyncExternalStore } from "react";
import { t } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { BuildControls } from "@/ui/BuildControls";
import { Dock } from "@/ui/Dock";
import { FocusToggle } from "@/ui/FocusToggle";
import { LangToggle } from "@/ui/LangToggle";
import { TourControls } from "@/ui/TourControls";
import { WebGLNotice, hasWebGL } from "@/ui/WebGLNotice";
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
  const total = useView((state) => state.build.total);
  const hydrateBuild = useView((state) => state.hydrateBuild);
  const webgl = useSyncExternalStore(
    subscribeToWebgl,
    getWebglSnapshot,
    getServerWebglSnapshot,
  );

  // The server renders the completed build; apply the client-only state
  // (sessionStorage / reduced motion) right after mount so the first client
  // render still matches the server and there is no hydration mismatch.
  useEffect(() => {
    hydrateBuild();
  }, [hydrateBuild]);

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-haze text-ink">
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-4 p-5 sm:p-6">
        <div className="pointer-events-auto">
          <Wordmark />
          <p className="mt-2 max-w-[22rem] font-serif text-xs leading-relaxed text-ink/70">
            {t("app.tagline", lang)}
          </p>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          <FocusToggle />
          <LangToggle />
        </div>
      </header>

      <div className="absolute inset-0">
        {webgl === false ? (
          <WebGLNotice />
        ) : (
          // Keep the scene invisible until the assembly census has run, so the
          // finished pagoda never flashes before the first build frame.
          <div
            className={`absolute inset-0 transition-opacity duration-300 motion-reduce:transition-none ${
              total > 0 ? "opacity-100" : "opacity-0"
            }`}
          >
            <Scene />
          </div>
        )}
      </div>

      {/* "Dựng chùa" (V5c): play/pause, scrubber, speed and the piece counter.
          Without WebGL there is no scene to assemble, so the panel is not
          mounted at all. */}
      {webgl === true ? <BuildControls /> : null}
      {webgl === true ? <TourControls /> : null}

      {/* Dock (V3d): parts rail, timeline bar, guide card / info panel, mobile sheet. */}
      <Dock />
    </main>
  );
}
