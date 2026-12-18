"use client";

import { useSyncExternalStore, type JSX } from "react";
import { ACTIVE_MONUMENT, listMonuments } from "@/lib/monument";
import { AtlasHome } from "@/ui/AtlasHome";
import { MonumentViewer } from "@/ui/MonumentViewer";

type ViewerRequest = { monumentId: string };

let cachedSearch: string | null = null;
let cachedRequest: ViewerRequest | null = null;

/**
 * Parse the legacy viewer contract from the query string: `?shot=` (the
 * deterministic capture contract) or `?monument=<id>` opens the 3D room
 * directly; any other `/` URL shows the atlas home.
 */
function getViewerRequest(): ViewerRequest | null {
  const search = window.location.search;
  if (search === cachedSearch) {
    return cachedRequest;
  }
  cachedSearch = search;
  const params = new URLSearchParams(search);
  const shot = params.get("shot");
  const monument = params.get("monument");
  if (shot === null && monument === null) {
    cachedRequest = null;
  } else {
    const known =
      monument !== null &&
      listMonuments().some((entry) => entry.id === monument);
    cachedRequest = { monumentId: known ? (monument as string) : ACTIVE_MONUMENT.id };
  }
  return cachedRequest;
}

function getServerViewerRequest(): null {
  return null;
}

function subscribeViewerRequest(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

/** `/`: the heritage atlas, or the 3D viewer for `?shot=` / `?monument=`. */
export default function Home(): JSX.Element {
  const request = useSyncExternalStore(
    subscribeViewerRequest,
    getViewerRequest,
    getServerViewerRequest,
  );

  if (request !== null) {
    return <MonumentViewer monumentId={request.monumentId} />;
  }
  return <AtlasHome />;
}
