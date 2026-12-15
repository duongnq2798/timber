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
import {
  formatGuideOffline,
  formatGuideTimings,
  GUIDE_META_NONCE_HEADER,
  parseGuideModel,
  parseGuideStream,
  MAX_QUESTION_LENGTH,
  type GuideTimings,
} from "@/lib/guide";
import { t } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { getFacts } from "@/server/guide/facts";
import { suggestedQuestions } from "@/server/guide/fallback";
import { ChevronIcon, GuideIcon } from "./icons";
import { usePanelCollapsed } from "./panelState";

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

/**
 * Collapsible guide panel: a question box, suggested questions, a streamed
 * answer and `[Fxx]` chips that reveal the sources behind a fact. It collapses
 * to a single pill so the scene can take the screen.
 */
export function GuidePanel(): JSX.Element {
  const lang = useView((state) => state.lang);
  const { collapsed: panelCollapsed, toggle: togglePanel } =
    usePanelCollapsed("guide");
  const open = !panelCollapsed;
  const setOpen = (updater: (value: boolean) => boolean): void => {
    if (updater(open) !== open) {
      togglePanel();
    }
  };
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [source, setSource] = useState<string | null>(null);
  const [timings, setTimings] = useState<GuideTimings>({
    firstTokenMs: null,
    totalMs: null,
  });
  const [model, setModel] = useState<string | null>(null);
  const rawAnswer = useRef("");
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
    setTimings({ firstTokenMs: null, totalMs: null });
    setModel(null);
    rawAnswer.current = "";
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
      setModel(parseGuideModel(response.headers));
      // Only a trailer framed with this per-request nonce is trusted.
      const metaNonce = response.headers.get(GUIDE_META_NONCE_HEADER);

      // Accumulate the raw stream, then show everything before the accepted
      // trailer. While tokens are still arriving there is none, so the visible
      // answer grows token by token.
      const applyRaw = (): void => {
        const parsed = parseGuideStream(rawAnswer.current, metaNonce);
        setAnswer(parsed.text);
        if (parsed.timings.totalMs !== null) {
          setTimings(parsed.timings);
        }
      };

      // A 200 with no content is still a failure the user must see, never
      // silence.
      const failIfEmpty = (): void => {
        if (
          parseGuideStream(rawAnswer.current, metaNonce).text.trim().length === 0
        ) {
          setError(t("guide.offline", lang));
        }
      };

      if (response.body === null) {
        rawAnswer.current = await response.text();
        applyRaw();
        failIfEmpty();
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        rawAnswer.current += decoder.decode(value, { stream: true });
        applyRaw();
      }
      rawAnswer.current += decoder.decode();
      applyRaw();
      failIfEmpty();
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
            className="mx-0.5 rounded-full border border-ui-gold/50 bg-ui-gold/10 px-1.5 py-0.5 align-baseline font-mono text-[0.7rem] font-medium text-ui-gold hover:bg-ui-gold/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold"
          >
            [{factId}]
          </button>
          {expanded ? (
            <span className="mt-1 block rounded-md border border-ui-border bg-black/20 px-2 py-1.5 text-[13px] leading-relaxed text-ui-text/80">
              <span className="block font-medium text-ui-gold">
                {t("info.sources", lang)}
              </span>
              {sourceIds.length === 0 ? (
                <span className="block text-ui-muted">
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
                      className="block underline decoration-ui-gold/40 underline-offset-2 hover:text-ui-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold"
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
          // The accessible name must contain the visible pill text.
          aria-label={t("guide.pill", lang)}
          className="panel-surface inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-ui-gold transition-colors hover:border-ui-gold/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold"
        >
          <GuideIcon />
          <span>{t("guide.pill", lang)}</span>
          <ChevronIcon className="text-ui-muted" />
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label={t("guide.title", lang)}
      className="pointer-events-auto flex h-full w-full flex-col"
    >
      <div className="panel-surface flex min-h-0 flex-1 flex-col overflow-hidden rounded-md text-ui-text">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          // Keep the visible "Hướng dẫn viên" in the accessible name.
          aria-label={`${t("guide.title", lang)} – ${t("panel.collapse", lang)}`}
          className="flex w-full items-center justify-between gap-2 border-b border-ui-border px-4 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ui-gold"
        >
          <span className="font-serif text-sm font-medium tracking-[0.04em] text-ui-text">
            {t("guide.title", lang)}
          </span>
          <span aria-hidden className="text-ui-gold">
            {open ? "–" : "+"}
          </span>
        </button>

        {open ? (
          <div className="no-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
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
                className="min-w-0 flex-1 rounded-md border border-ui-border bg-white/5 px-3 py-1.5 text-sm text-ui-text placeholder:text-ui-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ui-gold disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={streaming}
                className="rounded-md border border-ui-gold px-3 py-1.5 text-sm font-medium text-ui-gold hover:bg-ui-gold/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold disabled:opacity-60"
              >
                {t("guide.ask", lang)}
              </button>
            </form>

            <div>
              <p className="mb-1.5 text-[12px] font-medium uppercase tracking-[0.04em] text-ui-muted">
                {t("guide.suggested", lang)}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {suggestedQuestions(lang, 4).map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => askSuggestion(suggestion)}
                    disabled={streaming}
                    className="rounded-full border border-ui-border px-2.5 py-1 text-left text-[13px] leading-snug text-ui-text hover:border-ui-gold hover:text-ui-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold disabled:opacity-60"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>

            <div
              ref={answerRef}
              tabIndex={-1}
              className="min-h-[3.5rem] rounded-md border border-ui-border bg-black/20 px-3 py-2 text-sm leading-relaxed text-ui-text/90 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ui-gold"
            >
              {source === "fallback" ? (
                <p className="mb-1 text-[12px] italic text-ui-muted">
                  {t("guide.offline", lang)}
                </p>
              ) : null}
              {error !== null ? (
                <p className="text-ui-gold">
                  {error}
                  {retryAfterSec !== null ? ` (${retryAfterSec}s)` : ""}
                </p>
              ) : null}
              {renderAnswer()}
              {(() => {
                if (streaming || error !== null || answer.length === 0) {
                  return null;
                }
                const meta =
                  source === "fallback"
                    ? formatGuideOffline(lang)
                    : formatGuideTimings(timings, lang, model);
                return meta === null ? null : (
                  <p className="mt-1.5 text-[12px] text-ui-muted">{meta}</p>
                );
              })()}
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
