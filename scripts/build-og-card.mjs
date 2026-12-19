import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const sharp = require("../texture-pipeline/node_modules/sharp");

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "public", "og-moc-ban-v6.png");
const PREVIEW = "/tmp/v47-og-preview.png";

const W = 1200;
const H = 630;

const PAPER = "#EFE6D3";
const INK = "#2A1A10";
const INK_SOFT = "#4A3324";
const MUTED = "#6E5646";
const BODY = "#5E4A3A";
const SEAL = "#8C2D23";
const SEAL_TEXT = "#F3E2D0";
const FRAME = "#3A2213";

const SERIF = "Baskerville, Georgia, 'Times New Roman', serif";
const SANS = "'Avenir Next', 'Helvetica Neue', Helvetica, Arial, sans-serif";

const KVC = {
  file: "docs/shots/v5.0/01-kvc-heritage-hero-clean.png",
  crop: { left: 271, top: 77, width: 957, height: 906 },
  target: { width: 560, height: 530, left: 595, top: 50 },
  feather: 18,
  padBottom: 120,
  fadeLeft: 72,
};

/** Default panel frame for clean studio hero shots (full frame, centred). */
const STUDIO_PANEL = {
  target: { width: 560, height: 530, left: 595, top: 50 },
  feather: 18,
  fadeLeft: 0,
};

/**
 * Per-monument social cards. Each entry lists candidate shots in priority
 * order; the first file that exists is used, and `studio: true` shots use the
 * whole frame while explicit shots carry their own UI-free crop.
 */
const MONUMENT_CARDS = [
  {
    slug: "khue-van-cac",
    title: "Khuê Văn Các",
    subtitle: "Constellation of Literature Pavilion · 1805 · Hà Nội",
    shots: [
      { file: "docs/shots/v6.0/khue-van-cac-hero.png", studio: true },
      { file: "docs/shots/v6.0/khue-van-cac-heritage-hero.png", studio: true },
      KVC,
    ],
  },
  {
    slug: "chua-mot-cot",
    title: "One Pillar Pagoda",
    subtitle: "Chùa Một Cột · 1049 · Hà Nội",
    shots: [
      { file: "docs/shots/v6.0/chua-mot-cot-hero.png", studio: true },
      { file: "docs/shots/v4.6/01-cmc-heritage-hero.png", studio: true },
      {
        file: "docs/shots/v4.0/02-chua-mot-cot-front-clear.png",
        crop: { left: 263, top: 170, width: 975, height: 630 },
        target: { width: 560, height: 530, left: 595, top: 50 },
        feather: 18,
        fadeLeft: 0,
      },
    ],
  },
  {
    slug: "thap-rua",
    title: "Turtle Tower",
    subtitle: "Tháp Rùa · Hoàn Kiếm Lake · 1886 · Hà Nội",
    shots: [
      { file: "docs/shots/v6.1/thap-rua-hero.png", studio: true },
      { file: "docs/shots/v6.0/thap-rua-heritage-hero.png", studio: true },
    ],
    skipIfMissing: true,
  },
];

const SHOT_BG = { r: 232, g: 223, b: 202 };
const PAPER_RGB = { r: 239, g: 230, b: 211 };
const KEY_LOW = 11;
const KEY_HIGH = 34;

