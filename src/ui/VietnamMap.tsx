"use client";

import Link from "next/link";
import type { JSX } from "react";
import type { Lang } from "@/lib/data/schema";
import {
  VIETNAM_MAP_HEIGHT,
  VIETNAM_MAP_WIDTH,
  type AtlasMonument,
} from "@/lib/atlas";

const MAINLAND_PATH =
  "M 44 62 C 70 40, 110 24, 152 30 C 186 34, 216 56, 238 86 C 248 100, 250 112, 238 120 C 222 132, 204 138, 190 160 C 178 180, 166 196, 168 212 C 170 232, 194 250, 212 264 C 230 278, 248 290, 266 304 C 282 316, 296 334, 304 358 C 312 382, 316 406, 314 432 C 312 458, 304 480, 286 498 C 268 516, 240 528, 208 538 C 184 548, 160 566, 144 590 C 138 600, 132 610, 130 616 C 122 612, 116 598, 116 582 C 116 566, 120 550, 130 538 C 142 524, 160 514, 180 504 C 202 494, 214 476, 224 458 C 234 442, 238 424, 240 404 C 242 380, 242 358, 234 336 C 224 312, 204 294, 182 274 C 160 254, 138 232, 120 204 C 104 178, 88 158, 76 132 C 64 108, 52 86, 44 62 Z";

const HOANG_SA: readonly [number, number][] = [
  [394, 178],
  [404, 186],
  [414, 176],
  [408, 198],
  [422, 190],
  [398, 206],
  [416, 212],
  [428, 204],
  [406, 224],
  [420, 228],
];

const TRUONG_SA: readonly [number, number][] = [
  [436, 486],
  [448, 494],
  [460, 488],
  [470, 500],
  [444, 512],
  [458, 520],
  [472, 514],
  [482, 526],
  [452, 536],
  [466, 544],
  [478, 540],
  [488, 552],
  [440, 528],
];

export type VietnamMapProps = {
  monuments: readonly AtlasMonument[];
  activeId: string | null;
  onActive: (id: string | null) => void;
  onSelect: (monument: AtlasMonument) => void;
  lang: Lang;
};

function statusLabel(status: AtlasMonument["status"], lang: Lang): string {
  if (status === "live") {
    return "Live 3D";
  }
  return lang === "vi" ? "Trong lộ trình" : "In progress";
}

/**
 * The S-shaped Vietnam map drawn in ink on dó paper, with Hoàng Sa and Trường
 * Sa archipelagos and one seal-red dot per atlas monument. Dots sync highlight
 * two ways with the card grid and live monuments navigate straight to their
 * 3D room.
 */
