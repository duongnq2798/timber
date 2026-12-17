"use client";

import { useEffect } from "react";
import { handleKey, isTypingTarget } from "@/lib/shortcuts";

/**
 * Global keyboard shortcuts: H (hide/show UI), Esc (close inspector or
 * drawer and deselect), Space (play/pause in build only), R (reset camera),
 * 1-4 (camera presets).
 * None fire while typing in an input or with a modifier held.
 */
export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const handled = handleKey(event.key, {
        typing: isTypingTarget(event.target),
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
      });
      if (handled) {
        event.preventDefault();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
