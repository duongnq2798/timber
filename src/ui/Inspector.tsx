"use client";

import { useEffect, useId, useRef, type JSX } from "react";
import { getPartsForMonument, type PartId } from "@/geometry/parts";
import { citationsForParam } from "@/lib/citations";
import { getBuilding } from "@/lib/data/load";
import type { Lang } from "@/lib/data/schema";
import { partEpistemicDetails } from "@/lib/epistemicProvenance";
import type { EpistemicSourceTier } from "@/lib/monumentManifest";
import { PARAM_LABELS, formatParamValue } from "@/lib/paramLabels";
import { getPhotoProofsForPart } from "@/lib/photoProofs";
import { partProvenance } from "@/lib/provenance";
import { nfc, t, type StringKey } from "@/lib/i18n/strings";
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

function otherLang(lang: Lang): Lang {
  return lang === "vi" ? "en" : "vi";
}

/**
 * One Inspector Card: right edge on desktop, bottom sheet on mobile. Shown
 * only while a part is selected. Lists the part name in VI and EN, its
 * provenance tier, structural role, every parameter marked sourced/estimated,
 * and `[Fxx]` citation links resolved through data/sources.json.
 */
export function Inspector(): JSX.Element | null {
  const selectedPartId = useTimber((state) => state.selectedPartId);
  if (selectedPartId === null) {
    return null;
  }
  return <InspectorCard partId={selectedPartId} />;
}

