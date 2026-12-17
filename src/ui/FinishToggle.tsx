"use client";

import type { JSX } from "react";
import { t, type StringKey } from "@/lib/i18n/strings";
import { useTimber, type FinishMode } from "@/lib/store";

const FINISH_MODES: readonly { id: FinishMode; key: StringKey }[] = [
  { id: "wooden", key: "finish.wooden" },
  { id: "heritage", key: "finish.heritage" },
];

/**
 * Segmented control `Mộc bản | Hoàn thiện` bound to `finish`. Switching it
 * swaps the pagoda's materials between the wooden v1.1 set and the heritage
 * PBR set; the scene applies the swap imperatively from the store.
 */
export function FinishToggle(): JSX.Element {
  const lang = useTimber((state) => state.lang);
  const finish = useTimber((state) => state.finish);
  const setFinish = useTimber((state) => state.setFinish);

  const option = (active: boolean) =>
    `ui-transition rounded-[2px] px-2.5 py-1 font-ui text-[12px] font-medium ${
      active ? "bg-muc text-giay" : "text-muc-nhat hover:text-muc"
    }`;

  return (
    <div
      role="radiogroup"
      aria-label={t("finish.label", lang)}
      className="paper-grain inline-flex rounded-[2px] border border-muc/20 bg-giay p-0.5"
    >
      {FINISH_MODES.map((item) => {
        const active = finish === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setFinish(item.id)}
            className={option(active)}
          >
            {t(item.key, lang)}
          </button>
        );
      })}
    </div>
  );
}