function featherMaskSvg(width, height, radius, feather) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <defs>
        <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="${feather / 2}"/>
        </filter>
      </defs>
      <rect x="${feather}" y="${feather}" width="${width - feather * 2}"
        height="${height - feather * 2}" rx="${radius}" fill="#fff"
        filter="url(#soft)"/>
    </svg>`,
  );
}

function keyAlpha(r, g, b) {
  const dr = r - SHOT_BG.r;
  const dg = g - SHOT_BG.g;
  const db = b - SHOT_BG.b;
  const dist = Math.sqrt(dr * dr + dg * dg + db * db);
  return Math.min(1, Math.max(0, (dist - KEY_LOW) / (KEY_HIGH - KEY_LOW)));
}

function plinthBottom(src, srcW, srcH, padRows) {
  const out = Buffer.alloc(srcW * (srcH + padRows) * 3);
  src.copy(out, 0);
  const bgOffset = srcW * srcH * 3;
  for (let i = 0; i < srcW * padRows; i += 1) {
    out[bgOffset + i * 3] = SHOT_BG.r;
    out[bgOffset + i * 3 + 1] = SHOT_BG.g;
    out[bgOffset + i * 3 + 2] = SHOT_BG.b;
  }
  const lastRow = srcH - 1;
  for (let x = 548; x <= 759; x += 1) {
    const yLeft = 880 + (x - 547) / 1.579;
    const yRight = 880 + (760 - x) / 4;
    const yCorner = Math.min(yLeft, yRight, lastRow + padRows - 1);
    for (let y = srcH; y <= yCorner; y += 1) {
      const from = lastRow - (y - srcH);
      src.copy(
        out,
        (y * srcW + x) * 3,
        (from * srcW + x) * 3,
        (from * srcW + x) * 3 + 3,
      );
    }
  }
  return out;
}

/** Top-right UI overlay band of studio captures (fractions of the frame). */
const STUDIO_UI_BAND = { left: 0.7, bottom: 0.07 };

/** Paint the faint top-right UI overlay band of a studio capture to `SHOT_BG`. */
function cleanStudioUiArtifacts(data, width, height) {
  const x0 = Math.floor(width * STUDIO_UI_BAND.left);
  const y1 = Math.floor(height * STUDIO_UI_BAND.bottom);
  for (let y = 0; y < y1; y += 1) {
    for (let x = x0; x < width; x += 1) {
      const i = (y * width + x) * 3;
      data[i] = SHOT_BG.r;
      data[i + 1] = SHOT_BG.g;
      data[i + 2] = SHOT_BG.b;
    }
  }
}

async function loadShot(shot) {
  const raw = await sharp(path.join(ROOT, shot.file))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (shot.studio === true) {
    cleanStudioUiArtifacts(raw.data, raw.info.width, raw.info.height);
  }
  if (!shot.padBottom) return sharp(raw.data, { raw: raw.info });
  const extended = plinthBottom(
    raw.data,
    raw.info.width,
    raw.info.height,
    shot.padBottom,
  );
  return sharp(extended, {
    raw: {
      width: raw.info.width,
      height: raw.info.height + shot.padBottom,
      channels: 3,
    },
  });
}

async function preparePanel(shot) {
  const { width, height } = shot.target;
  const shotImage = await loadShot(shot);
  const scaled = await shotImage
    .extract(shot.crop)
    .resize(width, height, { fit: "cover" })
    .recomb([
      [PAPER_RGB.r / SHOT_BG.r, 0, 0],
      [0, PAPER_RGB.g / SHOT_BG.g, 0],
      [0, 0, PAPER_RGB.b / SHOT_BG.b],
    ])
    .removeAlpha()
    .raw()
    .toBuffer();
  const maskRaw = await sharp(featherMaskSvg(width, height, 18, shot.feather))
    .extractChannel(0)
    .raw()
    .toBuffer();
  const rgba = Buffer.alloc(width * height * 4);
  const fadeLeft = shot.fadeLeft ?? 0;
  for (let i = 0; i < width * height; i += 1) {
    const x = i % width;
    const r = scaled[i * 3];
    const g = scaled[i * 3 + 1];
    const b = scaled[i * 3 + 2];
    const edge = fadeLeft > 0 ? Math.min(1, x / fadeLeft) : 1;
    const alpha = Math.round(keyAlpha(r, g, b) * maskRaw[i] * edge);
    rgba[i * 4] = r;
    rgba[i * 4 + 1] = g;
    rgba[i * 4 + 2] = b;
    rgba[i * 4 + 3] = alpha;
  }
  return sharp(rgba, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
}

async function shadowFor(shot, panel) {
  const { width, height, left, top } = shot.target;
  const pad = 30;
  const canvasW = width + pad * 2;
  const canvasH = height + pad * 2;
  const alpha = await sharp(panel).extractChannel(3).raw().toBuffer();
  const padded = Buffer.alloc(canvasW * canvasH);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      padded[(y + pad) * canvasW + (x + pad)] = alpha[y * width + x];
    }
  }
  const blurred = await sharp(padded, {
    raw: { width: canvasW, height: canvasH, channels: 1 },
  })
    .blur(11)
    .extractChannel(0)
    .raw()
    .toBuffer();
  const rgba = Buffer.alloc(canvasW * canvasH * 4);
  for (let i = 0; i < canvasW * canvasH; i += 1) {
    rgba[i * 4] = 58;
    rgba[i * 4 + 1] = 34;
    rgba[i * 4 + 2] = 19;
    rgba[i * 4 + 3] = Math.round(blurred[i] * 0.3);
  }
  const input = await sharp(rgba, {
    raw: { width: canvasW, height: canvasH, channels: 4 },
  })
    .png()
    .toBuffer();
  return { input, left: left + 6 - pad, top: top + 12 - pad };
}

function sealSvg() {
  return `
    <rect x="56" y="58" width="56" height="56" rx="2" fill="${SEAL}"/>
    <text x="84" y="83" text-anchor="middle" font-family=${JSON.stringify(SERIF)}
      font-size="16" font-weight="600" fill="${SEAL_TEXT}">Mộc</text>
    <text x="84" y="102" text-anchor="middle" font-family=${JSON.stringify(SERIF)}
      font-size="16" font-weight="600" fill="${SEAL_TEXT}">Bản</text>
    <text x="128" y="93" font-family=${JSON.stringify(SANS)} font-size="14"
      letter-spacing="3.2" fill="${MUTED}">TIMBER · MỘC BẢN</text>
  `;
}

function pillSvg(x, y, width, label, filled) {
  const fill = filled ? FRAME : "none";
  const stroke = filled ? FRAME : FRAME;
  const text = filled ? PAPER : INK;
  return `
    <rect x="${x}" y="${y}" width="${width}" height="36" rx="18"
      fill="${fill}" fill-opacity="${filled ? 1 : 0.04}"
      stroke="${stroke}" stroke-opacity="${filled ? 1 : 0.28}" stroke-width="1.2"/>
    <text x="${x + width / 2}" y="${y + 23}" text-anchor="middle"
      font-family=${JSON.stringify(SANS)} font-size="14.5" letter-spacing="0.3"
      fill="${text}">${label}</text>
  `;
}

function stagePillsSvg(y) {
  return `
    ${pillSvg(56, y, 122, "Woodblock", false)}
    ${pillSvg(190, y, 112, "Materials", false)}
    ${pillSvg(314, y, 106, "Finished", true)}
  `;
}

function textColumnSvg() {
  const pillY = 372;
  return `
    ${sealSvg()}
    <text x="54" y="212" font-family=${JSON.stringify(SERIF)} font-size="72"
      font-weight="600" letter-spacing="-1.5" fill="${INK}">Mộc Bản</text>
    <text x="56" y="262" font-family=${JSON.stringify(SERIF)} font-size="25"
      font-style="italic" fill="${INK_SOFT}">3D Atlas of Vietnamese Heritage Architecture</text>
    <text x="56" y="310" font-family=${JSON.stringify(SANS)} font-size="14.5"
      fill="${BODY}">Source-cited parametric CAD reconstructed across three craft stages:</text>
    ${stagePillsSvg(pillY)}
    <line x1="56" y1="548" x2="506" y2="548" stroke="${FRAME}"
      stroke-opacity="0.14" stroke-width="1"/>
    <text x="56" y="574" font-family=${JSON.stringify(SANS)} font-size="14"
      letter-spacing="0.4" fill="${MUTED}">Khuê Văn Các · Văn Miếu – Quốc Tử Giám · Hà Nội</text>
  `;
}

function fitFontSize(text, maxWidth, baseSize, factor = 0.58) {
  const estimated = text.length * factor * baseSize;
  if (estimated <= maxWidth) {
    return baseSize;
  }
  return Math.max(26, Math.floor(maxWidth / (text.length * factor)));
}

/** Wrap a ` · `-separated subtitle into at most two balanced lines. */
function wrapSubtitle(text, maxWidth, size, factor = 0.5) {
  if (text.length * factor * size <= maxWidth) {
    return [text];
  }
  const parts = text.split(" · ");
  if (parts.length <= 1) {
    return [text];
  }
  let best = null;
  for (let split = 1; split < parts.length; split += 1) {
    const first = parts.slice(0, split).join(" · ");
    const second = parts.slice(split).join(" · ");
    const score = Math.max(first.length, second.length);
    const fits =
      first.length * factor * size <= maxWidth &&
      second.length * factor * size <= maxWidth;
    if (best === null || (fits && !best.fits) || (fits === best.fits && score < best.score)) {
      best = { lines: [first, second], fits, score };
    }
  }
  return best.lines;
}

function monumentTextColumnSvg(card) {
  const maxWidth = 510;
  const titleSize = fitFontSize(card.title, maxWidth, 70);
  const subtitleSize = 21;
  const subtitleLines = wrapSubtitle(card.subtitle, maxWidth, subtitleSize);
  const titleY = 212;
  const subtitleY = 262;
  const subtitleSvg = subtitleLines
    .map(
      (line, index) =>
        `<text x="56" y="${subtitleY + index * 29}" font-family=${JSON.stringify(SERIF)} font-size="${subtitleSize}"
      font-style="italic" fill="${INK_SOFT}">${line}</text>`,
    )
    .join("\n");
  const pillY = Math.max(372, subtitleY + subtitleLines.length * 29 + 28);
  return `
    ${sealSvg()}
    <text x="54" y="${titleY}" font-family=${JSON.stringify(SERIF)} font-size="${titleSize}"
      font-weight="600" letter-spacing="-1.2" fill="${INK}">${card.title}</text>
    ${subtitleSvg}
    ${stagePillsSvg(pillY)}
    <line x1="56" y1="548" x2="506" y2="548" stroke="${FRAME}"
      stroke-opacity="0.14" stroke-width="1"/>
    <text x="56" y="574" font-family=${JSON.stringify(SANS)} font-size="14"
      letter-spacing="0.4" fill="${MUTED}">Mộc Bản — 3D Atlas of Vietnamese Heritage Architecture</text>
  `;
}

function frameSvg() {
  return `
    <rect x="24" y="24" width="${W - 48}" height="${H - 48}" fill="none"
      stroke="${FRAME}" stroke-opacity="0.22" stroke-width="1.5"/>
    <rect x="33" y="33" width="${W - 66}" height="${H - 66}" fill="none"
      stroke="${FRAME}" stroke-opacity="0.13" stroke-width="1"/>
  `;
}

function svgLayer(body) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      ${body}
    </svg>`,
  );
}

