/**
 * Coordination of the `window.__timberDecorReady` capture contract across
 * every finish-only decor subtree mounted for one monument (for example the
 * Chùa Một Cột lotus/altar decor and the Stage 6.5 detail layer together).
 *
 * Each decor root registers itself as mounted *outside* its own Suspense
 * boundary and as resolved *inside* it once its textures and GLBs have
 * loaded. The flag only flips true when every mounted subtree has resolved,
 * so a capture never starts while one of two decor layers is still loading.
 */

declare global {
  interface Window {
    /** True once every mounted decor subtree has loaded and mounted. */
    __timberDecorReady?: boolean;
  }
}

const mounted = new Set<string>();
const resolved = new Set<string>();

function refresh(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.__timberDecorReady =
    mounted.size > 0 && resolved.size === mounted.size;
}

/** Register a decor subtree as mounted (before its assets resolve). */
export function mountDecorSubtree(id: string): void {
  mounted.add(id);
  resolved.delete(id);
  refresh();
}

/** Mark a mounted decor subtree as fully loaded and rendered. */
export function resolveDecorSubtree(id: string): void {
  if (mounted.has(id)) {
    resolved.add(id);
  }
  refresh();
}

/** Remove a decor subtree on unmount. */
export function unmountDecorSubtree(id: string): void {
  mounted.delete(id);
  resolved.delete(id);
  refresh();
}

/** Snapshot of the coordination state, for unit tests. */
export function decorReadyState(): { mounted: string[]; resolved: string[] } {
  return { mounted: [...mounted], resolved: [...resolved] };
}

/** Reset the coordination state, for unit tests. */
export function resetDecorReady(): void {
  mounted.clear();
  resolved.clear();
  refresh();
}
