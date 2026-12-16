"use client";

import type { JSX } from "react";
import { t } from "@/lib/i18n/strings";
import { useTimber } from "@/lib/store";

/**
 * Whether the browser can create a WebGL context at all. Lives beside the
 * notice (rather than in the scene module) so the page can ask without
 * pulling three.js into the initial bundle.
 */
export function hasWebGL(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Shown instead of the canvas when the browser cannot create a WebGL context. */
export function WebGLNotice(): JSX.Element {
  const lang = useTimber((state) => state.lang);

  return (
    <div role="status" className="flex h-full items-center justify-center p-6">
      <p className="max-w-md rounded-[2px] border border-ke bg-giay px-6 py-5 text-center font-text text-[15px] leading-relaxed text-muc">
        {t("webgl.unavailable", lang)}
      </p>
    </div>
  );
}
