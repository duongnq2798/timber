#!/usr/bin/env node
/**
 * Stage 6.5 detail maps for Khuê Văn Các.
 *
 * Builds three WebP maps per textured detail into
 * `public/textures/heritage/khue-van-cac/details/`:
 *   - pillar-relief-{albedo,normal,orm}  512x1024, from the approved relief photo
 *   - gallery-frieze-{albedo,normal,orm} 1024x256, RGBA albedo with pierced holes
 *   - hoanh-phi-{albedo,normal,orm}      1024x320, plaque "閣 文 奎" rendered from SVG
 *   - cau-doi-atlas-{albedo,normal,orm}  1024x1024, the four vertical couplet boards
 *     (left, right, side-left, side-right) as 256 px columns of one atlas
 *
 * Normals are baked at two scales from the height field (1.5 px crisp detail
 * plus 6 px macro convexity) and stored as lossy WebP with sharp YUV
 * (smartSubsample), which keeps the mean vector error 25-30% below plain
 * 4:2:0 at the same quality. ORM packs R = analytical multi-radius contact AO
 * from the height field, G = roughness, B = metalness (0.85 on gilded glyphs
 * and gold filigree, 0 on crimson lacquer and stucco) as half-resolution
 * near-lossless WebP, so the channels never bleed into each other.
 *
 * Calligraphy is typeset with a system serif CJK font (Songti TC); the script
 * fails when the glyphs come out as tofu boxes. Run: node scripts/build-kvc-detail-textures.mjs
 */
import { existsSync } from "node:fs";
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
/**
 * Optional RTX 3090 neural depth relief maps (`exp7_neural_depth.py` outputs,
 * see `bake-kvc-neural-relief.mjs`). When set, the pillar relief and gallery
 * frieze use neural normals (quality 92, no smart subsampling) and blend the
 * neural AO 50/50 into the ORM red channel; otherwise the Sobel height-field
 * fallback is used.
 */
const NEURAL_DIR = process.env.KVC_NEURAL_DEPTH_DIR ?? "";
const NEURAL_NORMAL_QUALITY = 92;
const NEURAL_AO_BLEND = 0.5;

const BUDGET_BYTES = 850 * 1024;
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
/** Two-scale relief normals: crisp 1.5 px detail plus 6 px macro convexity. */
export const NORMAL_FINE_SIGMA = 1.5;
export const NORMAL_MACRO_SIGMA = 6.0;
/** Macro slope weight relative to the fine slope strength. */
const NORMAL_MACRO_WEIGHT = 1.5;
/** Contact AO radii (Gaussian sigma, px) and weights; AO never drops below the floor. */
export const AO_RADII = [
  { sigma: 2, weight: 0.5 },
  { sigma: 6, weight: 0.3 },
  { sigma: 16, weight: 0.2 },
];
const AO_STRENGTH = 2.5;
const AO_FLOOR = 0.35;
/** Metalness of gilded glyphs and gold filigree; lacquer and stucco stay 0. */
export const GOLD_METALNESS = 0.85;
/**
 * ORM maps: half resolution (AO and roughness are low frequency) in the
 * near-lossless RGB codec, level 20. Lossy YUV 4:2:0 would bleed the gilt
 * metalness mask by up to 150/255 at glyph edges; near-lossless keeps every
 * channel within 8/255.
 */
const ORM_NEAR_LOSSLESS = 20;
const ORM_SCALE = 0.5;
/** Normal WebP quality: photo-derived reliefs, and the close-up calligraphy boards. */
const RELIEF_NORMAL_QUALITY = 52;
const BOARD_NORMAL_QUALITY = 65;
/** Couplet atlas: four 256 px columns, left, right, side-left, side-right. */
export const CAU_DOI_ATLAS_ORDER = ["left", "right", "side-left", "side-right"];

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

/** Height field 0..1 from an RGB buffer's luma, Gaussian-blurred by `sigma` px. */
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

/** Gaussian blur of a 0..1 field (16-bit precision through sharp). */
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

/** Sobel slope (dx, dy) of a field at one pixel, edges clamped. */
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

/**
 * OpenGL (+Y up) tangent-space normal map from two height scales: the fine
 * field carries the crisp carving edges, the macro field the broad convexity
 * of each raised motif.
 */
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

/**
 * Analytical contact AO: at each radius, a pixel lower than its blurred
 * neighbourhood sits in a crevice; the weighted depth below the neighbourhood
 * darkens it, floored at AO_FLOOR.
 */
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

/** Two-scale normal map, fine height field and contact AO from an RGB height source. */
async function reliefFromHeight(rgb, width, height, strength) {
  const fine = await heightField(rgb, width, height, NORMAL_FINE_SIGMA);
  const macro = await heightField(rgb, width, height, NORMAL_MACRO_SIGMA);
  return {
    fine,
    normal: twoScaleNormal(fine, macro, width, height, strength),
    ao: await contactAo(fine, width, height),
  };
}

