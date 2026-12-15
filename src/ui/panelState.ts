"use client";

import { useSyncExternalStore } from "react";

/**
 * Collapse state for the three dock panels, remembered in localStorage.
 *
 * The store is a tiny external store so every panel (and the Dock layout) can
 * read and change the same state without prop drilling. It is safe on the
 * server: the server snapshot is "all expanded", and the real value (stored
 * preference, or the width-based default) is read on the client.
 */

export type PanelId = "parts" | "timeline" | "guide";
export type PanelCollapsed = Record<PanelId, boolean>;

export const PANEL_IDS: PanelId[] = ["parts", "timeline", "guide"];
export const PANEL_STORAGE_KEY = "timber.dock.panels";

/** Below this width the parts and guide panels start collapsed. */
export const COLLAPSE_BREAKPOINT = 1024;

/**
 * The default collapse state for a viewport width. The guide starts collapsed
 * at every width so it never covers the pagoda; the parts rail collapses only
 * on narrow screens and the timeline stays open.
 */
export function defaultCollapsed(width: number): PanelCollapsed {
  return { parts: width < COLLAPSE_BREAKPOINT, timeline: false, guide: true };
}

/** Parse a stored value, ignoring anything that is not a valid panel record. */
export function parseCollapsed(raw: string | null): PanelCollapsed | null {
  if (raw === null) {
    return null;
  }
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) {
      return null;
    }
    const record = value as Record<string, unknown>;
    const result: PanelCollapsed = { parts: false, timeline: false, guide: false };
    let found = false;
    for (const id of PANEL_IDS) {
      if (typeof record[id] === "boolean") {
        result[id] = record[id];
        found = true;
      }
    }
    return found ? result : null;
  } catch {
    return null;
  }
}

export function serializeCollapsed(state: PanelCollapsed): string {
  return JSON.stringify({
    parts: state.parts,
    timeline: state.timeline,
    guide: state.guide,
  });
}

const SERVER_SNAPSHOT: PanelCollapsed = defaultCollapsed(1280);

let cached: PanelCollapsed | null = null;
const listeners = new Set<() => void>();

function readInitial(): PanelCollapsed {
  if (typeof window === "undefined") {
    return SERVER_SNAPSHOT;
  }
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(PANEL_STORAGE_KEY);
  } catch {
    stored = null;
  }
  const base = parseCollapsed(stored) ?? defaultCollapsed(window.innerWidth || 1280);
  // The guide must never open by itself on load — it would cover the pagoda's
  // roof. It always starts as its pill; the parts rail and timeline still
  // remember their stored state.
  return { ...base, guide: true };
}

function getSnapshot(): PanelCollapsed {
  if (cached === null) {
    cached = readInitial();
  }
  return cached;
}

function getServerSnapshot(): PanelCollapsed {
  return SERVER_SNAPSHOT;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function persist(state: PanelCollapsed): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(PANEL_STORAGE_KEY, serializeCollapsed(state));
  } catch {
    // Private mode or a full quota: keep the in-memory value.
  }
}

export function setPanelCollapsed(id: PanelId, collapsed: boolean): void {
  const current = getSnapshot();
  if (current[id] === collapsed) {
    return;
  }
  cached = { ...current, [id]: collapsed };
  persist(cached);
  for (const listener of listeners) {
    listener();
  }
}

export function togglePanelCollapsed(id: PanelId): void {
  setPanelCollapsed(id, !getSnapshot()[id]);
}

export function usePanelCollapsed(id: PanelId): {
  collapsed: boolean;
  toggle: () => void;
  setCollapsed: (collapsed: boolean) => void;
} {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return {
    collapsed: state[id],
    toggle: () => togglePanelCollapsed(id),
    setCollapsed: (collapsed) => setPanelCollapsed(id, collapsed),
  };
}

/** Reset the cached state. Tests call this between cases. */
export function resetPanelState(): void {
  cached = null;
  listeners.clear();
}
