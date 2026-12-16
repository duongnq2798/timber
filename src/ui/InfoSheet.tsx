"use client";

import { useEffect, useMemo, useRef, type JSX } from "react";
import { getTimelineEvents } from "@/lib/data/timeline";
import { nfc, t } from "@/lib/i18n/strings";
import { useTimber } from "@/lib/store";

/**
 * `Thông tin`: a small link, closed by default, opening a short text sheet
 * with an intro and the 1049 -> today event list as plain text.
 */
export function InfoSheet(): JSX.Element {
  const lang = useTimber((state) => state.lang);
  const open = useTimber((state) => state.infoOpen);
  const setOpen = useTimber((state) => state.setInfoOpen);
  const toggle = useTimber((state) => state.toggleInfo);
  const events = useMemo(() => getTimelineEvents(), []);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const trigger = triggerRef.current;
    closeRef.current?.focus();
    return () => {
      trigger?.focus();
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="ui-transition rounded-[2px] font-text text-[15px] text-muc-nhat underline decoration-[1px] underline-offset-4 hover:text-sen"
      >
        {t("info.label", lang)}
      </button>

      {open ? (
        <aside
          role="dialog"
          aria-modal={false}
          aria-labelledby="info-sheet-title"
          className="paper-grain no-scrollbar fixed left-3 top-16 z-30 max-h-[70dvh] w-[min(26rem,calc(100vw-1.5rem))] overflow-y-auto rounded-[2px] border border-ke bg-giay p-4 sm:left-4"
        >
          <div className="flex items-start justify-between gap-3 border-b border-ke pb-2">
            <h2
              id="info-sheet-title"
              className="font-display text-[22px] font-medium tracking-[0.04em] text-muc"
            >
              {t("info.title", lang)}
            </h2>
            <button
              ref={closeRef}
              type="button"
              onClick={() => setOpen(false)}
              className="ui-transition shrink-0 rounded-[2px] border border-ke px-2 py-0.5 font-ui text-[12px] text-muc hover:border-sen hover:text-sen"
            >
              {t("info.close", lang)}
            </button>
          </div>

          <p className="mt-3 font-text text-[15px] leading-relaxed text-muc">
            {t("info.intro", lang)}
          </p>

          <ol className="mt-4 space-y-3">
            {events.map((event) => (
              <li key={event.id} className="border-t border-ke pt-2">
                <p className="font-ui text-[12px] font-medium text-sen">
                  {event.year} · {nfc(event.label[lang])}
                </p>
                <p className="mt-1 font-text text-[14px] leading-relaxed text-muc">
                  {nfc(event.caption[lang])}
                </p>
              </li>
            ))}
          </ol>
        </aside>
      ) : null}
    </>
  );
}