function glowSvg() {
  return `
    <defs>
      <radialGradient id="glow" cx="30%" cy="35%" r="85%">
        <stop offset="0%" stop-color="#F7F0E2" stop-opacity="0.55"/>
        <stop offset="100%" stop-color="${PAPER}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#glow)"/>
  `;
}

/** Resolve a candidate shot to a concrete config (studio shots use full frame). */
async function resolveShot(candidate) {
  const file = path.join(ROOT, candidate.file);
  if (!existsSync(file)) {
    return null;
  }
  if (!candidate.studio) {
    return candidate;
  }
  const meta = await sharp(file).metadata();
  return {
    ...candidate,
    ...STUDIO_PANEL,
    crop: {
      left: 0,
      top: 0,
      width: meta.width ?? 1440,
      height: meta.height ?? 900,
    },
  };
}

async function renderCard(outFile, shot, textSvg) {
  const panel = await preparePanel(shot);
  const shadow = await shadowFor(shot, panel);
  const png = await sharp({
    create: { width: W, height: H, channels: 3, background: PAPER },
  })
    .composite([
      { input: svgLayer(glowSvg()), left: 0, top: 0 },
      shadow,
      { input: panel, left: shot.target.left, top: shot.target.top },
      { input: svgLayer(`${textSvg}${frameSvg()}`), left: 0, top: 0 },
    ])
    .png({ compressionLevel: 9, palette: true, colours: 256, dither: 0 })
    .toBuffer();
  await writeFile(outFile, png);
  const meta = await sharp(png).metadata();
  console.log(
    `wrote ${path.relative(ROOT, outFile)}: ${meta.width}x${meta.height}, ${(png.length / 1024).toFixed(1)} KB`,
  );
  return png;
}

async function buildHomeCard() {
  const png = await renderCard(OUT, KVC, textColumnSvg());
  await writeFile(PREVIEW, png);
}

async function buildMonumentCards() {
  for (const card of MONUMENT_CARDS) {
    let shot = null;
    for (const candidate of card.shots) {
      shot = await resolveShot(candidate);
      if (shot !== null) {
        break;
      }
    }
    if (shot === null) {
      if (card.skipIfMissing !== true) {
        console.warn(`skip og-${card.slug}.png: no source shot found`);
      }
      continue;
    }
    await renderCard(
      path.join(ROOT, "public", `og-${card.slug}.png`),
      shot,
      monumentTextColumnSvg(card),
    );
  }
}

async function main() {
  await buildHomeCard();
  await buildMonumentCards();
}

await main();
