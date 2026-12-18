#!/usr/bin/env node
/**
 * Stage 6.5 detail maps for Khuê Văn Các.
 *
 * Builds the WebP maps of the five component details into
 * `public/textures/heritage/khue-van-cac/details/`:
 *   - pillar-relief-{albedo,normal,roughness}  512x1024, from the approved relief photo
 *   - gallery-frieze-{albedo,normal,roughness} 1024x256, RGBA albedo with pierced holes
 *   - hoanh-phi-{albedo,normal,roughness,emissive} 1024x320, plaque "閣 文 奎" rendered from SVG
 *   - cau-doi-{left,right,side-left,side-right}-{albedo,normal,emissive} 256x1024, vertical
 *     couplet boards from SVG (front/back faces and the two side faces)
 *
 * Calligraphy is typeset with a system serif CJK font (Songti TC); the script
 * fails when the glyphs come out as tofu boxes. Run: node scripts/build-kvc-detail-textures.mjs
 */
import { mkdir, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(ROOT, "texture-pipeline", "package.json"));
const sharp = require("sharp");

const SOURCE_DIR =
  process.env.KVC_DETAIL_SOURCE_DIR ??
  "/Users/tietlebaokhanh/.gemini/antigravity/brain/b3bb4443-b10e-409d-93c0-84f5b7267107";
const PILLAR_SOURCE = path.join(SOURCE_DIR, "khue_van_cac_pillar_relief_1797589234586.jpg");
const FRIEZE_SOURCE = path.join(SOURCE_DIR, "khue_van_cac_frieze_final_1797589333115.jpg");
const OUT_DIR = path.join(ROOT, "public", "textures", "heritage", "khue-van-cac", "details");

const BUDGET_BYTES = 900 * 1024;
const LACQUER = "#5A1614";
const GOLD = "#ECC860";
const STUCCO = [0xb5, 0xb1, 0xa6];
const CJK_FONT = "'Songti TC', 'Songti SC', STSong, 'Noto Serif CJK TC', serif";

/** Plaque text left to right; it reads right to left as 奎文閣. */
export const HOANH_PHI_GLYPHS = ["閣", "文", "奎"];
/**
 * Official Khuê Văn Các couplet (vanmieu.gov.vn). The first line, read
 * first by the old right-to-left rule, sits on the viewer's right when
 * facing the front of the pavilion.
 */
export const CAU_DOI_RIGHT = "皇朝粉飾隆文治";
export const CAU_DOI_LEFT = "傑閣珍藏集大觀";
/** Side-face couplet (vanmieu.gov.vn): the first line on the viewer's right. */
export const CAU_DOI_SIDE_RIGHT = "聖賢一統圖書府";
export const CAU_DOI_SIDE_LEFT = "文獻千秋禮義邦";

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

function smoothstep(edge0, edge1, value) {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function luma(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

async function rawRgb(input) {
  const { data, info } = await input.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** Height field 0..1 from an RGB buffer's luma, lightly blurred. */
async function heightField(rgb, width, height, sigma) {
  const grey = await sharp(rgb, { raw: { width, height, channels: 3 } })
    .greyscale()
    .blur(sigma)
    .raw()
    .toBuffer();
  const field = new Float32Array(width * height);
  for (let i = 0; i < field.length; i += 1) {
    field[i] = grey[i * (grey.length / field.length)] / 255;
  }
  return field;
}

/** OpenGL (+Y up) tangent-space normal map from a height field, Sobel kernel. */
function sobelNormal(field, width, height, strength) {
  const out = Buffer.alloc(width * height * 3);
  const at = (x, y) => field[clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1)];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx =
        at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) -
        (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
      const dy =
        at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) -
        (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
      const nx = -dx * strength;
      const ny = dy * strength;
      const len = Math.hypot(nx, ny, 1);
      const i = (y * width + x) * 3;
      out[i] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
    }
  }
  return out;
}

async function writeWebp(name, buffer, raw, quality = 82) {
  const file = path.join(OUT_DIR, `${name}.webp`);
  await sharp(buffer, { raw }).webp({ quality, effort: 6, alphaQuality: 90 }).toFile(file);
  const { size } = await stat(file);
  console.log(`  ${name}.webp  ${raw.width}x${raw.height}  ${(size / 1024).toFixed(1)} KB`);
  return size;
}

