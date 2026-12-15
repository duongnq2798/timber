"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type JSX,
  type ReactNode,
} from "react";
import type { Bilingual, Lang } from "@/lib/data/schema";
import { getSources } from "@/lib/data/load";
import { MAX_QUESTION_LENGTH } from "@/lib/guide";
import { t } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { getFacts } from "@/server/guide/facts";
import { suggestedQuestions } from "@/server/guide/fallback";

// Facts and their sources are public (the key is not), so the citation map
// can be built from the parsed fact file at build time and shipped to the
// client.
const FACT_SOURCES = new Map(getFacts().map((fact) => [fact.id, fact.sourceIds]));
const SOURCES = new Map(getSources().map((source) => [source.id, source]));

type Segment =
  | { kind: "text"; value: string }
  | { kind: "citation"; factId: string };

const CITATION = /\[(F\d+)\]/gu;

/** Split an answer into plain text and `[Fxx]` citation tokens. */
function segmentAnswer(text: string): Segment[] {
  const segments: Segment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(CITATION)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      segments.push({ kind: "text", value: text.slice(cursor, start) });
    }
    segments.push({ kind: "citation", factId: match[1] });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) {
    segments.push({ kind: "text", value: text.slice(cursor) });
  }
  return segments;
}

function errorMessage(error: Bilingual | string | undefined, lang: Lang): string {
  if (error === undefined) return t("guide.badInput", lang);
  return typeof error === "string" ? error : error[lang];
}