export function VietnamMap({
  monuments,
  activeId,
  onActive,
  onSelect,
  lang,
}: VietnamMapProps): JSX.Element {
  const active = monuments.find((monument) => monument.id === activeId) ?? null;
  const hint =
    lang === "vi"
      ? "Chọn một chấm son trên bản đồ để xem công trình."
      : "Choose a seal dot on the map to read a monument.";
  const mapLabel =
    lang === "vi"
      ? "Bản đồ chữ S Việt Nam với các công trình di sản"
      : "S-shaped map of Vietnam with its heritage monuments";

  return (
    <figure className="m-0">
      <div className="relative mx-auto aspect-[520/640] w-full max-w-[420px]">
        <svg
          viewBox={`0 0 ${VIETNAM_MAP_WIDTH} ${VIETNAM_MAP_HEIGHT}`}
          role="img"
          aria-label={mapLabel}
          className="h-full w-full"
          fill="none"
        >
          <path
            d={MAINLAND_PATH}
            fill="#E3D6BC"
            fillOpacity="0.55"
            stroke="#3A2213"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d={MAINLAND_PATH}
            fill="none"
            stroke="#3A2213"
            strokeWidth="0.6"
            strokeOpacity="0.25"
            transform="translate(6 4) scale(0.985)"
          />
          {/* sea contour hairlines */}
          <path
            d="M 280 200 C 330 220, 360 260, 380 310 M 300 420 C 340 440, 370 470, 390 510"
            stroke="#3A2213"
            strokeWidth="0.7"
            strokeOpacity="0.18"
          />
          {/* Hoàng Sa */}
          <g fill="#3A2213" fillOpacity="0.7">
            {HOANG_SA.map(([x, y], index) => (
              <ellipse
                key={`hs-${index}`}
                cx={x}
                cy={y}
                rx={index % 3 === 0 ? 3 : 2}
                ry={index % 3 === 0 ? 1.6 : 1.1}
              />
            ))}
          </g>
          <text
            x="384"
            y="156"
            fill="#6E5646"
            fontSize="9"
            letterSpacing="1.4"
            fontFamily="var(--f-ui)"
          >
            QĐ. HOÀNG SA
          </text>
          {/* Trường Sa */}
          <g fill="#3A2213" fillOpacity="0.7">
            {TRUONG_SA.map(([x, y], index) => (
              <ellipse
                key={`ts-${index}`}
                cx={x}
                cy={y}
                rx={index % 3 === 0 ? 3 : 2}
                ry={index % 3 === 0 ? 1.6 : 1.1}
              />
            ))}
          </g>
          <text
            x="400"
            y="590"
            fill="#6E5646"
            fontSize="9"
            letterSpacing="1.4"
            fontFamily="var(--f-ui)"
          >
            QĐ. TRƯỜNG SA
          </text>
          <text
            x="346"
            y="378"
            fill="#6E5646"
            fillOpacity="0.75"
            fontSize="10"
            letterSpacing="2"
            fontFamily="var(--f-text)"
            fontStyle="italic"
          >
            Biển Đông
          </text>
        </svg>

        {monuments.map((monument) => {
          const isActive = monument.id === activeId;
          const label = `${monument.name[lang]} — ${monument.location[lang]}, ${monument.year} — ${statusLabel(monument.status, lang)}`;
          const position = {
            left: `${(monument.mapX / VIETNAM_MAP_WIDTH) * 100}%`,
            top: `${(monument.mapY / VIETNAM_MAP_HEIGHT) * 100}%`,
          };
          const dot = (
            <span
              aria-hidden="true"
              className={`block rounded-full bg-son ring-2 ring-giay transition-transform duration-200 ${
                isActive ? "h-4 w-4 scale-110" : "h-3 w-3"
              }`}
            />
          );
          const shared = {
            "aria-label": label,
            "data-active": isActive ? "true" : "false",
            "data-monument": monument.id,
            onMouseEnter: () => onActive(monument.id),
            onMouseLeave: () => onActive(null),
            onFocus: () => onActive(monument.id),
            onBlur: () => onActive(null),
            className:
              "absolute inline-flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full",
            style: position,
          };
          return monument.status === "live" ? (
            <Link key={monument.id} href={`/monument/${monument.slug}`} {...shared}>
              {dot}
            </Link>
          ) : (
            <button
              key={monument.id}
              type="button"
              onClick={() => onSelect(monument)}
              {...shared}
            >
              {dot}
            </button>
          );
        })}
      </div>

      <figcaption className="mt-4 min-h-[3.5rem] border-t border-ke pt-3 text-center">
        {active === null ? (
          <p className="font-text text-[14px] italic leading-snug text-muc-nhat">
            {hint}
          </p>
        ) : (
          <>
            <p className="font-display text-[18px] leading-tight text-muc">
              <span className="mr-2 font-ui text-[11px] tracking-[0.14em] text-muc-nhat">
                {active.index}
              </span>
              {active.name[lang]}
            </p>
            <p className="mt-1 font-text text-[14px] italic leading-snug text-muc-nhat">
              {active.location[lang]} · {active.year} ·{" "}
              {statusLabel(active.status, lang)}
            </p>
          </>
        )}
      </figcaption>
    </figure>
  );
}