async function writeGreyWebp(name, values, width, height) {
  const grey = Buffer.alloc(width * height);
  values.forEach((value, i) => {
    grey[i] = Math.round(clamp(value, 0, 1) * 255);
  });
  const file = path.join(OUT_DIR, `${name}.webp`);
  await sharp(grey, { raw: { width, height, channels: 1 } })
    .webp({ quality: 80, effort: 6 })
    .toFile(file);
  const { size } = await stat(file);
  console.log(`  ${name}.webp  ${width}x${height}  ${(size / 1024).toFixed(1)} KB`);
  return size;
}

/** 16 pillar panels: the carved stucco relief inside its molded frame. */
async function buildPillarRelief() {
  const width = 512;
  const height = 1024;
  const meta = await sharp(PILLAR_SOURCE).metadata();
  // Crop just inside the photo's molded frame: the CAD recess supplies its own.
  const left = Math.round(meta.width * 0.15);
  const top = Math.round(meta.height * 0.085);
  const crop = {
    left,
    top,
    width: meta.width - 2 * left,
    height: meta.height - 2 * top,
  };
  const { data } = await rawRgb(
    sharp(PILLAR_SOURCE).extract(crop).resize(width, height, { fit: "fill", kernel: "lanczos3" }),
  );
  let mean = 0;
  for (let i = 0; i < width * height; i += 1) {
    mean += luma(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
  }
  mean /= width * height;
  const albedo = Buffer.alloc(data.length);
  for (let i = 0; i < width * height; i += 1) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];
    const shade = luma(r, g, b) / mean;
    for (let c = 0; c < 3; c += 1) {
      const toned = STUCCO[c] * shade;
      albedo[i * 3 + c] = Math.round(clamp(0.7 * toned + 0.3 * [r, g, b][c], 0, 255));
    }
  }
  const field = await heightField(data, width, height, 1.2);
  const normal = sobelNormal(field, width, height, 4.5);
  const roughness = Array.from(field, (h) => 0.95 - 0.13 * smoothstep(0.35, 0.8, h));
  const raw = { width, height, channels: 3 };
  return [
    await writeWebp("pillar-relief-albedo", albedo, raw, 74),
    await writeWebp("pillar-relief-normal", normal, raw, 66),
    await writeGreyWebp("pillar-relief-roughness", roughness, width, height),
  ];
}

/** Rows of the frieze photo holding the carved band: scan out from the middle. */
function detectBand(data, width, height) {
  const rowLit = (y) => {
    let lit = 0;
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 3;
      if (Math.max(data[i], data[i + 1], data[i + 2]) > 48) {
        lit += 1;
      }
    }
    return lit / width;
  };
  const middle = Math.round(height / 2);
  if (rowLit(middle) < 0.5) {
    throw new Error(`frieze source: the middle row is not on the carved band (${FRIEZE_SOURCE})`);
  }
  let top = middle;
  while (top > 0 && rowLit(top - 1) > 0.02) {
    top -= 1;
  }
  let bottom = middle;
  while (bottom < height - 1 && rowLit(bottom + 1) > 0.02) {
    bottom += 1;
  }
  const lo = height * 0.3;
  const hi = height * 0.7;
  if (top < lo - height * 0.05 || bottom > hi + height * 0.05) {
    throw new Error(
      `frieze source: band rows ${top}..${bottom} fall outside 30%..70% of ${height} px`,
    );
  }
  return { top, bottom };
}

/** 4 gallery friezes: crimson-and-gold pierced band with alpha holes. */
async function buildGalleryFrieze() {
  const width = 1024;
  const height = 256;
  const source = await rawRgb(sharp(FRIEZE_SOURCE));
  const { top, bottom } = detectBand(source.data, source.width, source.height);
  console.log(`  frieze band rows ${top}..${bottom} of ${source.height}`);
  const { data } = await rawRgb(
    sharp(FRIEZE_SOURCE)
      .extract({ left: 0, top, width: source.width, height: bottom - top + 1 })
      .resize(width, height, { fit: "fill", kernel: "lanczos3" }),
  );
  const albedo = Buffer.alloc(width * height * 4);
  const roughness = new Array(width * height);
  const solidRows = Math.round(height * 0.22);
  for (let i = 0; i < width * height; i += 1) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];
    const y = luma(r, g, b);
    albedo[i * 4] = r;
    albedo[i * 4 + 1] = g;
    albedo[i * 4 + 2] = b;
    // The top beam is solid timber; only the band below it is pierced.
    albedo[i * 4 + 3] =
      Math.floor(i / width) < solidRows ? 255 : Math.round(smoothstep(18, 30, y) * 255);
    const gold = smoothstep(0.45, 0.7, g / Math.max(r, 1)) * smoothstep(60, 110, y);
    roughness[i] = 0.48 - 0.16 * gold;
  }
  const field = await heightField(data, width, height, 0.8);
  const normal = sobelNormal(field, width, height, 3.5);
  return [
    await writeWebp("gallery-frieze-albedo", albedo, { width, height, channels: 4 }, 85),
    await writeWebp("gallery-frieze-normal", normal, { width, height, channels: 3 }, 72),
    await writeGreyWebp("gallery-frieze-roughness", roughness, width, height),
  ];
}

