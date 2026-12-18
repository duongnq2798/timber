"use client";

import Link from "next/link";
import { useRef, useState, type JSX } from "react";
import {
  REGION_FILTERS,
  filterAtlasMonuments,
  getAtlasMonuments,
  type AtlasMonument,
  type RegionFilterId,
} from "@/lib/atlas";
import type { Lang } from "@/lib/data/schema";
import { useTimber } from "@/lib/store";
import { AtlasThumb } from "@/ui/AtlasThumb";
import { LangToggle } from "@/ui/LangToggle";
import { VietnamMap } from "@/ui/VietnamMap";

function statusLabel(status: AtlasMonument["status"], lang: Lang): string {
  if (status === "live") {
    return "Live 3D";
  }
  return lang === "vi" ? "Trong lộ trình" : "In progress";
}

function partCountLabel(monument: AtlasMonument, lang: Lang): string {
  if (monument.status === "live" && monument.partCount !== null) {
    return lang === "vi"
      ? `${monument.partCount} cấu kiện CAD`
      : `${monument.partCount} CAD parts`;
  }
  return lang === "vi"
    ? "Mô hình CAD đang chuẩn bị"
    : "CAD model in preparation";
}

function badgeClass(status: AtlasMonument["status"]): string {
  return status === "live"
    ? "rounded-[2px] bg-sen px-2 py-0.5 font-ui text-[11px] font-medium text-giay"
    : "rounded-[2px] border border-ke px-2 py-0.5 font-ui text-[11px] font-medium text-muc-nhat";
}

/**
 * "Atlat Di Sản Mộc Bản": a clean editorial masthead over a sticky S-shaped
 * Vietnam map and a museum index of six monuments. Live monuments open their
 * 3D room; planned ones stay in the atlas without an empty viewer.
 */
