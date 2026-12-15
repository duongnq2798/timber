"use client";

import { useSyncExternalStore } from "react";

/**
 * Whether the "Hide interface" focus mode is on. It is a small external store
 * so the header toggle and the Dock share one value, and it is session-only
 * (never persisted) so a reload never leaves the visitor with a bare scene.
 */

let hidden = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): boolean {
  return hidden;
}

function getServerSnapshot(): boolean {
  return false;
}

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function setInterfaceHidden(next: boolean): void {
  if (hidden === next) {
    return;
  }
  hidden = next;
  emit();
}

export function toggleInterfaceHidden(): void {
  setInterfaceHidden(!hidden);
}

export function useInterfaceHidden(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Reset for tests. */
export function resetInterfaceHidden(): void {
  hidden = false;
  listeners.clear();
}
