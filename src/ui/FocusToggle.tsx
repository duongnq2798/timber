"use client";

import type { JSX } from "react";
import { t } from "@/lib/i18n/strings";
import { useView } from "@/lib/store";
import { EyeIcon, EyeOffIcon } from "./icons";
import { toggleInterfaceHidden, useInterfaceHidden } from "./interfaceState";

/**
 * "Thu gọn giao diện" / "Hide interface": hides every dock panel so the scene
 * takes the screen. It sits in the top bar next to the language switch, and the
 * H key does the same (listened for by the Dock).
 */
export function FocusToggle(): JSX.Element {
  const lang = useView((state) => state.lang);
  const hidden = useInterfaceHidden();
  const label = t(hidden ? "interface.show" : "interface.hide", lang);

  return (
    <button
      type="button"
      onClick={toggleInterfaceHidden}
      aria-pressed={hidden}
      aria-label={label}
      title={label}
      className="panel-surface inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-[13px] font-medium text-ui-text transition-colors hover:border-ui-gold/60 hover:text-ui-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ui-gold"
    >
      {hidden ? (
        <EyeOffIcon className="text-ui-gold" />
      ) : (
        <EyeIcon className="text-ui-gold" />
      )}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
