"use client";

import { useRef, type JSX, type KeyboardEvent, type PointerEvent } from "react";
import { getSource } from "@/lib/data/load";
import { t } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { getEras } from "@/lib/timeline";
import { ChevronIcon, MinusIcon, TimelineIcon } from "./icons";
import { usePanelCollapsed } from "./panelState";

/**
 * Horizontal slider over the building's eras. The caption card above the
 * track shows the selected era's year, label, caption, the undocumented-form
 * note when the era lacks one, and links to its sources. Arrow keys move one
 * era; Home and End jump to the ends.
 */
export function Timeline(): JSX.Element {
  const lang = useView((state) => state.lang);
  const eraId = useView((state) => state.eraId);
  const setEra = useView((state) => state.setEra);

  const eras = getEras();
  const index = Math.max(
    0,
    eras.findIndex((candidate) => candidate.id === eraId),
  );
  const era = eras[index];

  const { collapsed: panelCollapsed, toggle: togglePanel } =
    usePanelCollapsed("timeline");

  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  /** The era stop nearest to a pointer position, clamped to the track. */
  const eraIndexAt = (clientX: number): number => {
    const track = trackRef.current;
    if (track === null) {
      return index;
    }
    const rect = track.getBoundingClientRect();
    if (rect.width === 0) {
      return index;
    }
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.round(ratio * (eras.length - 1));
  };

  const moveTo = (clientX: number): void => {
    const next = eraIndexAt(clientX);
    if (eras[next].id !== eraId) {
      setEra(eras[next].id);
    }
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    moveTo(event.clientX);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (dragging.current) {
      moveTo(event.clientX);
    }
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>): void => {
    if (!dragging.current) {
      return;
    }
    dragging.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    moveTo(event.clientX);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowDown":
        event.preventDefault();
        if (index > 0) {
          setEra(eras[index - 1].id);
        }
        break;
      case "ArrowRight":
      case "ArrowUp":
        event.preventDefault();
        if (index < eras.length - 1) {
          setEra(eras[index + 1].id);
        }
        break;
      case "Home":
        event.preventDefault();
        setEra(eras[0].id);
        break;
      case "End":
        event.preventDefault();
        setEra(eras[eras.length - 1].id);
        break;
      default:
        break;
    }
  };

  if (panelCollapsed) {
    return (
      <button
        type="button"
        onClick={togglePanel}
        aria-expanded={false}
        className="panel-surface inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-[13px] font-medium text-ui-text transition-colors hover:border-ui-gold/60 hover:text-ui-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold"
      >
        <TimelineIcon className="text-ui-gold" />
        <span>{t("timeline.label", lang)}</span>
        <ChevronIcon className="text-ui-muted" />
      </button>
    );
  }

  return (
    <section
      onKeyDown={handleKeyDown}
      className="panel-surface rounded-md px-3 py-2 text-ui-text"
    >
      {/* A slim single row: year, era, a one-line caption and a disclosure for
          the full caption and sources. The stops sit on a thin track below. */}
      <div className="flex items-start gap-2">
        <details className="group min-w-0 flex-1">
        <summary className="flex cursor-pointer list-none items-baseline gap-2.5 [&::-webkit-details-marker]:hidden">
          <span className="shrink-0 font-serif text-[18px] leading-none text-ui-gold">
            {era.year}
          </span>
          <span className="shrink-0 text-[13px] font-medium text-ui-muted">
            {era.label[lang]}
          </span>
          <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[13px] leading-[18px] text-ui-text/85 group-open:overflow-visible group-open:whitespace-normal">
            {era.caption[lang]}
          </span>
          <span
            aria-hidden
            className="shrink-0 text-[13px] leading-none text-ui-muted transition-transform group-open:rotate-180"
          >
            ▾
          </span>
        </summary>

        <div className="mt-1.5 space-y-1">
          {!era.formDocumented && (
            <p className="text-[13px] leading-relaxed text-ui-muted">
              {t("timeline.formUndocumented", lang)}
            </p>
          )}

          <ul
            aria-label={t("info.sources", lang)}
            className="flex flex-wrap gap-x-4 gap-y-0.5 text-[13px]"
          >
            {era.sourceIds.map((id) => {
              const source = getSource(id);
              return (
                <li key={id}>
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-ui-gold underline decoration-ui-gold/40 underline-offset-2 hover:text-ui-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold"
                  >
                    {source.title}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
        </details>
        <button
          type="button"
          onClick={togglePanel}
          aria-expanded={true}
          aria-label={t("panel.collapse", lang)}
          className="shrink-0 rounded p-1 text-ui-muted transition-colors hover:text-ui-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold"
        >
          <MinusIcon />
        </button>
      </div>

      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="relative mt-2 flex h-5 touch-none select-none items-center"
      >
        <div
          role="slider"
          tabIndex={0}
          aria-label={t("timeline.label", lang)}
          aria-valuemin={0}
          aria-valuemax={eras.length - 1}
          aria-valuenow={index}
          aria-valuetext={`${era.year} — ${era.label[lang]}`}
          className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-ui-border focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ui-gold"
        />
        <div
          aria-hidden="true"
          className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-ui-gold"
          style={{
            width: `${(index / Math.max(1, eras.length - 1)) * 100}%`,
          }}
        />
        <div className="relative flex w-full items-center justify-between">
          {eras.map((candidate, stopIndex) => {
            const selected = stopIndex === index;
            return (
              <button
                key={candidate.id}
                type="button"
                tabIndex={-1}
                onClick={() => setEra(candidate.id)}
                aria-pressed={selected}
                aria-label={`${candidate.year} — ${candidate.label[lang]}`}
                title={`${candidate.year} — ${candidate.label[lang]}`}
                className={`h-3 w-3 rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold ${
                  selected
                    ? "scale-125 border-ui-gold bg-ui-gold"
                    : "border-ui-muted/60 bg-ui-muted/40 hover:bg-ui-muted"
                }`}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}