type GuidePanelProps = {
  /** Uncontrolled initial state. Defaults to open for standalone use. */
  defaultOpen?: boolean;
  /** Controlled open state. Omit to let the panel manage itself. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/**
 * Collapsible guide panel: a question box, suggested questions, a streamed
 * answer and `[Fxx]` chips that reveal the sources behind a fact.
 */
export function GuidePanel({
  defaultOpen = true,
  open: controlledOpen,
  onOpenChange,
}: GuidePanelProps = {}): JSX.Element {
  const lang = useView((state) => state.lang);

  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = (updater: (value: boolean) => boolean): void => {
    const next = updater(open);
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [source, setSource] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryAfterSec, setRetryAfterSec] = useState<number | null>(null);
  const [openCitation, setOpenCitation] = useState<string | null>(null);
  const inFlight = useRef(false);
  const answerRef = useRef<HTMLDivElement>(null);

  // Move focus to the answer region once a run settles, so keyboard and screen
  // reader users land on the result instead of losing focus to the body.
  useEffect(() => {
    if (!streaming && (answer.length > 0 || error !== null)) {
      answerRef.current?.focus();
    }
  }, [streaming, answer, error]);

  async function ask(raw: string): Promise<void> {
    const trimmed = raw.trim();
    if (trimmed.length === 0 || inFlight.current) return;

    inFlight.current = true;
    setStreaming(true);
    setAnswer("");
    setError(null);
    setRetryAfterSec(null);
    setSource(null);
    setOpenCitation(null);

    try {
      const response = await fetch("/api/guide", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: trimmed, lang }),
      });

      if (!response.ok) {
        let payload: {
          error?: Bilingual | string;
          retryAfterSec?: number;
        } = {};
        let parsedJson = false;
        try {
          payload = (await response.json()) as typeof payload;
          parsedJson = true;
        } catch {
          // Non-JSON error body: treated as an offline/service failure below.
        }

        if (response.status >= 500 || !parsedJson) {
          setError(t("guide.offline", lang));
        } else {
          setError(errorMessage(payload.error, lang));
        }
        setRetryAfterSec(
          typeof payload.retryAfterSec === "number" ? payload.retryAfterSec : null,
        );
        return;
      }

      setSource(response.headers.get("x-guide-source"));

      if (response.body === null) {
        setAnswer(await response.text());
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        setAnswer((previous) => previous + decoder.decode(value, { stream: true }));
      }
      const tail = decoder.decode();
      if (tail.length > 0) {
        setAnswer((previous) => previous + tail);
      }
    } catch {
      setError(t("guide.offline", lang));
    } finally {
      inFlight.current = false;
      setStreaming(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void ask(question);
  }

  function askSuggestion(suggestion: string): void {
    setQuestion(suggestion);
    void ask(suggestion);
  }

  function renderAnswer(): ReactNode {
    if (answer.length === 0) return null;
    return segmentAnswer(answer).map((segment, index) => {
      if (segment.kind === "text") {
        return <span key={`text-${index}`}>{segment.value}</span>;
      }
      const factId = segment.factId;
      const expanded = openCitation === factId;
      const sourceIds = FACT_SOURCES.get(factId) ?? [];
      return (
        <span key={`cite-${index}`} className="inline-block">
          <button
            type="button"
            onClick={() => setOpenCitation(expanded ? null : factId)}
            aria-expanded={expanded}
            className="mx-0.5 rounded-full border border-plum/50 bg-plum/10 px-1.5 py-0.5 align-baseline font-mono text-[0.7rem] font-medium text-plum hover:bg-plum/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum"
          >
            [{factId}]
          </button>
          {expanded ? (
            <span className="mt-1 block rounded-md border border-bank/30 bg-haze px-2 py-1.5 text-[13px] leading-relaxed text-ink/80">
              <span className="block font-medium text-bank">
                {t("info.sources", lang)}
              </span>
              {sourceIds.length === 0 ? (
                <span className="block text-ink/60">
                  {t("guide.noSource", lang)}
                </span>
              ) : (
                sourceIds.map((id) => {
                  const cited = SOURCES.get(id);
                  return cited === undefined ? (
                    <span key={id} className="block">
                      {id}
                    </span>
                  ) : (
                    <a
                      key={id}
                      href={cited.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block underline decoration-bank/50 underline-offset-2 hover:text-bank focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum"
                    >
                      {cited.title}
                    </a>
                  );
                })
              )}
            </span>
          ) : null}
        </span>
      );
    });
  }

  // Collapsed, the guide is a single pill; the card only appears once opened.
  if (!open) {
    return (
      <section
        aria-label={t("guide.title", lang)}
        className="pointer-events-auto flex h-full w-full items-start justify-end"
      >
        <button
          type="button"
          onClick={() => setOpen(() => true)}
          aria-expanded={false}
          aria-label={t("guide.title", lang)}
          className="panel-surface rounded-full px-4 py-1.5 text-[13px] font-medium text-bank transition-colors hover:border-bank/50 hover:bg-straw focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum"
        >
          {t("guide.pill", lang)}
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label={t("guide.title", lang)}
      className="pointer-events-auto flex h-full w-full flex-col"
    >
      <div className="panel-surface flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl text-ink">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex w-full items-center justify-between gap-2 border-b border-bank/15 bg-straw/50 px-4 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-plum"
        >
          <span className="font-serif text-[13px] font-medium text-ink">
            {t("guide.title", lang)}
          </span>
          <span aria-hidden className="text-bank">
            {open ? "–" : "+"}
          </span>
        </button>

        {open ? (
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
            <form onSubmit={handleSubmit} className="flex gap-2">
              <label htmlFor="guide-question" className="sr-only">
                {t("guide.placeholder", lang)}
              </label>
              <input
                id="guide-question"
                type="text"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder={t("guide.placeholder", lang)}
                maxLength={MAX_QUESTION_LENGTH}
                disabled={streaming}
                className="min-w-0 flex-1 rounded-lg border border-bank/40 bg-white/70 px-3 py-1.5 text-[15px] text-ink placeholder:text-ink/50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-plum disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={streaming}
                className="rounded-lg bg-bank px-3 py-1.5 text-[15px] font-medium text-haze hover:bg-bank/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum disabled:opacity-60"
              >
                {t("guide.ask", lang)}
              </button>
            </form>

            <div>
              <p className="mb-1.5 text-[13px] font-medium uppercase tracking-wide text-bank/80">
                {t("guide.suggested", lang)}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {suggestedQuestions(lang, 4).map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => askSuggestion(suggestion)}
                    disabled={streaming}
                    className="rounded-full border border-bank/40 bg-straw/60 px-2.5 py-1 text-left text-[13px] leading-snug text-ink hover:bg-straw focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum disabled:opacity-60"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>

            <div
              ref={answerRef}
              tabIndex={-1}
              className="min-h-[3.5rem] rounded-lg border border-bank/20 bg-white/50 px-3 py-2 text-[15px] leading-relaxed text-ink/90 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-plum"
            >
              {source === "fallback" ? (
                <p className="mb-1 text-[13px] italic text-bank/80">
                  {t("guide.offline", lang)}
                </p>
              ) : null}
              {error !== null ? (
                <p className="text-plum">
                  {error}
                  {retryAfterSec !== null ? ` (${retryAfterSec}s)` : ""}
                </p>
              ) : null}
              {renderAnswer()}
              {/* Announce only the settled result, never each streamed chunk. */}
              <p aria-live="polite" aria-atomic="true" className="sr-only">
                {streaming ? "" : (error ?? answer)}
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
