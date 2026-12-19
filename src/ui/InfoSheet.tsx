"use client";

import { useEffect, useMemo, useRef, type JSX } from "react";
import { getTimelineEvents } from "@/lib/data/timeline";
import { nfc, t } from "@/lib/i18n/strings";
import { getPhotoProofsForMonument } from "@/lib/photoProofs";
import { getMonumentInfo } from "@/lib/monumentCopy";
import { useTimber } from "@/lib/store";
import { ACTIVE_MONUMENT, getMonument } from "@/lib/monument";

/**
 * `Thông tin`: a small link, closed by default, opening a short text sheet
 * with an intro and the 1049 -> today event list as plain text.
 */
/** Public path of the synced Sculta CAD blueprint. */
export const BLUEPRINT_SVG_PATH = ACTIVE_MONUMENT.assets.blueprintSvg;

export function InfoSheet(): JSX.Element {
  const lang = useTimber((state) => state.lang);
  const open = useTimber((state) => state.infoOpen);
  const setOpen = useTimber((state) => state.setInfoOpen);
  const toggle = useTimber((state) => state.toggleInfo);
  const monumentId = useTimber((state) => state.monumentId);
  const monument = getMonument(monumentId);
  const copy = getMonumentInfo(monumentId, lang);
  const photo = getPhotoProofsForMonument(monumentId).find((proof) => proof.isIntroPhoto);
  const events = useMemo(() => getTimelineEvents(monumentId), [monumentId]);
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
          className="paper-grain no-scrollbar fixed left-3 top-[124px] z-30 max-h-[calc(100dvh-13.5rem)] w-[min(26rem,calc(100vw-1.5rem))] overflow-y-auto whitespace-normal break-words rounded-[2px] border border-ke bg-giay p-4 sm:left-4 sm:top-[128px] lg:top-16 lg:max-h-[70dvh]"
        >
          <div className="flex items-start justify-between gap-3 border-b border-ke pb-2">
            <h2
              id="info-sheet-title"
              className="font-display text-[22px] font-medium tracking-[0.04em] text-muc"
            >
              {copy.title}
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
            {copy.intro}
          </p>

          {photo && (
            <figure className="mt-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.imageUrl}
                width={480}
                height={320}
                alt={photo.title[lang]}
                className="block h-auto w-full rounded-[2px]"
              />
              <figcaption className="mt-1.5 font-ui text-[11px] leading-normal text-muc-nhat">
                <a
                  href={photo.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2 hover:text-sen"
                >
                  {photo.credit}
                </a>
                {" · "}
                <a
                  href={photo.licenseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-2 hover:text-sen"
                >
                  {photo.license}
                </a>
                {photo.cropped && (lang === "vi" ? " · Ảnh đã cắt" : " · Cropped")}
              </figcaption>
            </figure>
          )}

          <section className="mt-4 border-t border-ke pt-3">
            <h3 className="font-ui text-[12px] font-medium text-sen">
              {t("info.blueprint", lang)}
            </h3>
            <a
              href={monument.assets.blueprintSvg}
              target="_blank"
              rel="noreferrer"
              className="mt-2 block overflow-hidden rounded-[2px] border border-ke bg-giay"
              aria-label={t("info.blueprint.open", lang)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={monument.assets.blueprintSvg}
                alt={t("info.blueprint", lang)}
                width={320}
                height={226}
                className="block h-auto w-full"
              />
            </a>
            <div className="mt-2 flex items-center gap-3 font-ui text-[12px]">
              <a
                href={monument.assets.blueprintSvg}
                target="_blank"
                rel="noreferrer"
                className="text-muc-nhat underline decoration-[1px] underline-offset-4 hover:text-sen"
              >
                {t("info.blueprint.open", lang)}
              </a>
              <a
                href={monument.assets.blueprintSvg}
                download={monument.assets.blueprintDownloadName}
                className="text-muc-nhat underline decoration-[1px] underline-offset-4 hover:text-sen"
              >
                {t("info.blueprint.download", lang)}
              </a>
            </div>
          </section>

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
