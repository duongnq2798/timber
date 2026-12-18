"use client";

import type { JSX } from "react";
import { provenanceCounts, PROVENANCE_ORDER } from "@/lib/provenance";
import { epistemicTierCounts, EPISTEMIC_TIER_ORDER } from "@/lib/epistemicProvenance";
import { t, type StringKey } from "@/lib/i18n/strings";
import { EPISTEMIC_COLORS } from "@/scene/partMaterials";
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

const EPISTEMIC_TIER_KEY: Record<(typeof EPISTEMIC_TIER_ORDER)[number], StringKey> = {
  observed_geometry: "epistemic.observed_geometry",
  architectural_inference: "epistemic.architectural_inference",
  ai_detail: "epistemic.ai_detail",
};

const LEGEND_CLASS =
  "paper-grain flex max-w-[calc(100vw-2rem)] flex-wrap items-center justify-center gap-x-3 gap-y-1 " +
  "rounded-[2px] border border-ke bg-giay px-2 py-1 font-ui text-[11px] text-muc " +
  "lg:max-w-[18rem] lg:justify-start";

/**
 * Segmented control `Chất liệu | Nguồn dữ liệu` bound to `shading`. When
 * provenance is on it shows the compact part-tier legend with counts, plus
 * the 3-tier epistemic legend of Stage 6.5 details (observed geometry,
 * architectural inference, AI-synthesized detail). The 3D recolouring is
 * applied imperatively in ChuaMotCot via partMaterials and in KhueVanCacDetails.
 */
export function ProvenanceToggle(): JSX.Element {
  const lang = useTimber((state) => state.lang);
  const shading = useTimber((state) => state.shading);
  const monumentId = useTimber((state) => state.monumentId);
  const setShading = useTimber((state) => state.setShading);
  const counts = provenanceCounts();
  const epistemicCounts = epistemicTierCounts(monumentId);
  const hasEpistemicDetails = EPISTEMIC_TIER_ORDER.some(
    (tier) => epistemicCounts[tier] > 0,
  );

  const option = (active: boolean) =>
    `ui-transition rounded-[2px] px-1 py-1 font-ui text-[11px] font-medium sm:px-2.5 sm:text-[12px] ${
      active ? "bg-then text-giay" : "text-muc hover:text-sen"
    }`;

  return (
    <div className="flex flex-col items-center gap-1.5 lg:items-start">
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
        <>
          <ul aria-label={t("provenance.legend", lang)} className={LEGEND_CLASS}>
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
          {hasEpistemicDetails ? (
            <ul aria-label={t("epistemic.legend", lang)} className={LEGEND_CLASS}>
              {EPISTEMIC_TIER_ORDER.map((tier) => (
                <li key={tier} className="flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="inline-block h-2 w-2 rounded-[2px]"
                    style={{ backgroundColor: EPISTEMIC_COLORS[tier] }}
                  />
                  <span>
                    {t(EPISTEMIC_TIER_KEY[tier], lang)} · {epistemicCounts[tier]}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