/** Pack AO, roughness and metalness (each 0..1 per pixel) into one RGB buffer. */
function packOrm(ao, roughness, metalness) {
  const out = Buffer.alloc(ao.length * 3);
  for (let i = 0; i < ao.length; i += 1) {
    out[i * 3] = Math.round(clamp(ao[i], 0, 1) * 255);
    out[i * 3 + 1] = Math.round(clamp(roughness[i], 0, 1) * 255);
    out[i * 3 + 2] = Math.round(clamp(metalness[i], 0, 1) * 255);
  }
  return out;
}

async function writeFile(name, pipeline, raw) {
  const file = path.join(OUT_DIR, `${name}.webp`);
  await pipeline.toFile(file);
  const { size } = await stat(file);
  console.log(`  ${name}.webp  ${raw.width}x${raw.height}  ${(size / 1024).toFixed(1)} KB`);
  return size;
}

/** Colour map: lossy WebP (sRGB albedo tolerates YUV). */
async function writeAlbedo(name, buffer, raw, quality) {
  return writeFile(
    name,
    sharp(buffer, { raw }).webp({ quality, effort: 6, alphaQuality: 90 }),
    raw,
  );
}

/** Tangent-space normal map: lossy WebP (sharp RGB->YUV unless neural). */
async function writeNormal(name, buffer, width, height, quality, smartSubsample = true) {
  const raw = { width, height, channels: 3 };
  return writeFile(
    name,
    sharp(buffer, { raw }).webp({ quality, smartSubsample, effort: 6 }),
    raw,
  );
}

/** Packed ORM map at ORM_SCALE, near-lossless RGB WebP. */
async function writeOrm(name, buffer, width, height) {
  const scaled = {
    width: Math.round(width * ORM_SCALE),
    height: Math.round(height * ORM_SCALE),
  };
  return writeFile(
    name,
    sharp(buffer, { raw: { width, height, channels: 3 } })
      .resize(scaled.width, scaled.height, { kernel: "lanczos3" })
      .webp({ nearLossless: true, quality: ORM_NEAR_LOSSLESS, effort: 6 }),
    scaled,
  );
}

/** Write the albedo, two-scale normal and packed ORM maps of one detail. */
async function writeReliefMaps(prefix, maps) {
  const { width, height } = maps;
  return [
    await writeAlbedo(`${prefix}-albedo`, maps.albedo, maps.albedoRaw, maps.albedoQuality),
    await writeNormal(
      `${prefix}-normal`,
      maps.normal,
      width,
      height,
      maps.normalQuality,
      maps.normalSmartSubsample ?? true,
    ),
    await writeOrm(`${prefix}-orm`, packOrm(maps.ao, maps.roughness, maps.metalness), width, height),
  ];
}

/**
 * Optional neural normal + AO for one relief, cropped and resized with the
 * same bounds as the albedo. Returns null when no neural output is configured.
 */
async function neuralRelief(prefix, crop, width, height) {
  if (NEURAL_DIR === "") {
    return null;
  }
  const stem = prefix.replace(/-/g, "_");
  const normalFile = path.join(NEURAL_DIR, `${stem}-neural-normal.png`);
  const aoFile = path.join(NEURAL_DIR, `${stem}-neural-ao.png`);
  if (!existsSync(normalFile) || !existsSync(aoFile)) {
    return null;
  }
  const normal = await rawRgb(
    sharp(normalFile).extract(crop).resize(width, height, { fit: "fill", kernel: "lanczos3" }),
  );
  const ao = await sharp(aoFile)
    .extract(crop)
    .resize(width, height, { fit: "fill", kernel: "lanczos3" })
    .greyscale()
    .raw()
    .toBuffer();
  return { normal: normal.data, ao: Float32Array.from(ao, (value) => value / 255) };
}

