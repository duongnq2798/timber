"use client";

import { useEffect, useId, useRef, type JSX } from "react";
import { PARTS, type PartId } from "@/geometry/parts";
import { getBuilding, getSource } from "@/lib/data/load";
import type { Bilingual, ParamKey } from "@/lib/data/schema";
import { t } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";

/** Human labels for each cited parameter, in both languages. */
const PARAM_LABELS: Record<ParamKey, Bilingual> = {
  "pillar.diameter": { vi: "Đường kính cột", en: "Pillar diameter" },
  "pillar.height": { vi: "Chiều cao cột", en: "Pillar height" },
  "pillar.blocks": { vi: "Số khối đá", en: "Stone blocks" },
  "pavilion.side": { vi: "Cạnh gian thờ", en: "Pavilion side" },
  "pavilion.floorToEave": {
    vi: "Cao sàn tới diềm mái",
    en: "Floor to eave",
  },
  "pavilion.columns": { vi: "Số cột", en: "Columns" },
  "struts.count": { vi: "Số cánh gỗ", en: "Struts" },
  "struts.rootDrop": { vi: "Độ hạ chân cánh gỗ", en: "Strut root drop" },
  "floor.zoneHeight": { vi: "Cao khung sàn", en: "Floor frame height" },
  "floor.side": { vi: "Cạnh khung sàn", en: "Floor frame side" },
  "roof.slopes": { vi: "Số mái", en: "Roof slopes" },
  "roof.cornerCount": { vi: "Số góc mái", en: "Roof corners" },
  "roof.eaveSide": { vi: "Rộng mái hiên", en: "Eave width" },
  "roof.height": { vi: "Chiều cao mái", en: "Roof height" },
  "roof.cornerLift": { vi: "Độ vút góc mái", en: "Corner lift" },
  "roof.ridgeLength": { vi: "Dài nóc mái", en: "Ridge length" },
  "ridge.ornamentHeight": { vi: "Cao trang trí nóc", en: "Ridge ornament height" },
  "steps.count": { vi: "Số bậc", en: "Steps" },
  "steps.width": { vi: "Rộng bậc", en: "Step width" },
  "pond.side": { vi: "Cạnh hồ", en: "Pond side" },
  "pond.bankHeight": { vi: "Cao bờ hồ", en: "Pond bank height" },
};

/** "4 m", "1.2 m"; counts are shown bare because "count" is not a unit. */
function formatValue(value: number, unit: "m" | "count"): string {
  return unit === "m" ? `${value} m` : `${value}`;
}

/**
 * Side sheet (bottom sheet below 768 px) for the selected part: its label,
 * description, every cited parameter with value, unit, estimate badge, note
 * and source links. Shown only while a part is selected.
 */
type InfoPanelProps = {
  /**
   * When true the sheet fills its positioned parent (the desktop dock's right
   * card) instead of pinning itself to the viewport edge.
   */
  inline?: boolean;
};

export function InfoPanel({ inline = false }: InfoPanelProps = {}): JSX.Element | null {
  const selectedPart = useView((state) => state.selectedPart);

  if (selectedPart === null) {
    return null;
  }

  return <InfoPanelSheet partId={selectedPart} inline={inline} />;
}

type InfoPanelSheetProps = { partId: PartId; inline: boolean };

const SHEET_CLASS =
  "absolute inset-x-0 bottom-0 z-20 max-h-[62dvh] overflow-y-auto rounded-t-xl border-t border-bank/30 bg-straw/95 p-5 shadow-[0_-8px_30px_rgba(38,40,28,0.12)] backdrop-blur-sm md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[24rem] md:rounded-none md:border-l md:border-t-0 md:shadow-[-8px_0_30px_rgba(38,40,28,0.12)]";

const INLINE_CLASS =
  "h-full w-full overflow-y-auto border-l border-bank/30 bg-straw/95 p-5 backdrop-blur-sm";

/**
 * The sheet itself. Mounted only while a part is selected, so its effect can
 * own focus for exactly that lifetime: move focus into the dialog on open,
 * close on Escape, and hand focus back to whatever opened it.
 */
function InfoPanelSheet({ partId, inline }: InfoPanelSheetProps): JSX.Element {
  const lang = useView((state) => state.lang);
  const selectPart = useView((state) => state.selectPart);

  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    headingRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        selectPart(null);
      }
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (trigger !== null && trigger.isConnected) {
        trigger.focus();
      }
    };
  }, [selectPart]);

  const part = PARTS[partId];
  const building = getBuilding();

  return (
    <aside
      role="dialog"
      aria-modal={false}
      aria-labelledby={headingId}
      className={inline ? INLINE_CLASS : SHEET_CLASS}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className="font-serif text-xl leading-snug text-ink focus:outline-none"
          >
            {part.label[lang]}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ink/75">
            {part.description[lang]}
          </p>
        </div>
        <button
          type="button"
          onClick={() => selectPart(null)}
          aria-label={t("info.close", lang)}
          className="shrink-0 rounded-[10px] border border-bank/40 px-3 py-1 text-xs font-medium text-bank transition-colors hover:bg-haze focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum"
        >
          {t("info.close", lang)}
        </button>
      </div>

      <dl className="mt-4 space-y-3">
        {part.paramKeys.map((key) => {
          const param = building.params[key];
          const estimated = param.status === "estimated";

          return (
            <div
              key={key}
              className="border-t border-bank/15 pt-3 first:border-t-0 first:pt-0"
            >
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-sm text-ink/80">{PARAM_LABELS[key][lang]}</dt>
                <dd className="text-sm font-medium tabular-nums text-ink">
                  {formatValue(param.value, param.unit)}
                </dd>
              </div>

              {estimated ? (
                <>
                  <p className="mt-1 inline-block rounded-full bg-earth/20 px-2 py-0.5 text-xs font-medium text-earthDeep">
                    {t("info.estimated", lang)}
                  </p>
                  {param.note ? (
                    <p className="mt-1 text-xs leading-relaxed text-ink/60">
                      {param.note[lang]}
                    </p>
                  ) : null}
                </>
              ) : null}

              <p className="mt-1 text-xs leading-relaxed text-ink/60">
                <span className="font-medium">{t("info.sources", lang)}: </span>
                {param.sourceIds.map((id, index) => {
                  const source = getSource(id);
                  return (
                    <span key={id}>
                      {index > 0 ? " · " : null}
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noreferrer"
                        className="underline decoration-bank/40 underline-offset-2 hover:text-bank focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-plum"
                      >
                        {source.title}
                      </a>
                    </span>
                  );
                })}
              </p>
            </div>
          );
        })}
      </dl>
    </aside>
  );
}
