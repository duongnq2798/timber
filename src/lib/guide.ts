import type { Bilingual, Lang } from "@/lib/data/schema";

/** Shared guide limits, imported by both the API route and the client panel. */
export const MAX_QUESTION_LENGTH = 500;

/**
 * Fixed, display-safe model label for the Nexus-routed guide. The route puts
 * this in `x-guide-model`; it never echoes an internal id or a key.
 */
export const GUIDE_MODEL_DISPLAY = "Fireworks Nexus";

/**
 * Marks the metadata record the route appends after the streamed answer. It
 * starts with a record separator so it cannot collide with prose; the client
 * splits it off before showing the text.
 */
export const GUIDE_META_MARKER = "\n\u001eGUIDE_META\u001e";

export type GuideTimings = {
  /** Milliseconds from request to first token, or null when unknown. */
  firstTokenMs: number | null;
  /** Milliseconds from request to the last token, or null when unknown. */
  totalMs: number | null;
};

const NO_TIMINGS: GuideTimings = { firstTokenMs: null, totalMs: null };

function readMs(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : null;
}

/** Append the timing record to the end of a streamed answer (server side). */
export function encodeGuideMeta(timings: GuideTimings): string {
  return (
    GUIDE_META_MARKER +
    JSON.stringify({
      firstTokenMs: timings.firstTokenMs,
      totalMs: timings.totalMs,
    })
  );
}

/**
 * Split the accumulated stream into the visible answer and its timing record.
 * While the answer is still streaming (no marker yet) the whole buffer is the
 * text; once the marker arrives the text is everything before it.
 */
export function parseGuideStream(raw: string): {
  text: string;
  timings: GuideTimings;
} {
  const index = raw.indexOf(GUIDE_META_MARKER);
  if (index < 0) {
    return { text: raw, timings: NO_TIMINGS };
  }
  const text = raw.slice(0, index);
  try {
    const value = JSON.parse(
      raw.slice(index + GUIDE_META_MARKER.length),
    ) as Record<string, unknown>;
    return {
      text,
      timings: {
        firstTokenMs: readMs(value.firstTokenMs),
        totalMs: readMs(value.totalMs),
      },
    };
  } catch {
    return { text, timings: NO_TIMINGS };
  }
}

type HeaderReader = { get(name: string): string | null };

/** Read the display-safe model name the route sets on a Nexus answer. */
export function parseGuideModel(headers: HeaderReader): string | null {
  const raw = headers.get("x-guide-model");
  return raw !== null && raw.trim().length > 0 ? raw.trim() : null;
}

/** Seconds with two decimals, using the comma the Vietnamese locale expects. */
function formatSeconds(ms: number, lang: Lang): string {
  const fixed = (ms / 1000).toFixed(2);
  return lang === "vi" ? fixed.replace(".", ",") : fixed;
}

/**
 * The meta line shown once a streamed answer finishes, e.g.
 * "Chữ đầu sau 0,42 s · xong trong 1,21 s · Fireworks Nexus" /
 * "First words in 0.42 s · done in 1.21 s · Fireworks Nexus".
 * Returns null until both timings are known.
 */
export function formatGuideTimings(
  timings: GuideTimings,
  lang: Lang,
  model: string | null = null,
): string | null {
  if (timings.firstTokenMs === null || timings.totalMs === null) {
    return null;
  }
  const first = formatSeconds(timings.firstTokenMs, lang);
  const total = formatSeconds(timings.totalMs, lang);
  const label = model ?? GUIDE_MODEL_DISPLAY;
  return lang === "vi"
    ? `Chữ đầu sau ${first} s · xong trong ${total} s · ${label}`
    : `First words in ${first} s · done in ${total} s · ${label}`;
}

/** Shown instead of the timing line when the canned fallback answered. */
export const GUIDE_OFFLINE_LINE: Bilingual = {
  vi: "Trả lời ngoại tuyến",
  en: "Answered offline",
};

export function formatGuideOffline(lang: Lang): string {
  return GUIDE_OFFLINE_LINE[lang];
}
