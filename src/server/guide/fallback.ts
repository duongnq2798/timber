import qaJson from "../../../data/qa-fallback.chua-mot-cot.json";
import type { Lang } from "@/lib/data/schema";
import { STRINGS } from "@/lib/i18n/strings";

export type FallbackQA = {
  id: string;
  question: Record<Lang, string>;
  answer: Record<Lang, string>;
  factIds: string[];
};

const QA = qaJson as FallbackQA[];

const STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "do",
  "does",
  "did",
  "for",
  "how",
  "in",
  "is",
  "it",
  "of",
  "on",
  "or",
  "the",
  "to",
  "was",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "why",
  "và",
  "là",
  "của",
  "có",
  "cho",
  "các",
  "những",
  "một",
]);

function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .normalize("NFC")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((token) => token.length > 1 && !STOPWORDS.has(token)),
  );
}

export function suggestedQuestions(lang: Lang, limit = 4): string[] {
  return QA.slice(0, limit).map((qa) => qa.question[lang]);
}

export function fallbackAnswer(
  question: string,
  lang: Lang,
): { text: string; factIds: string[] } {
  const asked = tokens(question);
  let best: FallbackQA | undefined;
  let bestScore = 0;

  for (const qa of QA) {
    const target = tokens(qa.question[lang]);
    let score = 0;
    for (const token of asked) {
      if (target.has(token)) score += 1;
    }
    if (score > bestScore) {
      best = qa;
      bestScore = score;
    }
  }

  if (best === undefined || bestScore === 0) {
    const suggestions = suggestedQuestions(lang)
      .map((suggestion) => `• ${suggestion}`)
      .join("\n");
    return {
      text: `${STRINGS["guide.offline"][lang]}\n\n${suggestions}`,
      factIds: [],
    };
  }

  const citations = best.factIds.map((id) => `[${id}]`).join("");
  return {
    text: `${best.answer[lang]} ${citations}`,
    factIds: best.factIds,
  };
}
