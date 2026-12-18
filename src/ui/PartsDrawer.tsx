"use client";

import { useEffect, useRef, type JSX } from "react";
import { getPartOrderForMonument, getPartsForMonument } from "@/geometry/parts";
import { nfc, t } from "@/lib/i18n/strings";
import { useTimber } from "@/lib/store";

/** Top-left `Bộ phận` link that opens the parts drawer. */
export function PartsDrawer(): JSX.Element {
  const lang = useTimber((state) => state.lang);
  const open = useTimber((state) => state.partsDrawerOpen);
  const selected = useTimber((state) => state.selectedPartId);
  const selectPart = useTimber((state) => state.selectPart);
  const setOpen = useTimber((state) => state.setPartsDrawerOpen);
  const toggle = useTimber((state) => state.togglePartsDrawer);
  const monumentId = useTimber((state) => state.monumentId);
  const parts = getPartsForMonument(monumentId);
  const order = getPartOrderForMonument(monumentId);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstItemRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const trigger = triggerRef.current;
    firstItemRef.current?.focus();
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
        className="ui-transition rounded-[2px] font-text text-[15px] text-muc underline decoration-[1px] underline-offset-4 hover:text-sen"
      >
        {t("parts.label", lang)}
      </button>

      {open ? (
        <section
          aria-label={t("parts.label", lang)}
          className="paper-grain no-scrollbar fixed left-3 top-[124px] z-30 max-h-[calc(100dvh-13.5rem)] w-[min(18rem,calc(100vw-1.5rem))] overflow-y-auto whitespace-normal break-words rounded-[2px] border border-ke bg-giay p-3 sm:left-4 sm:top-[128px] lg:top-16 lg:max-h-[70dvh]"
        >
          <div className="flex items-center justify-between gap-2 border-b border-ke pb-2">
            <h2 className="font-ui text-[12px] font-medium uppercase tracking-[0.06em] text-muc-nhat">
              {t("parts.label", lang)}
            </h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t("parts.closeLabel", lang)}
              className="ui-transition rounded-[2px] border border-ke px-2 py-0.5 font-ui text-[12px] text-muc hover:border-sen hover:text-sen"
            >
              {t("parts.close", lang)}
            </button>
          </div>
          <ul className="mt-2 grid grid-cols-1 gap-1">
            {order.map((id, index) => {
              const active = selected === id;
              return (
                <li key={id}>
                  <button
                    ref={index === 0 ? firstItemRef : undefined}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      selectPart(id);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className={`ui-transition w-full rounded-[2px] border px-2 py-1 text-left font-ui text-[13px] ${
                      active
                        ? "border-sen text-sen"
                        : "border-transparent text-muc hover:border-ke hover:bg-giay-sau"
                    }`}
                  >
                    {nfc(parts[id].label[lang])}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </>
  );
}
