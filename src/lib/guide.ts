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
 * starts with a record separator so it cannot collide with prose. A bare
 * marker is never trusted as the trailer (model output could echo it); the
 * real record is framed with a per-request nonce.
 */
export const GUIDE_META_MARKER = "\n\u001eGUIDE_META\u001e";

/** Response header carrying the per-request trailer nonce. */
export const GUIDE_META_NONCE_HEADER = "x-guide-meta-nonce";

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
export function encodeGuideMeta(timings: GuideTimings, nonce: string): string {
  return (
    GUIDE_META_MARKER +
    nonce +
    "\u001e" +
    JSON.stringify({
      firstTokenMs: timings.firstTokenMs,
      totalMs: timings.totalMs,
    })
  );
}

function parseTimings(json: string): GuideTimings | null {
  try {
    const value = JSON.parse(json) as Record<string, unknown>;
    return {
      firstTokenMs: readMs(value.firstTokenMs),
      totalMs: readMs(value.totalMs),
    };
  } catch {
    return null;
  }
}

// A marker line (marker plus whatever follows on that line) is stripped from
// the visible answer, so a model that echoes the marker cannot show it or
// forge timings.
const MARKER_LINE = /\n\u001eGUIDE_META\u001e[^\n]*/gu;

/** Drop a trailing partial marker so a chunk-split marker never flashes. */
function stripTrailingPartialMarker(text: string): string {
  const max = Math.min(text.length, GUIDE_META_MARKER.length - 1);
  for (let length = max; length >= 2; length -= 1) {
    if (GUIDE_META_MARKER.startsWith(text.slice(text.length - length))) {
      return text.slice(0, text.length - length);
    }
  }
  return text;
}

function cleanAnswerText(text: string): string {
  return stripTrailingPartialMarker(text.replace(MARKER_LINE, ""));
}

/**
 * Split the accumulated stream into the visible answer and its timing record.
 *
 * The record is accepted only when it is framed with the per-request nonce and
 * is the true end of the buffer (the JSON after the frame parses to the end).
 * Anything else — including a marker the model echoed inside its answer — is
 * treated as answer text, with the marker stripped. While tokens are still
 * arriving there is no accepted record, so the visible answer grows token by
 * token.
 */
export function parseGuideStream(
  raw: string,
  nonce: string | null,
): { text: string; timings: GuideTimings } {
  let textEnd = raw.length;
  let timings: GuideTimings = NO_TIMINGS;

  if (nonce !== null && nonce.length > 0) {
    const frame = `${GUIDE_META_MARKER}${nonce}\u001e`;
    const index = raw.lastIndexOf(frame);
    if (index >= 0) {
      const parsed = parseTimings(raw.slice(index + frame.length));
      if (parsed !== null) {
        textEnd = index;
        timings = parsed;
      }
    }
  }

  return { text: cleanAnswerText(raw.slice(0, textEnd)), timings };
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
