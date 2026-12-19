#!/usr/bin/env node
/**
 * Stage 6.5 detail maps for Chùa Một Cột (Liên Hoa Đài).
 *
 * Builds three WebP maps per textured detail into
 * `public/textures/heritage/chua-mot-cot/details/`:
 *
 *   - hoa-chanh-{albedo,normal,orm}     1024x288, the 4-tile green-glazed
 *     *gạch hoa chanh* ceramic lattice band cropped from the orthographic
 *     Nano Banana 3 plate `cmc-hoa-chanh-plate.jpg`. Normal + AO are baked
 *     from neural depth (RTX 3090 Depth-Anything-V2-Large). ORM: R = blended
 *     analytical + neural AO, G = 0.24 glossy ceramic glaze / 0.82 plaster
 *     border, B = 0.04.
 *   - hoanh-phi-{albedo,normal,orm}     1024x320, the gilded front shrine
 *     plaque 蓮花臺 (Liên Hoa Đài) rendered from SVG (deep lacquer board,
 *     double gold border, hồi văn key-fret band). Normals are baked at two
 *     scales from the white-on-black height render; ORM B = 0.85 on gilded
 *     glyphs and filigree, 0 on lacquer.
 *   - cau-doi-atlas-{albedo,normal,orm} 512x1024, the two front entrance
 *     couplet boards as two 256 px atlas columns (column 0 = viewer's right,
 *     first line; column 1 = viewer's left, second line), gold calligraphy on
 *     crimson-brown lacquer, 0.85 gold metalness.
 *   - stair-relief-{albedo,normal,orm}  512x768, subtle weathered lime-stucco
 *     cloud/lotus scroll relief for the two upper stair landing cheek panels,
 *     neural normal + AO from the RTX 3090 relief bake.
 *
 * Intermediate plates and neural outputs live in `CMC_RELIEF_DIR` (default
 * `/mnt/e/2026/Timber/outputs/cmc-relief-d`), never in the repo. The neural
 * step runs `scripts/gpu/neural-depth-relief.py` with `CMC_GPU_PYTHON`
 * (default `~/timber-gpu/.venv/bin/python`) when the neural outputs are not
 * already present. The committed WebPs are the shipped assets; CI never runs
 * this script or imports the GPU helper.
 *
 * Run: node scripts/bake-cmc-detail-textures.mjs
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(ROOT, "texture-pipeline", "package.json"));
const sharp = require("sharp");

const RELIEF_DIR =
  process.env.CMC_RELIEF_DIR ?? "/mnt/e/2026/Timber/outputs/cmc-relief-d";
const PLATE_DIR = path.join(RELIEF_DIR, "plates");
const NEURAL_DIR = path.join(RELIEF_DIR, "neural");
const OUT_DIR = path.join(ROOT, "public", "textures", "heritage", "chua-mot-cot", "details");
const HOA_CHANH_SOURCE =
  process.env.CMC_HOA_CHANH_PLATE ??
  "/mnt/e/2026/Timber/inputs/cmc-hoa-chanh-plate.jpg";
const GPU_PYTHON =
  process.env.CMC_GPU_PYTHON ?? path.join(os.homedir(), "timber-gpu", ".venv", "bin", "python");

/** Detail-map budget: the whole Chùa Một Cột heritage payload stays <= 5.0 MB. */
const BUDGET_BYTES = 790 * 1024;

/** The 4-tile band of the 1024x1024 plate, with a thin plaster border. */
export const HOA_CHANH_CROP = { left: 40, top: 377, width: 944, height: 266 };
export const HOA_CHANH_SIZE = { width: 1024, height: 288 };

const CJK_FONT = "WenQuanYi Zen Hei, IPAGothic, sans-serif";
const LACQUER = "#4A1512";
const GOLD = "#ECC860";
const STUCCO_LIGHT = "#D8D1BE";
const STUCCO_SHADE = "#8F8878";

/** Plaque text left to right; it reads right to left as 蓮花臺 (Liên Hoa Đài). */
export const HOANH_PHI_GLYPHS = ["臺", "花", "蓮"];
/**
 * Front entrance couplet (synthesized traditional lotus-pavilion verse, gold
 * on lacquer): column 0 is the first line on the viewer's right, column 1 the
 * second line on the viewer's left.
 */
