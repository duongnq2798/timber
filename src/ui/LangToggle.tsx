"use client";

import type { JSX } from "react";
import { t } from "@/lib/i18n/strings";
import { useTimber } from "@/lib/store";

/** Language switch written in full as `Việt / English`. */
export function LangToggle(): JSX.Element {
  const lang = useTimber((state) => state.lang);
  const setLang = useTimber((state) => state.setLang);

  return (
    <button
      type="button"
      onClick={() => setLang(lang === "vi" ? "en" : "vi")}
      title={t("lang.switch", lang)}
      className="ui-transition rounded-[2px] font-ui text-[12px] font-medium text-muc-nhat hover:text-sen"
    >
      <span
        className={
          lang === "vi"
            ? "text-muc underline decoration-[1px] underline-offset-4"
            : "text-muc-nhat"
        }
      >
        Việt
      </span>
      <span> / </span>
      <span
        className={
          lang === "en"
            ? "text-muc underline decoration-[1px] underline-offset-4"
            : "text-muc-nhat"
        }
      >
        English
      </span>
    </button>
  );
}
