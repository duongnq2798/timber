import type { JSX } from "react";

/**
 * "Timber" in ink followed by "Mộc Bản" in bank, on one line in the serif
 * display face. No Chinese characters.
 */
export function Wordmark(): JSX.Element {
  return (
    <h1 className="font-serif text-[28px] leading-[32px] tracking-tight text-ink">
      <span>Timber</span> <span className="text-bank">Mộc Bản</span>
    </h1>
  );
}
