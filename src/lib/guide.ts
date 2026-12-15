import type { Bilingual, Lang } from "@/lib/data/schema";

/** Shared guide limits, imported by both the API route and the client panel. */
export const MAX_QUESTION_LENGTH = 500;

/**
 * Fixed, display-safe model label for the Nexus-routed guide. The route puts
 * this in `x-guide-model`; it never echoes an internal id or a key.
 */
export const GUIDE_MODEL_DISPLAY = "Fireworks Nexus";

export type GuideLatency = {
  /** Milliseconds from request to first token, or null when unavailable. */
  latencyMs: number | null;
  /** Display-safe model name, or null when unavailable. */
  model: string | null;
};

type HeaderReader = { get(name: string): string | null };

/** Read the latency and model headers the API route sets on a Nexus answer. */
export function parseGuideLatency(headers: HeaderReader): GuideLatency {
  const rawLatency = headers.get("x-guide-latency-ms");
  const parsed = rawLatency === null ? Number.NaN : Number(rawLatency);
  const latencyMs =
    Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : null;

  const rawModel = headers.get("x-guide-model");
  const model =
    rawModel !== null && rawModel.trim().length > 0 ? rawModel.trim() : null;

  return { latencyMs, model };
}

/** Seconds with two decimals, using the comma the Vietnamese locale expects. */
function formatSeconds(latencyMs: number, lang: Lang): string {
  const fixed = (latencyMs / 1000).toFixed(2);
  return lang === "vi" ? fixed.replace(".", ",") : fixed;
}

/**
 * The small meta line shown under a guide answer, e.g.
 * "Trả lời trong 0,62 s · Fireworks Nexus" /
 * "Answered in 0.62 s · Fireworks Nexus".
 * Returns null when the server did not report a latency.
 */
export function formatGuideLatency(
  latency: GuideLatency,
  lang: Lang,
): string | null {
  if (latency.latencyMs === null) {
    return null;
  }
  const seconds = formatSeconds(latency.latencyMs, lang);
  const model = latency.model ?? GUIDE_MODEL_DISPLAY;
  return lang === "vi"
    ? `Trả lời trong ${seconds} s · ${model}`
    : `Answered in ${seconds} s · ${model}`;
}

/** Shown instead of the latency line when the canned fallback answered. */
export const GUIDE_OFFLINE_LINE: Bilingual = {
  vi: "Trả lời ngoại tuyến",
  en: "Answered offline",
};

export function formatGuideOffline(lang: Lang): string {
  return GUIDE_OFFLINE_LINE[lang];
}