/** Hồi văn key-fret band between the plaque's double gold border. */
function fretPath(x0, y0, x1, y1, step) {
  const parts = [];
  const unit = step;
  for (let x = x0; x + unit <= x1; x += unit) {
    parts.push(
      `M${x},${y1} V${y0} H${x + unit * 0.75} V${y0 + (y1 - y0) * 0.65}` +
        ` H${x + unit * 0.3} V${y0 + (y1 - y0) * 0.35}`,
    );
  }
  return parts.join(" ");
}

function grainDefs(seed) {
  return `<filter id="grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.004 0.09" numOctaves="3" seed="${seed}"/>
      <feColorMatrix type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.08  0 0 0 0 0.06  0 0 0 0.55 0"/>
      <feComposite in2="SourceGraphic" operator="in"/>
    </filter>`;
}

/**
 * Plaque SVG. `mode` "albedo" paints lacquer and gold leaf; "height" paints
 * the raised gold (glyphs and frame) white on black for the normal and
 * roughness maps; "emissive" paints only the gold on black for the glow map.
 */
function hoanhPhiSvg(mode) {
  const W = 1024;
  const H = 320;
  const albedo = mode === "albedo";
  const gold = mode === "height" ? "#ffffff" : GOLD;
  const base = albedo ? LACQUER : "#000000";
  const fretY0 = 22;
  const fretY1 = 46;
  const frets = [
    fretPath(22, fretY0, W - 22, fretY1, 24),
    fretPath(22, H - fretY1, W - 22, H - fretY0, 24),
  ].join(" ");
  const glyphs = HOANH_PHI_GLYPHS.map(
    (glyph, i) =>
      `<text x="${W * (0.2 + 0.3 * i)}" y="${H / 2 + 74}" text-anchor="middle"` +
      ` font-family="${CJK_FONT}" font-weight="bold" font-size="212" fill="${gold}"` +
      (albedo ? ` stroke="#8A5A1C" stroke-width="2"` : "") +
      `>${glyph}</text>`,
  ).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs>${grainDefs(7)}</defs>
    <rect width="${W}" height="${H}" fill="${base}"/>
    ${albedo ? `<rect width="${W}" height="${H}" fill="${LACQUER}" filter="url(#grain)"/>` : ""}
    <rect x="8" y="8" width="${W - 16}" height="${H - 16}" fill="none" stroke="${gold}" stroke-width="10"/>
    <rect x="58" y="58" width="${W - 116}" height="${H - 116}" fill="none" stroke="${gold}" stroke-width="5"/>
    <path d="${frets}" fill="none" stroke="${gold}" stroke-width="4"/>
    ${glyphs}
  </svg>`;
}

/** Vertical couplet board SVG, seven glyphs top to bottom. */
function cauDoiSvg(text, mode) {
  const W = 256;
  const H = 1024;
  const albedo = mode === "albedo";
  const gold = mode === "height" ? "#ffffff" : GOLD;
  const base = albedo ? LACQUER : "#000000";
  const glyphs = Array.from(text)
    .map(
      (glyph, i) =>
        `<text x="${W / 2}" y="${100 + i * 132 + 44}" text-anchor="middle"` +
        ` font-family="${CJK_FONT}" font-weight="bold" font-size="118" fill="${gold}"` +
        (albedo ? ` stroke="#8A5A1C" stroke-width="1.5"` : "") +
        `>${glyph}</text>`,
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs>${grainDefs(11)}</defs>
    <rect width="${W}" height="${H}" fill="${base}"/>
    ${albedo ? `<rect width="${W}" height="${H}" fill="${LACQUER}" filter="url(#grain)"/>` : ""}
    <rect x="7" y="7" width="${W - 14}" height="${H - 14}" fill="none" stroke="${gold}" stroke-width="8"/>
    <rect x="22" y="22" width="${W - 44}" height="${H - 44}" fill="none" stroke="${gold}" stroke-width="3"/>
    ${glyphs}
  </svg>`;
}

async function svgRgb(svg) {
  return rawRgb(sharp(Buffer.from(svg)));
}