export function AtlasHome(): JSX.Element {
  const lang = useTimber((state) => state.lang);
  const [region, setRegion] = useState<RegionFilterId>("all");
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});

  const allMonuments = getAtlasMonuments();
  const monuments = filterAtlasMonuments(allMonuments, region);
  const activeCandidate = hoverId ?? selectedId;
  const activeId =
    activeCandidate !== null &&
    monuments.some((monument) => monument.id === activeCandidate)
      ? activeCandidate
      : null;

  const chooseRegion = (next: RegionFilterId) => {
    setRegion(next);
    setHoverId(null);
    setSelectedId(null);
  };

  const selectFromMap = (monument: AtlasMonument) => {
    setSelectedId(monument.id);
    const node = cardRefs.current[monument.id];
    if (node !== null && node !== undefined && typeof node.scrollIntoView === "function") {
      node.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  const title =
    lang === "vi"
      ? "Atlat 3D Kiến trúc Di sản Việt Nam"
      : "3D Atlas of Vietnamese Heritage Architecture";
  const regionLabel = lang === "vi" ? "Vùng miền" : "Region";
  const gridLabel = lang === "vi" ? "Danh mục công trình" : "Monument index";

  return (
    <main className="relative min-h-dvh bg-giay text-muc">
      <div
        className="paper-grain pointer-events-none fixed inset-0 z-0"
        aria-hidden="true"
      />

      <div className="relative z-10">
        <header className="border-b border-ke">
          <div className="mx-auto flex max-w-[1440px] flex-col gap-5 px-4 py-5 sm:px-8 sm:py-7">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="inline-grid h-11 w-11 place-items-center rounded-[2px] bg-son font-display text-[13px] font-medium leading-[1.05] tracking-[0.02em] text-[#F3E2D0]">
                  Mộc
                  <br />
                  Bản
                </span>
                <span className="font-ui text-[12px] font-medium uppercase tracking-[0.18em] text-muc-nhat">
                  TIMBER · MỘC BẢN
                </span>
              </div>
              <LangToggle />
            </div>

            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <h1 className="font-display text-[28px] font-normal leading-tight tracking-[0.02em] text-muc sm:text-[38px]">
                {title}
              </h1>
              <div
                role="group"
                aria-label={regionLabel}
                className="flex flex-wrap items-center gap-0.5 self-start rounded-[2px] border border-ke bg-giay p-0.5 lg:self-auto"
              >
                {REGION_FILTERS.map((filter) => {
                  const active = region === filter.id;
                  return (
                    <button
                      key={filter.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => chooseRegion(filter.id)}
                      className={`ui-transition rounded-[2px] px-2.5 py-1 font-ui text-[12px] font-medium ${
                        active ? "bg-then text-giay" : "text-muc hover:text-sen"
                      }`}
                    >
                      {filter.label[lang]}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </header>

        <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-4 py-6 sm:px-8 lg:grid-cols-12 lg:gap-10 lg:py-8">
          <aside className="lg:sticky lg:top-6 lg:col-span-4 lg:self-start">
            <VietnamMap
              monuments={monuments}
              activeId={activeId}
              onActive={setHoverId}
              onSelect={selectFromMap}
              lang={lang}
            />
          </aside>

          <section aria-label={gridLabel} className="lg:col-span-8">
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {monuments.map((monument) => {
                const isActive = monument.id === activeId;
                const live = monument.status === "live";
                return (
                  <li key={monument.id} className="flex">
                    <article
                      ref={(node) => {
                        cardRefs.current[monument.id] = node;
                      }}
                      data-active={isActive ? "true" : "false"}
                      data-monument={monument.id}
                      aria-labelledby={`atlas-card-title-${monument.id}`}
                      onMouseEnter={() => setHoverId(monument.id)}
                      onMouseLeave={() => setHoverId(null)}
                      onFocus={() => setHoverId(monument.id)}
                      onBlur={(event) => {
                        if (
                          !event.currentTarget.contains(
                            event.relatedTarget as Node | null,
                          )
                        ) {
                          setHoverId(null);
                        }
                      }}
                      className={`ui-transition flex h-full w-full flex-col border bg-giay p-4 ${
                        isActive ? "border-sen" : "border-ke"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-ui text-[12px] font-medium tracking-[0.16em] text-muc-nhat">
                          {monument.index}
                        </span>
                        <span className={badgeClass(monument.status)}>
                          {statusLabel(monument.status, lang)}
                        </span>
                      </div>

                      <div
                        role="img"
                        aria-label={`${monument.name[lang]} — ${
                          lang === "vi" ? "minh họa" : "illustration"
                        }`}
                        className="mt-3 aspect-[8/5] overflow-hidden border border-ke bg-giay-sau/60 p-3"
                      >
                        <AtlasThumb id={monument.illustration} />
                      </div>

                      <div className="mt-4 flex-1 pb-4">
                        <p className="font-ui text-[11px] uppercase tracking-[0.08em] text-muc-nhat">
                          {monument.location[lang]} · {monument.year}
                        </p>
                        <h2
                          id={`atlas-card-title-${monument.id}`}
                          className="mt-1 font-display text-[22px] font-medium leading-tight text-muc"
                        >
                          {live ? (
                            <Link
                              href={`/monument/${monument.slug}`}
                              className="ui-transition hover:text-sen"
                            >
                              {monument.name.vi}
                            </Link>
                          ) : (
                            monument.name.vi
                          )}
                        </h2>
                        <p className="mt-0.5 font-text text-[15px] italic leading-tight text-muc-nhat">
                          {monument.name.en}
                        </p>
                        <p className="mt-2 font-text text-[15px] leading-relaxed text-muc">
                          {monument.description[lang]}
                        </p>
                      </div>

                      <div
                        data-atlas-card-footer="true"
                        className="mt-auto flex min-h-[44px] items-center justify-between gap-3 border-t border-ke pt-3"
                      >
                        <span className="font-ui text-[12px] text-muc-nhat">
                          {partCountLabel(monument, lang)}
                        </span>
                        {live ? (
                          <Link
                            href={`/monument/${monument.slug}`}
                            className="ui-transition inline-flex items-center gap-1 rounded-[2px] border border-sen px-3 py-1.5 font-ui text-[12px] font-medium text-sen hover:bg-sen hover:text-giay"
                          >
                            {lang === "vi"
                              ? "Mở phòng 3D →"
                              : "Open 3D room →"}
                          </Link>
                        ) : null}
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
    </main>
  );
}
