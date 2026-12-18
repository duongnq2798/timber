"use client";

import Link from "next/link";
import type { JSX } from "react";
import type { Lang } from "@/lib/data/schema";
import {
  VIETNAM_MAP_HEIGHT,
  VIETNAM_MAP_WIDTH,
  type AtlasMonument,
} from "@/lib/atlas";
import {
  COASTAL_ISLANDS,
  COASTAL_ISLETS,
  GRATICULE_LINES,
  HOANG_SA,
  LATITUDE_LABELS,
  LONGITUDE_LABELS,
  MAINLAND_PATH,
  MAP_LABELS,
  TRUONG_SA,
  projectVietnamLonLat,
} from "@/lib/vietnamGeo";

const INK = "#3A2213";
const MUTED_INK = "#6E5646";
const PARCHMENT = "#E3D6BC";
const HALO = "#CBB896";
const CLUSTER_RING_RADIUS = 11.5;

/**
 * Fixed-precision coordinate formatter. SVG attributes rendered from projected
 * floating-point values must serialize identically on the server and the client,
 * otherwise React reports a hydration mismatch when Math.tan/sin/cos differ in
 * their last bits across runtimes.
 */
function svgCoord(value: number): string {
  return value.toFixed(2);
}

/** Fixed-precision percentage for absolutely positioned monument dots. */
function percent(value: number): string {
  return `${value.toFixed(3)}%`;
}

/** Deterministic 2-decimal projection used for clustering and rendered anchors. */
function stableProjection(lon: number, lat: number): { x: number; y: number } {
  const point = projectVietnamLonLat(lon, lat);
  return {
    x: Number(point.x.toFixed(2)),
    y: Number(point.y.toFixed(2)),
  };
}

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

/** True map anchors of monuments displaced into an urban cluster. */
function clusterAnchors(monuments: readonly AtlasMonument[]) {
  const anchors = new Map<string, { x: number; y: number }>();
  for (const monument of monuments) {
    const truePoint = stableProjection(monument.geo.lon, monument.geo.lat);
    const dx = monument.mapX - truePoint.x;
    const dy = monument.mapY - truePoint.y;
    // Squared-distance comparison avoids Math.hypot, whose last bits are not
    // specified across JS runtimes.
    const displaced = dx * dx + dy * dy > 0.75 * 0.75;
    if (!displaced) continue;
    const key = `${Math.round(truePoint.x)}:${Math.round(truePoint.y)}`;
    if (!anchors.has(key)) anchors.set(key, truePoint);
  }
  return [...anchors.values()];
}

