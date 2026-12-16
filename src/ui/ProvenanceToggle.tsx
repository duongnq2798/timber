"use client";

import type { JSX } from "react";
import { provenanceCounts, PROVENANCE_ORDER } from "@/lib/provenance";
import { t, type StringKey } from "@/lib/i18n/strings";
import { useTimber, type PartProvenance } from "@/lib/store";

const TIER_KEY: Record<PartProvenance, StringKey> = {
  sourced: "provenance.sourced",
  partial: "provenance.partial",
  estimated: "provenance.estimated",
};

const TIER_DOT: Record<PartProvenance, string> = {
  sourced: "bg-sen",
  partial: "bg-vang",
  estimated: "bg-da",
};

/**
 * Segmented control `Chất liệu | Nguồn dữ liệu` bound to `shading`. When
 * provenance is on it shows the compact legend with tier counts. The 3D
 * recolouring is applied imperatively in ChuaMotCot via partMaterials.
 */
export function ProvenanceToggle(): JSX.Element {
  const lang = useTimber((state) => state.lang);
  const shading = useTimber((state) => state.shading);
  const setShading = useTimber((state) => state.setShading);
  const counts = provenanceCounts();

  const option = (active: boolean) =>
    `ui-transition rounded-[2px] px-2.5 py-1 font-ui text-[12px] font-medium ${
      active ? "bg-then text-giay" : "text-muc hover:text-sen"
    }`;

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div
        role="group"
        aria-label={t("shading.label", lang)}
        className="paper-grain inline-flex rounded-[2px] border border-ke bg-giay p-0.5"
      >
        <button
          type="button"
          aria-pressed={shading === "material"}
          onClick={() => setShading("material")}
          className={option(shading === "material")}
        >
          {t("shading.material", lang)}
        </button>
        <button
          type="button"
          aria-pressed={shading === "provenance"}
          onClick={() => setShading("provenance")}
          className={option(shading === "provenance")}
        >
          {t("shading.provenance", lang)}
        </button>
      </div>

      {shading === "provenance" ? (
        <ul
          aria-label={t("provenance.legend", lang)}
          className="paper-grain flex flex-wrap items-center justify-end gap-x-3 gap-y-1 rounded-[2px] border border-ke bg-giay px-2 py-1 font-ui text-[11px] text-muc"
        >
          {PROVENANCE_ORDER.map((tier) => (
            <li key={tier} className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                aria-hidden="true"
                className={`inline-block h-2 w-2 rounded-[2px] ${TIER_DOT[tier]}`}
              />
              <span>
                {t(TIER_KEY[tier], lang)} · {counts[tier]}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