function InspectorCard({ partId }: { partId: PartId }): JSX.Element | null {
  const lang = useTimber((state) => state.lang);
  const selectPart = useTimber((state) => state.selectPart);
  const monumentId = useTimber((state) => state.monumentId);
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const parts = getPartsForMonument(monumentId);
  const part = parts[partId];
  const building = getBuilding(monumentId);
  const tier = partProvenance(partId, building, parts);

  // Move focus into the card on open and restore it to whatever opened it
  // (e.g. the Bộ phận trigger when a part was chosen from the drawer).
  useEffect(() => {
    const active = document.activeElement;
    triggerRef.current =
      active instanceof HTMLElement && active !== document.body ? active : null;
    return () => {
      const trigger = triggerRef.current;
      if (trigger !== null && trigger.isConnected) {
        trigger.focus();
      }
    };
  }, []);

  useEffect(() => {
    headingRef.current?.focus();
  }, [partId]);

  if (part === undefined) {
    return null;
  }

  return (
    <aside
      role="dialog"
      aria-modal={false}
      aria-labelledby={headingId}
      className="paper-grain no-scrollbar fixed inset-x-0 bottom-0 z-40 max-h-[62dvh] overflow-y-auto rounded-t-[2px] border-t border-ke bg-giay p-4 md:inset-y-24 md:left-auto md:right-4 md:w-[22rem] md:max-h-none md:rounded-[2px] md:border"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-[22px] font-medium leading-tight tracking-[0.03em] text-muc focus:outline-none"
          >
            {nfc(part.label[lang])}
          </h2>
          <p className="mt-0.5 font-text text-[15px] italic leading-tight text-muc-nhat">
            {nfc(part.label[otherLang(lang)])}
          </p>
        </div>
        <button
          type="button"
          onClick={() => selectPart(null)}
          className="ui-transition shrink-0 rounded-[2px] border border-ke px-2 py-0.5 font-ui text-[12px] text-muc hover:border-sen hover:text-sen"
        >
          {t("inspector.close", lang)}
        </button>
      </div>

      <p className="mt-3 flex items-center gap-2 font-ui text-[12px] font-medium text-muc">
        <span
          aria-hidden="true"
          className={`inline-block h-2.5 w-2.5 rounded-[2px] ${TIER_DOT[tier]}`}
        />
        {t(TIER_KEY[tier], lang)}
      </p>

      <div className="mt-3 border-t border-ke pt-2">
        <h3 className="font-ui text-[11px] font-medium uppercase tracking-[0.06em] text-muc-nhat">
          {t("inspector.role", lang)}
        </h3>
        <p className="mt-1 font-text text-[15px] leading-relaxed text-muc">
          {nfc(part.description[lang])}
        </p>
      </div>

      <table className="mt-3 w-full table-auto border-collapse text-left">
        <caption className="sr-only">{t("inspector.params", lang)}</caption>
        <thead>
          <tr className="border-b border-ke font-ui text-[11px] uppercase tracking-[0.06em] text-muc-nhat">
            <th scope="col" className="whitespace-nowrap py-1 font-medium">
              {t("inspector.params", lang)}
            </th>
            <th
              scope="col"
              className="w-px whitespace-nowrap py-1 pl-3 text-right font-medium"
            >
              {lang === "vi" ? "Giá trị" : "Value"}
            </th>
          </tr>
        </thead>
        <tbody>
          {[...part.paramKeys, ...(part.extraParamKeys ?? [])].map((key) => {
            const param = building.params[key];
            const estimated = param.status === "estimated";
            const citations = citationsForParam(key, monumentId);
            return (
              <tr key={key} className="border-b border-ke align-top">
                <th
                  scope="row"
                  className="py-1.5 pr-3 font-text text-[14px] font-normal text-muc"
                >
                  <span className="block">{nfc(PARAM_LABELS[key][lang])}</span>
                  {param.note ? (
                    <span className="mt-0.5 block font-text text-[12px] leading-snug text-muc-nhat">
                      {nfc(param.note[lang])}
                    </span>
                  ) : null}
                  <span className="mt-1 flex flex-wrap items-center gap-1.5 font-ui text-[11px]">
                    <span
                      className={`inline-block whitespace-nowrap rounded-[2px] border px-1.5 py-0.5 ${
                        estimated ? "border-vang text-muc" : "border-sen text-sen"
                      }`}
                    >
                      {t(estimated ? "param.estimated" : "param.sourced", lang)}
                    </span>
                    {citations.map(({ factId, fact, sources }) => (
                      <a
                        key={factId}
                        href={sources[0].url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`${fact[lang]} — ${sources.map((source) => source.title).join("; ")}`}
                        className="ui-transition whitespace-nowrap text-sen underline decoration-[1px] underline-offset-2 hover:text-muc"
                      >
                        [{factId}]
                      </a>
                    ))}
                  </span>
                </th>
                <td className="whitespace-nowrap py-1.5 pl-3 text-right align-top font-ui text-[12px] tabular-nums text-muc">
                  {formatParamValue(param.value, param.unit)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <EpistemicParadata partId={partId} />
      <ArchivalVisualProof partId={partId} />
    </aside>
  );
}

/**
 * Verified Wikimedia Commons archival plates for the selected part: the
 * museum-framed photograph, its bilingual caption, credit and license badge,
 * and a link back to the Commons file page.
 */
function ArchivalVisualProof({ partId }: { partId: PartId }): JSX.Element | null {
  const lang = useTimber((state) => state.lang);
  const monumentId = useTimber((state) => state.monumentId);
  const part = getPartsForMonument(monumentId)[partId];
  const proofs = getPhotoProofsForPart(
    monumentId,
    partId,
    part?.epistemicProvenance?.evidencePhotoIds,
  );
  if (proofs.length === 0) {
    return null;
  }
  return (
    <div className="mt-3 border-t border-ke pt-2">
      <h3 className="font-ui text-[11px] font-medium uppercase tracking-[0.06em] text-muc-nhat">
        {t("inspector.visualProof", lang)}
      </h3>
      <ul className="mt-1.5 space-y-2">
        {proofs.map((proof) => (
          <li key={proof.id}>
            <figure className="overflow-hidden rounded-[2px] border border-ke bg-giay/60">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={proof.imageUrl}
                alt={nfc(proof.title[lang])}
                loading="lazy"
                className="h-28 w-full object-cover"
              />
              <figcaption className="px-2 py-1.5">
                <p className="font-text text-[13px] leading-snug text-muc">
                  {nfc(proof.title[lang])}
                </p>
                <p className="mt-1 flex items-center justify-between gap-2 font-ui text-[11px] text-muc-nhat">
                  <span>{proof.credit}</span>
                  <span className="whitespace-nowrap rounded-[2px] border border-ke px-1.5 py-0.5 text-[10px]">
                    {proof.license}
                  </span>
                </p>
                <a
                  href={proof.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ui-transition mt-1 inline-block font-ui text-[11px] text-sen underline decoration-[1px] underline-offset-2 hover:text-muc"
                >
                  Wikimedia ↗
                </a>
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </div>
  );
}

const EPISTEMIC_TIER_KEY: Record<EpistemicSourceTier, StringKey> = {
  observed_geometry: "epistemic.observed_geometry",
  architectural_inference: "epistemic.architectural_inference",
  ai_detail: "epistemic.ai_detail",
};

/**
 * Extended Matrix paradata of the selected part: its epistemic tier, the
 * US/USVs/USVn + CRMdig codes, confidence, bound evidence photos, and the
 * epistemic tiers of the Stage 6.5 details hosted on this part.
 */
function EpistemicParadata({ partId }: { partId: PartId }): JSX.Element | null {
  const lang = useTimber((state) => state.lang);
  const monumentId = useTimber((state) => state.monumentId);
  const part = getPartsForMonument(monumentId)[partId];
  const details = partEpistemicDetails(monumentId, partId);
  const provenance = part?.epistemicProvenance;
  if (provenance === undefined && details.length === 0) {
    return null;
  }
  const rows: { label: string; value: string }[] = [];
  if (provenance !== undefined) {
    rows.push(
      {
        label: t("inspector.epistemic.matrix", lang),
        value: `${provenance.extendedMatrix} · ${provenance.crmDig}`,
      },
      {
        label: t("inspector.epistemic.confidence", lang),
        value: `${Math.round(provenance.confidence * 100)}%`,
      },
    );
  }
  return (
    <div className="mt-3 border-t border-ke pt-2">
      <h3 className="font-ui text-[11px] font-medium uppercase tracking-[0.06em] text-muc-nhat">
        {t("inspector.epistemic", lang)}
      </h3>
      {provenance !== undefined ? (
        <p className="mt-1 flex items-center gap-2 font-ui text-[12px] font-medium text-muc">
          <span
            aria-hidden="true"
            className="inline-block h-2.5 w-2.5 rounded-[2px]"
            style={{ backgroundColor: EPISTEMIC_COLORS[provenance.tier] }}
          />
          {t(EPISTEMIC_TIER_KEY[provenance.tier], lang)}
        </p>
      ) : null}
      {rows.length > 0 ? (
        <dl className="mt-1 space-y-0.5 font-text text-[13px] text-muc">
          {rows.map((row) => (
            <div key={row.label} className="flex justify-between gap-3">
              <dt className="text-muc-nhat">{row.label}</dt>
              <dd className="font-ui text-[12px] tabular-nums">{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {provenance !== undefined && provenance.evidencePhotoIds.length > 0 ? (
        <p className="mt-1 font-text text-[12px] leading-snug text-muc-nhat">
          {t("inspector.epistemic.evidence", lang)}:{" "}
          <span className="font-ui text-[11px] text-muc">
            {provenance.evidencePhotoIds.join(", ")}
          </span>
        </p>
      ) : null}
      {details.length > 0 ? (
        <ul className="mt-1.5 space-y-1 font-text text-[12px] text-muc">
          {details.map((detail) => {
            const tier = detail.epistemicProvenance?.tier;
            if (tier === undefined) return null;
            return (
              <li key={detail.id} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block h-2 w-2 rounded-[2px]"
                  style={{ backgroundColor: EPISTEMIC_COLORS[tier] }}
                />
                <span>
                  {t(EPISTEMIC_TIER_KEY[tier], lang)} · {nfc(detail.titleVi ?? detail.id)}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