/** Count lit pixels of one glyph's box in a white-on-black height render. */
function litBox(data, width, box) {
  let lit = 0;
  const mask = [];
  for (let y = box.y0; y < box.y1; y += 1) {
    for (let x = box.x0; x < box.x1; x += 1) {
      const on = data[(y * width + x) * 3] > 128;
      lit += on ? 1 : 0;
      mask.push(on ? 1 : 0);
    }
  }
  return { lit, mask: mask.join("") };
}

/**
 * Fail when the CJK font is missing: each glyph must ink a fair share of its
 * box, and no two glyph boxes may be identical (tofu boxes all look alike).
 * The lower bound stays small because single-stroke glyphs like 一 ink ~3%.
 */
function assertRealGlyphs(label, data, width, boxes) {
  const results = boxes.map((box) => litBox(data, width, box));
  results.forEach(({ lit }, i) => {
    const area = (boxes[i].x1 - boxes[i].x0) * (boxes[i].y1 - boxes[i].y0);
    if (lit < area * 0.02 || lit > area * 0.6) {
      throw new Error(`${label}: glyph ${i} inks ${lit}/${area} px; check the CJK font`);
    }
  });
  const unique = new Set(results.map(({ mask }) => mask));
  if (unique.size !== results.length) {
    throw new Error(`${label}: glyph boxes repeat, the font fell back to tofu boxes`);
  }
}

async function buildPlaqueMaps(prefix, svgFor, boxes, withRoughness, roughness) {
  const albedo = await svgRgb(svgFor("albedo"));
  const heightRender = await svgRgb(svgFor("height"));
  const emissive = await svgRgb(svgFor("emissive"));
  const { width, height } = albedo;
  assertRealGlyphs(prefix, heightRender.data, width, boxes);
  const field = await heightField(heightRender.data, width, height, 1.6);
  const normal = sobelNormal(field, width, height, 2.2);
  const raw = { width, height, channels: 3 };
  const sizes = [
    await writeWebp(`${prefix}-albedo`, albedo.data, raw, 86),
    await writeWebp(`${prefix}-normal`, normal, raw, 85),
    await writeWebp(`${prefix}-emissive`, emissive.data, raw, 62),
  ];
  if (withRoughness) {
    const values = Array.from(field, (h) => roughness.base + (roughness.gold - roughness.base) * h);
    sizes.push(await writeGreyWebp(`${prefix}-roughness`, values, width, height));
  }
  return sizes;
}

async function buildHoanhPhi() {
  const boxes = [0, 1, 2].map((i) => ({
    x0: Math.round(1024 * (0.2 + 0.3 * i) - 120),
    x1: Math.round(1024 * (0.2 + 0.3 * i) + 120),
    y0: 64,
    y1: 256,
  }));
  return buildPlaqueMaps("hoanh-phi", hoanhPhiSvg, boxes, true, { base: 0.42, gold: 0.26 });
}

async function buildCauDoi() {
  const boxes = Array.from({ length: 7 }, (_, i) => ({
    x0: 60,
    x1: 196,
    y0: 100 + i * 132 - 60,
    y1: 100 + i * 132 + 66,
  }));
  return [
    ...(await buildPlaqueMaps("cau-doi-left", (m) => cauDoiSvg(CAU_DOI_LEFT, m), boxes, false)),
    ...(await buildPlaqueMaps("cau-doi-right", (m) => cauDoiSvg(CAU_DOI_RIGHT, m), boxes, false)),
    ...(await buildPlaqueMaps(
      "cau-doi-side-left",
      (m) => cauDoiSvg(CAU_DOI_SIDE_LEFT, m),
      boxes,
      false,
    )),
    ...(await buildPlaqueMaps(
      "cau-doi-side-right",
      (m) => cauDoiSvg(CAU_DOI_SIDE_RIGHT, m),
      boxes,
      false,
    )),
  ];
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  console.log(`Writing Khuê Văn Các detail maps to ${path.relative(ROOT, OUT_DIR)}`);
  const sizes = [
    ...(await buildPillarRelief()),
    ...(await buildGalleryFrieze()),
    ...(await buildHoanhPhi()),
    ...(await buildCauDoi()),
  ];
  const total = sizes.reduce((sum, size) => sum + size, 0);
  console.log(`Total ${(total / 1024).toFixed(1)} KB (budget ${BUDGET_BYTES / 1024} KB)`);
  if (total > BUDGET_BYTES) {
    throw new Error(`detail maps total ${total} bytes, over the ${BUDGET_BYTES} byte budget`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