export const CAU_DOI_RIGHT = "蓮池湧出金身座";
export const CAU_DOI_LEFT = "花雨繽紛寶相臺";
export const CAU_DOI_ATLAS_COLUMNS = [
  { id: "right", text: CAU_DOI_RIGHT },
  { id: "left", text: CAU_DOI_LEFT },
];

export const GOLD_METALNESS = 0.85;
const BOARD_ROUGHNESS = { lacquer: 0.45, gold: 0.28 };
const NORMAL_FINE_SIGMA = 1.5;
const NORMAL_MACRO_SIGMA = 6.0;
const NORMAL_MACRO_WEIGHT = 1.5;
const AO_RADII = [
  { sigma: 2, weight: 0.5 },
  { sigma: 6, weight: 0.3 },
  { sigma: 16, weight: 0.2 },
];
const AO_STRENGTH = 2.5;
const AO_FLOOR = 0.35;
const NEURAL_AO_BLEND = 0.5;
const ORM_NEAR_LOSSLESS = 20;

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

async function heightField(rgb, width, height, sigma) {
  const grey = await sharp(rgb, { raw: { width, height, channels: 3 } })
    .greyscale()
    .blur(sigma)
    .raw()
    .toBuffer();
  const field = new Float32Array(width * height);
  for (let i = 0; i < field.length; i += 1) {
    field[i] = grey[i] / 255;
  }
  return field;
}

async function blurField(field, width, height, sigma) {
  const grey = Uint16Array.from(field, (value) => Math.round(clamp(value, 0, 1) * 65535));
  const blurred = await sharp(grey, { raw: { width, height, channels: 1 } })
    .toColourspace("grey16")
    .blur(sigma)
    .raw({ depth: "ushort" })
    .toBuffer();
  const values = new Uint16Array(blurred.buffer, blurred.byteOffset, blurred.length / 2);
  return Float32Array.from(values, (value) => value / 65535);
}

function sobelAt(field, width, height, x, y) {
  const at = (px, py) => field[clamp(py, 0, height - 1) * width + clamp(px, 0, width - 1)];
  const dx =
    at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) -
    (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
  const dy =
    at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) -
    (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
  return [dx, dy];
}

function twoScaleNormal(fine, macro, width, height, strength) {
  const out = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [fx, fy] = sobelAt(fine, width, height, x, y);
      const [mx, my] = sobelAt(macro, width, height, x, y);
      const nx = -(fx + NORMAL_MACRO_WEIGHT * mx) * strength;
      const ny = (fy + NORMAL_MACRO_WEIGHT * my) * strength;
      const len = Math.hypot(nx, ny, 1);
      const i = (y * width + x) * 3;
      out[i] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
    }
  }
  return out;
}

async function contactAo(field, width, height) {
  const ao = new Float32Array(field.length).fill(1);
  for (const { sigma, weight } of AO_RADII) {
    const around = await blurField(field, width, height, sigma);
    for (let i = 0; i < ao.length; i += 1) {
      ao[i] -= AO_STRENGTH * weight * Math.max(0, around[i] - field[i]);
    }
  }
  return ao.map((value) => clamp(value, AO_FLOOR, 1));
}

async function reliefFromHeight(rgb, width, height, strength) {
  const fine = await heightField(rgb, width, height, NORMAL_FINE_SIGMA);
  const macro = await heightField(rgb, width, height, NORMAL_MACRO_SIGMA);
  return {
    fine,
    normal: twoScaleNormal(fine, macro, width, height, strength),
    ao: await contactAo(fine, width, height),
  };
}

function packOrm(ao, roughness, metalness) {
  const out = Buffer.alloc(ao.length * 3);
  for (let i = 0; i < ao.length; i += 1) {
    out[i * 3] = Math.round(clamp(ao[i], 0, 1) * 255);
    out[i * 3 + 1] = Math.round(clamp(roughness[i], 0, 1) * 255);
    out[i * 3 + 2] = Math.round(clamp(metalness[i], 0, 1) * 255);
  }
  return out;
}

async function writeMap(name, pipeline, width, height) {
  const file = path.join(OUT_DIR, `${name}.webp`);
  await pipeline.toFile(file);
  const { size } = await stat(file);
  console.log(`  ${name}.webp  ${width}x${height}  ${(size / 1024).toFixed(1)} KB`);
  return size;
}

async function writeAlbedo(name, buffer, width, height, quality) {
  return writeMap(
    name,
    sharp(buffer, { raw: { width, height, channels: 3 } }).webp({ quality, effort: 6 }),
    width,
    height,
  );
}

