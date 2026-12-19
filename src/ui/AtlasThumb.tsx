import { useState, type JSX, type ReactNode } from "react";
import { listMonuments } from "@/lib/monument";

const INK = "#3A2213";
const PAPER = "#EFE6D3";
const SHADE = "#E3D6BC";

function Frame({ children }: { children: ReactNode }): JSX.Element {
  return (
    <svg
      viewBox="0 0 320 200"
      aria-hidden="true"
      focusable="false"
      className="h-full w-full"
      fill="none"
      stroke={INK}
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

function ChuaMotCot(): JSX.Element {
  return (
    <Frame>
      {/* pond */}
      <path d="M22 158 H298" strokeOpacity="0.35" />
      <path d="M54 168 H266" strokeOpacity="0.2" />
      <ellipse cx="160" cy="150" rx="78" ry="12" fill={SHADE} fillOpacity="0.55" />
      {/* pillar */}
      <rect x="150" y="92" width="20" height="58" fill={PAPER} />
      <path d="M144 150 H176" />
      {/* lotus frame */}
      <path d="M120 96 H200 M126 90 H194" />
      <path d="M132 96 C130 108 128 118 138 128 M188 96 C190 108 192 118 182 128" strokeOpacity="0.6" />
      {/* pavilion */}
      <path d="M118 92 H202 V66 H118 Z" fill={PAPER} />
      <path d="M136 66 V92 M160 66 V92 M184 66 V92" strokeOpacity="0.7" />
      <path d="M132 82 H148 M172 82 H188" strokeOpacity="0.7" />
      {/* roof */}
      <path d="M100 66 C120 58 140 40 160 40 C180 40 200 58 220 66" fill={SHADE} />
      <path d="M100 66 C92 64 86 58 84 50 M220 66 C228 64 234 58 236 50" />
      <path d="M160 40 V32 M154 36 H166" />
      <path d="M132 60 C146 50 174 50 188 60" strokeOpacity="0.5" />
      {/* lotus petals */}
      <path d="M82 146 C88 138 96 136 100 146 M238 146 C232 138 224 136 220 146" strokeOpacity="0.55" />
    </Frame>
  );
}

function KhueVanCac(): JSX.Element {
  const sunWindow = (cx: number, cy: number) => (
    <g key={`${cx}-${cy}`}>
      <circle cx={cx} cy={cy} r="10" fill={PAPER} />
      <path d={`M${cx - 8} ${cy} H${cx + 8} M${cx} ${cy - 8} V${cy + 8}`} />
      <path
        d={`M${cx - 6} ${cy - 6} L${cx + 6} ${cy + 6} M${cx + 6} ${cy - 6} L${cx - 6} ${cy + 6}`}
        strokeOpacity="0.7"
      />
    </g>
  );
  return (
    <Frame>
      {/* plinth */}
      <path d="M74 162 H246 M88 150 H232" />
      {/* lower pillars */}
      <rect x="104" y="108" width="12" height="42" fill={PAPER} />
      <rect x="204" y="108" width="12" height="42" fill={PAPER} />
      <rect x="146" y="108" width="8" height="42" fill={PAPER} strokeOpacity="0.6" />
      <rect x="166" y="108" width="8" height="42" fill={PAPER} strokeOpacity="0.6" />
      {/* gallery floor */}
      <path d="M92 108 H228" />
      <path d="M96 100 H224" strokeOpacity="0.6" />
      <path d="M100 108 V100 M116 108 V100 M132 108 V100 M148 108 V100 M164 108 V100 M180 108 V100 M196 108 V100 M212 108 V100 M220 108 V100" strokeOpacity="0.5" />
      {/* upper walls */}
      <rect x="112" y="72" width="96" height="28" fill={PAPER} />
      {sunWindow(140, 86)}
      {sunWindow(180, 86)}
      {/* lower roof */}
      <path d="M88 72 C106 66 126 58 160 58 C194 58 214 66 232 72" fill={SHADE} />
      <path d="M88 72 C80 70 74 64 72 56 M232 72 C240 70 246 64 248 56" />
      {/* upper roof */}
      <path d="M116 58 C132 52 146 40 160 40 C174 40 188 52 204 58" fill={SHADE} />
      <path d="M116 58 C110 56 106 52 104 46 M204 58 C210 56 214 52 216 46" />
      <path d="M160 40 V30" />
      <circle cx="160" cy="27" r="3" fill={PAPER} />
    </Frame>
  );
}

function ThapRua(): JSX.Element {
  return (
    <Frame>
      <path d="M20 150 H300 M40 162 H280" strokeOpacity="0.3" />
      <path d="M104 150 C120 134 200 134 216 150" fill={SHADE} />
      {/* tower tiers */}
      <rect x="128" y="116" width="64" height="26" fill={PAPER} />
      <path d="M118 116 C128 112 138 106 160 106 C182 106 192 112 202 116" fill={SHADE} />
      <rect x="136" y="90" width="48" height="20" fill={PAPER} />
      <path d="M128 90 C136 86 144 82 160 82 C176 82 184 86 192 90" fill={SHADE} />
      <rect x="146" y="68" width="28" height="16" fill={PAPER} />
      <path d="M140 68 C146 64 152 60 160 60 C168 60 174 64 180 68" fill={SHADE} />
      <path d="M160 60 V50" />
      {/* windows */}
      <path d="M148 136 V126 M160 136 V126 M172 136 V126" strokeOpacity="0.7" />
      <path d="M152 106 V98 M168 106 V98" strokeOpacity="0.7" />
      <path d="M156 82 V74 M164 82 V74" strokeOpacity="0.7" />
      {/* reflection */}
      <path d="M136 166 H184 M148 172 H172" strokeOpacity="0.25" />
    </Frame>
  );
}

function NgoMon(): JSX.Element {
  return (
    <Frame>
      <path d="M28 164 H292" strokeOpacity="0.35" />
      {/* base wall */}
      <rect x="44" y="112" width="232" height="48" fill={PAPER} />
      <path d="M96 160 V136 C96 126 116 126 116 136 V160" fill={SHADE} />
      <path d="M150 160 V132 C150 120 170 120 170 132 V160" fill={SHADE} />
      <path d="M204 160 V136 C204 126 224 126 224 136 V160" fill={SHADE} />
      <path d="M76 160 V144 H86 V160 M234 160 V144 H244 V160" strokeOpacity="0.6" />
      {/* upper pavilion */}
      <rect x="112" y="88" width="96" height="24" fill={PAPER} />
      <path d="M132 112 V92 M152 112 V92 M168 112 V92 M188 112 V92" strokeOpacity="0.7" />
      {/* roofs */}
      <path d="M92 88 C112 82 132 72 160 72 C188 72 208 82 228 88" fill={SHADE} />
      <path d="M92 88 C84 86 78 80 76 72 M228 88 C236 86 242 80 244 72" />
      <path d="M120 72 C134 66 146 58 160 58 C174 58 186 66 200 72" fill={SHADE} />
      <path d="M120 72 C114 70 110 66 108 60 M200 72 C206 70 210 66 212 60" />
      <path d="M160 58 V48 M154 52 H166" />
    </Frame>
  );
}

function ChuaCau(): JSX.Element {
  return (
    <Frame>
      {/* water */}
      <path d="M18 150 H302 M36 160 H120 M180 160 H286" strokeOpacity="0.3" />
      {/* bridge deck */}
      <path d="M48 132 C96 112 224 112 272 132" />
      <path d="M48 142 C96 122 224 122 272 142" />
      {/* piers */}
      <path d="M78 136 V152 M122 128 V150 M198 128 V150 M242 136 V152" strokeOpacity="0.7" />
      {/* roof */}
      <path d="M60 104 C104 84 216 84 260 104" fill={SHADE} />
      <path d="M60 104 C52 102 46 96 44 88 M260 104 C268 102 274 96 276 88" />
      <path d="M74 104 V128 M104 98 V118 M136 94 V114 M184 94 V114 M216 98 V118 M246 104 V128" strokeOpacity="0.7" />
      {/* shrine door */}
      <rect x="148" y="104" width="24" height="18" fill={PAPER} />
      <path d="M160 104 V122" strokeOpacity="0.6" />
      {/* tile hint */}
      <path d="M96 94 L104 86 M128 88 L134 80 M160 86 V78 M192 88 L186 80 M224 94 L216 86" strokeOpacity="0.35" />
    </Frame>
  );
}

function ChuaGiacLam(): JSX.Element {
  return (
    <Frame>
      <path d="M28 164 H292" strokeOpacity="0.35" />
      {/* base */}
      <rect x="58" y="124" width="204" height="38" fill={PAPER} />
      <path d="M146 162 V140 C146 132 174 132 174 140 V162" fill={SHADE} />
      <path d="M96 162 V146 H114 V162 M206 162 V146 H224 V162" strokeOpacity="0.6" />
      {/* lower roof */}
      <path d="M48 124 C76 118 104 106 118 106 H202 C216 106 244 118 272 124" fill={SHADE} />
      <path d="M48 124 C40 122 34 116 32 108 M272 124 C280 122 286 116 288 108" />
      {/* middle tier */}
      <rect x="118" y="86" width="84" height="20" fill={PAPER} />
      <path d="M104 86 C124 80 142 72 160 72 C178 72 196 80 216 86" fill={SHADE} />
      <path d="M104 86 C96 84 90 78 88 72 M216 86 C224 84 230 78 232 72" />
      {/* upper tier */}
      <rect x="138" y="56" width="44" height="16" fill={PAPER} />
      <path d="M124 56 C138 50 150 42 160 42 C170 42 182 50 196 56" fill={SHADE} />
      <path d="M124 56 C118 54 114 50 112 44 M196 56 C202 54 206 50 208 44" />
      <path d="M160 42 V32" />
      <circle cx="160" cy="29" r="3" fill={PAPER} />
      {/* doors/windows */}
      <path d="M136 142 V134 H146 V142 M174 142 V134 H184 V142" strokeOpacity="0.7" />
    </Frame>
  );
}

const ILLUSTRATIONS: Record<string, () => JSX.Element> = {
  "chua-mot-cot": ChuaMotCot,
  "khue-van-cac": KhueVanCac,
  "thap-rua": ThapRua,
  "ngo-mon": NgoMon,
  "chua-cau": ChuaCau,
  "chua-giac-lam": ChuaGiacLam,
};

/**
 * Live monuments (registered in `data/monuments.json`) whose atlas card tries
 * the real studio render thumbnail `/thumbs/<id>.png` first. Derived from the
 * registry, so a newly registered monument (Tháp Rùa, …) joins automatically
 * as soon as `scripts/build-atlas-thumbs.mjs` has written its thumbnail.
 */
export const THUMBNAIL_MONUMENTS: ReadonlySet<string> = new Set(
  listMonuments().map((monument) => monument.id),
);

/**
 * Clean ink-line illustration, or the real render thumbnail for live works.
 * A missing thumbnail file falls back to the ink-line illustration.
 */
export function AtlasThumb({ id }: { id: string }): JSX.Element | null {
  // Remember which thumbnail id failed so switching cards resets the fallback.
  const [failedId, setFailedId] = useState<string | null>(null);
  const failed = failedId === id;
  const Illustration = ILLUSTRATIONS[id];
  if (THUMBNAIL_MONUMENTS.has(id) && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/thumbs/${id}.png`}
        alt=""
        aria-hidden="true"
        className="h-full w-full object-contain"
        onError={() => setFailedId(id)}
      />
    );
  }
  return Illustration === undefined ? null : <Illustration />;
}