/** Blend analytical contact AO with neural AO when available. */
function blendAo(analytical, neural) {
  if (neural === null) {
    return analytical;
  }
  return analytical.map(
    (value, index) => (1 - NEURAL_AO_BLEND) * value + NEURAL_AO_BLEND * neural[index],
  );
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
  const relief = await reliefFromHeight(data, width, height, 4.5);
  const neural = await neuralRelief("pillar-relief", crop, width, height);
  return writeReliefMaps("pillar-relief", {
    width,
    height,
    albedo,
    albedoRaw: { width, height, channels: 3 },
    albedoQuality: 62,
    normalQuality: neural === null ? RELIEF_NORMAL_QUALITY : NEURAL_NORMAL_QUALITY,
    normalSmartSubsample: neural === null,
    normal: neural === null ? relief.normal : neural.normal,
    ao: blendAo(relief.ao, neural === null ? null : neural.ao),
    roughness: relief.fine.map((h) => 0.95 - 0.13 * smoothstep(0.35, 0.8, h)),
    metalness: new Float32Array(width * height),
  });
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

/** 4 gallery friezes: crimson-and-gold pierced band with alpha holes and gilt filigree. */
async function buildGalleryFrieze() {
  const width = 1024;
  const height = 256;
  const source = await rawRgb(sharp(FRIEZE_SOURCE));
  const { top, bottom } = detectBand(source.data, source.width, source.height);
  console.log(`  frieze band rows ${top}..${bottom} of ${source.height}`);
  const bandCrop = { left: 0, top, width: source.width, height: bottom - top + 1 };
  const { data } = await rawRgb(
    sharp(FRIEZE_SOURCE).extract(bandCrop).resize(width, height, { fit: "fill", kernel: "lanczos3" }),
  );
  const albedo = Buffer.alloc(width * height * 4);
  const roughness = new Float32Array(width * height);
  const metalness = new Float32Array(width * height);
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
    metalness[i] = GOLD_METALNESS * gold;
  }
  const relief = await reliefFromHeight(data, width, height, 3.5);
  const neural = await neuralRelief("gallery-frieze", bandCrop, width, height);
  return writeReliefMaps("gallery-frieze", {
    width,
    height,
    albedo,
    albedoRaw: { width, height, channels: 4 },
    albedoQuality: 70,
    normalQuality: neural === null ? RELIEF_NORMAL_QUALITY : NEURAL_NORMAL_QUALITY,
    normalSmartSubsample: neural === null,
    normal: neural === null ? relief.normal : neural.normal,
    ao: blendAo(relief.ao, neural === null ? null : neural.ao),
    roughness,
    metalness,
  });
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
 * the raised gold (glyphs and frame) white on black: it is both the height
 * source of the normal, AO and roughness maps and the gold metalness mask.
 */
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

/** Vertical couplet board SVG, seven glyphs top to bottom. */
function cauDoiSvg(text, mode) {
  const W = 256;
  const H = 1024;
  const albedo = mode === "albedo";
  const gold = albedo ? GOLD : "#ffffff";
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

/** Lacquer and gilt roughness of the calligraphy boards. */
const BOARD_ROUGHNESS = { lacquer: 0.45, gold: 0.28 };

/**
 * Albedo, normal, AO, roughness and metalness of one gold-on-lacquer board.
 * The unblurred white-on-black height render is the gilt mask: metalness
 * GOLD_METALNESS on gold, 0 on lacquer.
 */
async function boardMaps(label, svgFor, boxes) {
  const albedo = await svgRgb(svgFor("albedo"));
  const heightRender = await svgRgb(svgFor("height"));
  const { width, height } = albedo;
  assertRealGlyphs(label, heightRender.data, width, boxes);
  const relief = await reliefFromHeight(heightRender.data, width, height, 2.2);
  const gilt = Float32Array.from({ length: width * height }, (_, i) => heightRender.data[i * 3] / 255);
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
  const maps = await boardMaps("hoanh-phi", hoanhPhiSvg, boxes);
  return writeReliefMaps("hoanh-phi", {
    ...maps,
    albedoRaw: { width: maps.width, height: maps.height, channels: 3 },
    albedoQuality: 74,
    normalQuality: BOARD_NORMAL_QUALITY,
  });
}

/** Place equal-height column images side by side (per-pixel `channels` values). */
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

/**
 * The four couplet boards in one 1024x1024 atlas, one 256 px column each in
 * CAU_DOI_ATLAS_ORDER. Each board is baked on its own so no blur crosses a
 * column seam, then the columns are stitched.
 */
async function buildCauDoiAtlas() {
  const boxes = Array.from({ length: 7 }, (_, i) => ({
    x0: 60,
    x1: 196,
    y0: 100 + i * 132 - 60,
    y1: 100 + i * 132 + 66,
  }));
  const texts = {
    left: CAU_DOI_LEFT,
    right: CAU_DOI_RIGHT,
    "side-left": CAU_DOI_SIDE_LEFT,
    "side-right": CAU_DOI_SIDE_RIGHT,
  };
  const boards = [];
  for (const line of CAU_DOI_ATLAS_ORDER) {
    boards.push(await boardMaps(`cau-doi-${line}`, (m) => cauDoiSvg(texts[line], m), boxes));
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
    albedoRaw: { width, height, channels: 3 },
    albedoQuality: 74,
    normalQuality: BOARD_NORMAL_QUALITY,
    normal: stitch("normal", 3),
    ao: stitch("ao", 1),
    roughness: stitch("roughness", 1),
    metalness: stitch("metalness", 1),
  });
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  console.log(`Writing Khuê Văn Các detail maps to ${path.relative(ROOT, OUT_DIR)}`);
  const sizes = [
    ...(await buildPillarRelief()),
    ...(await buildGalleryFrieze()),
    ...(await buildHoanhPhi()),
    ...(await buildCauDoiAtlas()),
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