async function writeNormal(name, buffer, width, height, quality, smartSubsample = false) {
  return writeMap(
    name,
    sharp(buffer, { raw: { width, height, channels: 3 } }).webp({
      quality,
      smartSubsample,
      effort: 6,
    }),
    width,
    height,
  );
}

async function writeOrm(name, buffer, width, height) {
  const ow = Math.round(width * 0.5);
  const oh = Math.round(height * 0.5);
  return writeMap(
    name,
    sharp(buffer, { raw: { width, height, channels: 3 } })
      .resize(ow, oh, { kernel: "lanczos3" })
      .webp({ nearLossless: true, quality: ORM_NEAR_LOSSLESS, effort: 6 }),
    ow,
    oh,
  );
}

/** Write the albedo, normal and packed ORM maps of one detail. */
async function writeReliefMaps(prefix, maps) {
  const { width, height } = maps;
  return [
    await writeAlbedo(`${prefix}-albedo`, maps.albedo, width, height, maps.albedoQuality),
    await writeNormal(
      `${prefix}-normal`,
      maps.normal,
      width,
      height,
      maps.normalQuality,
      maps.normalSmartSubsample ?? false,
    ),
    await writeOrm(
      `${prefix}-orm`,
      packOrm(maps.ao, maps.roughness, maps.metalness),
      width,
      height,
    ),
  ];
}

// ── Plates ──────────────────────────────────────────────────────────────────

function grainDefs(seed) {
  return `<filter id="grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.004 0.09" numOctaves="3" seed="${seed}"/>
      <feColorMatrix type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.08  0 0 0 0 0.06  0 0 0 0.55 0"/>
      <feComposite in2="SourceGraphic" operator="in"/>
    </filter>`;
}

function fretPath(x0, y0, x1, y1, step) {
  const parts = [];
  for (let x = x0; x + step <= x1; x += step) {
    parts.push(
      `M${x},${y1} V${y0} H${x + step * 0.75} V${y0 + (y1 - y0) * 0.65}` +
        ` H${x + step * 0.3} V${y0 + (y1 - y0) * 0.35}`,
    );
  }
  return parts.join(" ");
}