/**
 * The S-shaped Vietnam map drawn in ink on dó paper with a VN-2000 Lambert
 * Conformal Conic projection, real Hoàng Sa and Trường Sa archipelagos, and
 * one seal-red dot per atlas monument. Dots sync highlight two ways with the
 * card grid and live monuments navigate straight to their 3D room.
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
  const anchors = clusterAnchors(monuments);

  return (
    <figure className="m-0">
      <div className="relative mx-auto aspect-[520/680] w-full max-w-[420px]">
        <svg
          viewBox={`0 0 ${VIETNAM_MAP_WIDTH} ${VIETNAM_MAP_HEIGHT}`}
          role="img"
          aria-label={mapLabel}
          className="h-full w-full"
          fill="none"
        >
          {/* graticule */}
          <g stroke={INK} strokeOpacity="0.08" strokeWidth="0.6">
            {GRATICULE_LINES.map((d, index) => (
              <path key={`grat-${index}`} d={d} />
            ))}
          </g>
          <g
            fill={MUTED_INK}
            fillOpacity="0.72"
            fontSize="7.5"
            letterSpacing="0.04em"
            fontFamily="var(--f-ui)"
          >
            {LATITUDE_LABELS.map((label) => (
              <text
                key={label.label}
                x={svgCoord(label.x)}
                y={svgCoord(label.y)}
                textAnchor={label.anchor}
              >
                {label.label}
              </text>
            ))}
            {LONGITUDE_LABELS.map((label) => (
              <text
                key={label.label}
                x={svgCoord(label.x)}
                y={svgCoord(label.y)}
                textAnchor="middle"
              >
                {label.label}
              </text>
            ))}
          </g>

          {/* minimal north indicator */}
          <g stroke={MUTED_INK} strokeOpacity="0.7" strokeWidth="0.8">
            <path d="M 486 48 L 486 28 M 482.5 32.5 L 486 28 L 489.5 32.5" />
          </g>
          <text
            x="486"
            y="59"
            fill={MUTED_INK}
            fillOpacity="0.8"
            fontSize="8"
            textAnchor="middle"
            fontFamily="var(--f-ui)"
          >
            B
          </text>

          {/* coastal halo */}
          <g stroke={HALO} strokeOpacity="0.35" strokeWidth="3.5" strokeLinejoin="round">
            <path d={MAINLAND_PATH} />
            {COASTAL_ISLANDS.map((island) => (
              <path key={`halo-${island.name}`} d={island.d} />
            ))}
          </g>

          {/* mainland and coastal islands */}
          <g
            fill={PARCHMENT}
            fillOpacity="0.68"
            stroke={INK}
            strokeLinejoin="round"
          >
            <path d={MAINLAND_PATH} strokeWidth="1.2" />
            {COASTAL_ISLANDS.map((island) => (
              <path key={island.name} d={island.d} strokeWidth="1" />
            ))}
          </g>

          {/* islets: Bạch Long Vĩ, Lý Sơn */}
          <g fill={INK} fillOpacity="0.78">
            {COASTAL_ISLETS.map((islet, index) => (
              <circle
                key={`islet-${index}`}
                cx={svgCoord(islet.x)}
                cy={svgCoord(islet.y)}
                r="1.6"
              />
            ))}
          </g>

          {/* Hoàng Sa */}
          <g fill={INK} fillOpacity="0.78">
            {HOANG_SA.map((dot, index) => (
              <circle
                key={`hs-${index}`}
                cx={svgCoord(dot.x)}
                cy={svgCoord(dot.y)}
                r={svgCoord(dot.r)}
              />
            ))}
          </g>
          <text
            x={svgCoord(MAP_LABELS.hoangSa.x)}
            y={svgCoord(MAP_LABELS.hoangSa.y)}
            fill={MUTED_INK}
            fontSize="8.5"
            letterSpacing="1.4"
            textAnchor="middle"
            fontFamily="var(--f-ui)"
          >
            QĐ. HOÀNG SA
          </text>

          {/* Trường Sa */}
          <g fill={INK} fillOpacity="0.78">
            {TRUONG_SA.map((dot, index) => (
              <circle
                key={`ts-${index}`}
                cx={svgCoord(dot.x)}
                cy={svgCoord(dot.y)}
                r={svgCoord(dot.r)}
              />
            ))}
          </g>
          <text
            x={svgCoord(MAP_LABELS.truongSa.x)}
            y={svgCoord(MAP_LABELS.truongSa.y)}
            fill={MUTED_INK}
            fontSize="8.5"
            letterSpacing="1.4"
            textAnchor="middle"
            fontFamily="var(--f-ui)"
          >
            QĐ. TRƯỜNG SA
          </text>

          {/* island labels */}
          <text
            x={svgCoord(MAP_LABELS.phuQuoc.x)}
            y={svgCoord(MAP_LABELS.phuQuoc.y)}
            fill={MUTED_INK}
            fillOpacity="0.85"
            fontSize="7.5"
            fontStyle="italic"
            textAnchor="end"
            fontFamily="var(--f-text)"
          >
            Đ. Phú Quốc
          </text>
          <text
            x={svgCoord(MAP_LABELS.conDao.x)}
            y={svgCoord(MAP_LABELS.conDao.y)}
            fill={MUTED_INK}
            fillOpacity="0.85"
            fontSize="7.5"
            fontStyle="italic"
            textAnchor="start"
            fontFamily="var(--f-text)"
          >
            Côn Đảo
          </text>

          {/* sea labels (Imhof) */}
          <text
            x={svgCoord(MAP_LABELS.bienDong.x)}
            y={svgCoord(MAP_LABELS.bienDong.y)}
            fill={MUTED_INK}
            fillOpacity="0.75"
            fontSize="11"
            letterSpacing="2.4"
            textAnchor="middle"
            fontFamily="var(--f-text)"
            fontStyle="italic"
          >
            Biển Đông
          </text>
          <text
            x={svgCoord(MAP_LABELS.vinhBacBo.x)}
            y={svgCoord(MAP_LABELS.vinhBacBo.y)}
            fill={MUTED_INK}
            fillOpacity="0.55"
            fontSize="8"
            letterSpacing="1.2"
            textAnchor="middle"
            fontFamily="var(--f-text)"
            fontStyle="italic"
          >
            Vịnh Bắc Bộ
          </text>

          {/* true urban anchors for clustered dots */}
          {anchors.map((anchor, index) => (
            <circle
              key={`cluster-${index}`}
              cx={svgCoord(anchor.x)}
              cy={svgCoord(anchor.y)}
              r={svgCoord(CLUSTER_RING_RADIUS)}
              stroke={INK}
              strokeOpacity="0.32"
              strokeWidth="0.6"
              strokeDasharray="2 2"
            />
          ))}
        </svg>

        {monuments.map((monument) => {
          const isActive = monument.id === activeId;
          const label = `${monument.name[lang]} — ${monument.location[lang]}, ${monument.year} — ${statusLabel(monument.status, lang)}`;
          const position = {
            left: percent((monument.mapX / VIETNAM_MAP_WIDTH) * 100),
            top: percent((monument.mapY / VIETNAM_MAP_HEIGHT) * 100),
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
