"use client";

import { useRef, type JSX, type KeyboardEvent, type PointerEvent } from "react";
import { getSource } from "@/lib/data/load";
import { t } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { getEras } from "@/lib/timeline";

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

  return (
    <section
      onKeyDown={handleKeyDown}
      className="h-full overflow-y-auto rounded-2xl border border-bank/30 bg-straw/95 p-3 text-ink shadow-lg backdrop-blur-sm sm:p-4"
    >
      <div className="flex items-baseline gap-3">
        <span className="font-serif text-2xl leading-none text-plum">
          {era.year}
        </span>
        <h2 className="text-sm font-medium text-bank">{era.label[lang]}</h2>
      </div>

      <p className="mt-2 text-sm leading-relaxed text-ink/90">
        {era.caption[lang]}
      </p>

      {!era.formDocumented && (
        <p className="mt-2 text-xs leading-relaxed text-earth-deep">
          {t("timeline.formUndocumented", lang)}
        </p>
      )}

      <ul
        aria-label={t("info.sources", lang)}
        className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs"
      >
        {era.sourceIds.map((id) => {
          const source = getSource(id);
          return (
            <li key={id}>
              <a
                href={source.url}
                target="_blank"
                rel="noreferrer"
                className="text-bank underline decoration-bank/40 underline-offset-2 hover:text-plum focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum"
              >
                {source.title}
              </a>
            </li>
          );
        })}
      </ul>

      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="relative mt-4 flex h-6 touch-none select-none items-center"
      >
        <div
          role="slider"
          tabIndex={0}
          aria-label={t("timeline.label", lang)}
          aria-valuemin={0}
          aria-valuemax={eras.length - 1}
          aria-valuenow={index}
          aria-valuetext={`${era.year} — ${era.label[lang]}`}
          className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-earth/50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-plum"
        />
        <div
          aria-hidden="true"
          className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-rice-ripe"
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
                className={`h-3 w-3 rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum ${
                  selected
                    ? "scale-125 border-plum bg-plum"
                    : "border-earth-deep/60 bg-earth hover:bg-earth-deep"
                }`}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}