/** Plaque SVG: "albedo" paints lacquer and gold leaf, "height" white-on-black. */
function hoanhPhiSvg(mode) {
  const W = 1024;
  const H = 320;
  const albedo = mode === "albedo";
  const gold = albedo ? GOLD : "#ffffff";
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

/** Vertical couplet board SVG, seven glyphs top to bottom (160x1024 column). */
export const CAU_DOI_COLUMN = { width: 160, height: 1024, fontSize: 86 };
function cauDoiSvg(text, mode) {
  const W = CAU_DOI_COLUMN.width;
  const H = CAU_DOI_COLUMN.height;
  const albedo = mode === "albedo";
  const gold = albedo ? GOLD : "#ffffff";
  const base = albedo ? LACQUER : "#000000";
  const glyphs = Array.from(text)
    .map(
      (glyph, i) =>
        `<text x="${W / 2}" y="${104 + i * 132 + 30}" text-anchor="middle"` +
        ` font-family="${CJK_FONT}" font-weight="bold" font-size="${CAU_DOI_COLUMN.fontSize}" fill="${gold}"` +
        (albedo ? ` stroke="#8A5A1C" stroke-width="1.2"` : "") +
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

/** Ruyi cloud scroll path centred on (cx, cy), mirrored horizontally. */
function cloudScroll(cx, cy, scale, flip = 1) {
  return (
    `<g transform="translate(${cx},${cy}) scale(${scale * flip},${scale})">` +
    `<path d="M0,0 C14,-26 44,-30 58,-8 C66,4 60,22 46,24 C34,26 26,16 30,6` +
    ` C33,-1 42,-3 47,2" fill="none" stroke="${STUCCO_LIGHT}" stroke-width="7" stroke-linecap="round"/>` +
    `<path d="M-4,2 C-22,-12 -46,-8 -54,10 C-60,24 -48,36 -34,34 C-24,32 -20,22 -26,14"` +
    ` fill="none" stroke="${STUCCO_LIGHT}" stroke-width="6" stroke-linecap="round"/>` +
    `</g>`
  );
}

/** Subtle weathered lime-stucco cloud/lotus scroll relief panel SVG. */
function stairReliefSvg() {
  const W = 512;
  const H = 768;
  const cx = W / 2;
  const cy = H / 2;
  const petals = Array.from({ length: 8 }, (_, i) => {
    const angle = (i * 360) / 8;
    return (
      `<g transform="translate(${cx},${cy}) rotate(${angle})">` +
      `<path d="M0,-36 C20,-58 22,-104 0,-132 C-22,-104 -20,-58 0,-36 Z"` +
      ` fill="${STUCCO_LIGHT}" stroke="${STUCCO_SHADE}" stroke-width="3"/>` +
      `<path d="M0,-48 C9,-64 10,-94 0,-112 C-10,-94 -9,-64 0,-48 Z"` +
      ` fill="none" stroke="${STUCCO_SHADE}" stroke-width="2" opacity="0.6"/>` +
      `</g>`
    );
  }).join("");
  const innerPetals = Array.from({ length: 8 }, (_, i) => {
    const angle = (i * 360) / 8 + 22.5;
    return (
      `<g transform="translate(${cx},${cy}) rotate(${angle})">` +
      `<path d="M0,-20 C12,-34 13,-62 0,-78 C-13,-62 -12,-34 0,-20 Z"` +
      ` fill="${STUCCO_LIGHT}" stroke="${STUCCO_SHADE}" stroke-width="2"/>` +
      `</g>`
    );
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs>
      <filter id="stucco" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.012 0.02" numOctaves="4" seed="23"/>
        <feColorMatrix type="matrix" values="0 0 0 0 0.86  0 0 0 0 0.84  0 0 0 0 0.79  0 0 0 0.5 0"/>
        <feComposite in2="SourceGraphic" operator="in"/>
      </filter>
      <filter id="patina" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.03 0.045" numOctaves="3" seed="5"/>
        <feColorMatrix type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.44  0 0 0 0 0.38  0 0 0 0.35 0"/>
        <feComposite in2="SourceGraphic" operator="in"/>
      </filter>
    </defs>
    <rect width="${W}" height="${H}" fill="#B9B3A2"/>
    <rect width="${W}" height="${H}" fill="#C4BEAE" filter="url(#stucco)"/>
    <rect width="${W}" height="${H}" fill="#C4BEAE" filter="url(#patina)"/>
    <rect x="20" y="20" width="${W - 40}" height="${H - 40}" fill="none" stroke="${STUCCO_SHADE}" stroke-width="7"/>
    <rect x="36" y="36" width="${W - 72}" height="${H - 72}" fill="none" stroke="${STUCCO_LIGHT}" stroke-width="4"/>
    ${cloudScroll(cx - 118, 150, 1.5, 1)}
    ${cloudScroll(cx + 118, 150, 1.5, -1)}
    ${cloudScroll(cx - 118, H - 150, 1.5, 1)}
    ${cloudScroll(cx + 118, H - 150, 1.5, -1)}
    <circle cx="${cx}" cy="${cy}" r="148" fill="#C7C1B1" stroke="${STUCCO_SHADE}" stroke-width="5"/>
    ${petals}
    ${innerPetals}
    <circle cx="${cx}" cy="${cy}" r="24" fill="${STUCCO_LIGHT}" stroke="${STUCCO_SHADE}" stroke-width="3"/>
    <circle cx="${cx}" cy="${cy}" r="9" fill="${STUCCO_SHADE}" opacity="0.7"/>
  </svg>`;
}

async function svgRgb(svg) {
  return rawRgb(sharp(Buffer.from(svg)));
}

/** Fail when the CJK font is missing (tofu boxes). */
function assertRealGlyphs(label, data, width, boxes) {
  const results = boxes.map((box) => {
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
  });
  results.forEach(({ lit }, i) => {
    const area = (boxes[i].x1 - boxes[i].x0) * (boxes[i].y1 - boxes[i].y0);
    if (lit < area * 0.02 || lit > area * 0.75) {
      throw new Error(`${label}: glyph ${i} inks ${lit}/${area} px; check the CJK font`);
    }
  });
  if (new Set(results.map(({ mask }) => mask)).size !== results.length) {
    throw new Error(`${label}: glyph boxes repeat, the font fell back to tofu boxes`);
  }
}

async function buildPlates() {
  mkdirSync(PLATE_DIR, { recursive: true });
  await sharp(HOA_CHANH_SOURCE)
    .extract(HOA_CHANH_CROP)
    .png()
    .toFile(path.join(PLATE_DIR, "hoa-chanh-band.png"));
  // Rasterised through sharp's SVG renderer so the neural helper reads a PNG.
  await sharp(Buffer.from(stairReliefSvg()))
    .png()
    .toFile(path.join(PLATE_DIR, "stair-relief-plate.png"));
}

function runNeural() {
  const neuralInputs = [
    path.join(PLATE_DIR, "hoa-chanh-band.png"),
    path.join(PLATE_DIR, "stair-relief-plate.png"),
  ];
  const missing = neuralInputs.filter((input) => {
    const stem = path.basename(input, path.extname(input));
    return (
      !existsSync(path.join(NEURAL_DIR, `${stem}.normal.png`)) ||
      !existsSync(path.join(NEURAL_DIR, `${stem}.ao.png`))
    );
  });
  if (missing.length === 0) {
    return;
  }
  if (!existsSync(GPU_PYTHON)) {
    throw new Error(
      `missing neural relief outputs in ${NEURAL_DIR}; set CMC_GPU_PYTHON to the RTX 3090 venv python`,
    );
  }
  mkdirSync(NEURAL_DIR, { recursive: true });
  const script = path.join(ROOT, "scripts", "gpu", "neural-depth-relief.py");
  console.log(`Running RTX 3090 neural relief bake on ${missing.length} plate(s)`);
  execFileSync(
    GPU_PYTHON,
    [
      script,
      "--device",
      "cuda",
      "relief",
      "--input",
      ...missing,
      "--output-dir",
      NEURAL_DIR,
      "--normal-strength",
      "2.6",
      "--smooth-sigma",
      "1.0",
      "--ao-radii",
      "4,12,32",
      "--ao-strength",
      "5.5",
    ],
    { stdio: "inherit" },
  );
}

async function neuralMaps(stem, width, height) {
  const normalFile = path.join(NEURAL_DIR, `${stem}.normal.png`);
  const aoFile = path.join(NEURAL_DIR, `${stem}.ao.png`);
  const normal = await rawRgb(
    sharp(normalFile).resize(width, height, { fit: "fill", kernel: "lanczos3" }),
  );
  const ao = await sharp(aoFile)
    .resize(width, height, { fit: "fill", kernel: "lanczos3" })
    .greyscale()
    .raw()
    .toBuffer();
  return {
    normal: normal.data,
    ao: Float32Array.from(ao, (value) => value / 255),
  };
}

// ── Detail bakers ───────────────────────────────────────────────────────────

/** 4-tile green-glazed hoa chanh lattice band on the pond parapet. */
async function buildHoaChanh() {
  const { width, height } = HOA_CHANH_SIZE;
  const { data } = await rawRgb(
    sharp(path.join(PLATE_DIR, "hoa-chanh-band.png")).resize(width, height, {
      fit: "fill",
      kernel: "lanczos3",
    }),
  );
  const relief = await reliefFromHeight(data, width, height, 3.2);
  const neural = await neuralMaps("hoa-chanh-band", width, height);
  const ao = relief.ao.map(
    (value, i) => (1 - NEURAL_AO_BLEND) * value + NEURAL_AO_BLEND * neural.ao[i],
  );
  const roughness = new Float32Array(width * height);
  const metalness = new Float32Array(width * height).fill(0.04);
  for (let i = 0; i < width * height; i += 1) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];
    // Glossy green ceramic glaze vs. matte lime-plaster border.
    const glaze = smoothstep(8, 30, g - r) * (1 - smoothstep(200, 232, luma(r, g, b)));
    roughness[i] = 0.82 + (0.24 - 0.82) * glaze;
    void b;
  }
  return writeReliefMaps("hoa-chanh", {
    width,
    height,
    albedo: data,
    albedoQuality: 76,
    normal: neural.normal,
    normalQuality: 86,
    ao,
    roughness,
    metalness,
  });
}

/** Two-scale board maps from albedo + white-on-black height renders. */
async function boardMaps(label, albedo, heightRender, boxes) {
  const { width, height } = albedo;
  assertRealGlyphs(label, heightRender.data, width, boxes);
  const relief = await reliefFromHeight(heightRender.data, width, height, 2.4);
  const gilt = Float32Array.from(
    { length: width * height },
    (_, i) => heightRender.data[i * 3] / 255,
  );
  const { lacquer, gold } = BOARD_ROUGHNESS;
  return {
    width,
    height,
    albedo: albedo.data,
    normal: relief.normal,
    ao: relief.ao,
    roughness: relief.fine.map((h) => lacquer + (gold - lacquer) * h),
    metalness: gilt.map((g) => GOLD_METALNESS * g),
  };
}

async function buildHoanhPhi() {
  const boxes = [0, 1, 2].map((i) => ({
    x0: Math.round(1024 * (0.2 + 0.3 * i) - 120),
    x1: Math.round(1024 * (0.2 + 0.3 * i) + 120),
    y0: 64,
    y1: 256,
  }));
  const albedo = await svgRgb(hoanhPhiSvg("albedo"));
  const heightRender = await svgRgb(hoanhPhiSvg("height"));
  const maps = await boardMaps("hoanh-phi", albedo, heightRender, boxes);
  return writeReliefMaps("hoanh-phi", {
    ...maps,
    albedoQuality: 74,
    normalQuality: 88,
  });
}

function stitchColumns(columns, columnWidth, height, channels) {
  const width = columnWidth * columns.length;
  const size = width * height * channels;
  const out = Buffer.isBuffer(columns[0]) ? Buffer.alloc(size) : new Float32Array(size);
  columns.forEach((column, index) => {
    for (let y = 0; y < height; y += 1) {
      const from = y * columnWidth * channels;
      const to = (y * width + index * columnWidth) * channels;
      out.set(column.subarray(from, from + columnWidth * channels), to);
    }
  });
  return out;
}

async function buildCauDoiAtlas() {
  const boxes = Array.from({ length: 7 }, (_, i) => ({
    x0: 20,
    x1: 140,
    y0: 104 + i * 132 + 30 - 80,
    y1: 104 + i * 132 + 30 + 70,
  }));
  const boards = [];
  for (const column of CAU_DOI_ATLAS_COLUMNS) {
    const albedo = await svgRgb(cauDoiSvg(column.text, "albedo"));
    const heightRender = await svgRgb(cauDoiSvg(column.text, "height"));
    boards.push(await boardMaps(`cau-doi-${column.id}`, albedo, heightRender, boxes));
  }
  const { width: columnWidth, height } = boards[0];
  const stitch = (key, channels) =>
    stitchColumns(
      boards.map((board) => board[key]),
      columnWidth,
      height,
      channels,
    );
  const width = columnWidth * boards.length;
  return writeReliefMaps("cau-doi-atlas", {
    width,
    height,
    albedo: stitch("albedo", 3),
    albedoQuality: 74,
    normalQuality: 88,
    normal: stitch("normal", 3),
    ao: stitch("ao", 1),
    roughness: stitch("roughness", 1),
    metalness: stitch("metalness", 1),
  });
}

/** Weathered lime-stucco cloud/lotus scroll cheek panel. */
async function buildStairRelief() {
  const width = 512;
  const height = 768;
  const plate = await svgRgb(stairReliefSvg());
  const relief = await reliefFromHeight(plate.data, width, height, 3.0);
  const neural = await neuralMaps("stair-relief-plate", width, height);
  const ao = relief.ao.map(
    (value, i) => (1 - NEURAL_AO_BLEND) * value + NEURAL_AO_BLEND * neural.ao[i],
  );
  const roughness = relief.fine.map((h) => 0.9 - 0.08 * smoothstep(0.45, 0.85, h));
  const metalness = new Float32Array(width * height);
  return writeReliefMaps("stair-relief", {
    width,
    height,
    albedo: plate.data,
    albedoQuality: 72,
    normal: neural.normal,
    normalQuality: 86,
    ao,
    roughness,
    metalness,
  });
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  console.log(`Building Chùa Một Cột detail plates in ${RELIEF_DIR}`);
  await buildPlates();
  runNeural();
  console.log(`Writing detail maps to ${path.relative(ROOT, OUT_DIR)}`);
  const sizes = [
    ...(await buildHoaChanh()),
    ...(await buildHoanhPhi()),
    ...(await buildCauDoiAtlas()),
    ...(await buildStairRelief()),
  ];
  const total = sizes.reduce((sum, size) => sum + size, 0);
  console.log(`Total ${(total / 1024).toFixed(1)} KB (budget ${BUDGET_BYTES / 1024} KB)`);
  if (total > BUDGET_BYTES) {
    throw new Error(`detail maps total ${total} bytes, over the ${BUDGET_BYTES} byte budget`);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
