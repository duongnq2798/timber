import type { Bilingual, Lang } from "@/lib/data/schema";
import type { Fact } from "@/server/guide/facts";
import qaData from "../../data/qa-fallback.chua-mot-cot.json";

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

/**
 * Keyword retrieval for the guide prompt. Sending all facts makes the model
 * wait ~1.5 s on prompt processing, so the route sends only the facts that
 * match the question (plus the core facts) and keeps the prompt short.
 */

/** Facts every answer may rely on: founding, the legend and the 1955 rebuild. */
export const CORE_FACT_IDS: readonly string[] = ["F01", "F02", "F11"];
export const RETRIEVAL_TOP_N = 8;

const RETRIEVAL_STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "did", "do", "does",
  "for", "from", "how", "in", "is", "it", "its", "of", "on", "or", "that",
  "the", "this", "to", "was", "were", "what", "when", "where", "which",
  "who", "why", "with",
  "va", "la", "cua", "co", "cho", "cac", "nhung", "mot", "gi", "nao",
  "voi", "thi", "ma", "ra", "den", "tu", "trong", "tren", "duoc", "bi",
  "khi", "nhu", "hay", "da", "se", "dang", "nay", "do", "boi",
]);

/** Lowercase, strip diacritics and punctuation, and split into words. */
function retrievalTokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(
      (token) =>
        (token.length > 1 || /^\d+$/.test(token)) &&
        !RETRIEVAL_STOPWORDS.has(token),
    );
}

function bigrams(tokens: string[]): string[] {
  const pairs: string[] = [];
  for (let i = 0; i + 1 < tokens.length; i += 1) {
    pairs.push(`${tokens[i]} ${tokens[i + 1]}`);
  }
  return pairs;
}

function scoreFact(fact: Fact, questionTokens: string[], questionBigrams: string[]): number {
  const factTokens = retrievalTokens(`${fact.vi} ${fact.en}`);
  const tokenSet = new Set(factTokens);
  const bigramSet = new Set(bigrams(factTokens));
  let score = 0;
  for (const token of questionTokens) {
    if (tokenSet.has(token)) score += 1;
  }
  for (const pair of questionBigrams) {
    if (bigramSet.has(pair)) score += 2;
  }
  return score;
}

type CannedQA = { question: Record<Lang, string>; factIds: string[] };

const CANNED_QA = qaData as CannedQA[];

/**
 * The fact ids of the curated question that best matches, if any. Keyword
 * retrieval alone cannot map "how big" to the diameter/height facts, so a
 * close match to a curated question contributes its cited facts.
 */
function curatedFactIds(questionTokens: string[]): string[] {
  const asked = new Set(questionTokens);
  let bestScore = 0;
  let bestIds: string[] = [];
  for (const qa of CANNED_QA) {
    const target = new Set(retrievalTokens(`${qa.question.vi} ${qa.question.en}`));
    let score = 0;
    for (const token of asked) {
      if (target.has(token)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIds = qa.factIds;
    }
  }
  return bestScore >= 2 ? bestIds : [];
}

/**
 * Pick the facts to send with a question: the top `topN` by keyword/bigram
 * score, always unioned with the core facts and any facts a close curated
 * question cites. Returns them in their original order so the prompt is stable.
 */
export function selectFacts(
  question: string,
  facts: Fact[],
  options: { topN?: number; coreIds?: readonly string[] } = {},
): Fact[] {
  const topN = options.topN ?? RETRIEVAL_TOP_N;
  const coreIds = options.coreIds ?? CORE_FACT_IDS;
  const tokens = [...new Set(retrievalTokens(question))];
  const pairs = bigrams(tokens);

  const ranked = facts
    .map((fact) => ({ fact, score: scoreFact(fact, tokens, pairs) }))
    .sort((a, b) => b.score - a.score || a.fact.id.localeCompare(b.fact.id));

  const chosen = new Set<string>([...coreIds, ...curatedFactIds(tokens)]);
  for (const { fact, score } of ranked) {
    if (chosen.size >= topN) break;
    if (score <= 0) break;
    chosen.add(fact.id);
  }
  return facts.filter((fact) => chosen.has(fact.id));
}
