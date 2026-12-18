/**
 * Build the atlas card thumbnails (480x300 PNG) from clean studio hero shots.
 *
 * Sources, in priority order:
 *   - `docs/shots/v6.0/<slug>-hero.png` when present (`chua-mot-cot-hero.png`
 *     ships in v6.0; `thap-rua-hero.png` is picked up once captured),
 *   - the clean studio hero shots under `docs/shots/` for Khuê Văn Các,
 *   - the legacy `public/thumbs/chua-mot-cot.png`, cleaned in place: its
 *     letterbox stripes are removed, its background is unified to pure
 *     `#EFE6D3` paper, and the 2px top/bottom UI artifacts are cropped out.
 *
 * Studio hero captures carry a faint top-right UI overlay; the script paints
 * that band back to the sampled background before keying so the card shows
 * only the monument on `#EFE6D3` paper. Tháp Rùa is only written once
 * `docs/shots/v6.0/thap-rua-hero.png` exists. Re-running the script is
 * idempotent and takes about a second.
 */
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const sharp = require("../texture-pipeline/node_modules/sharp");

const ROOT = path.resolve(import.meta.dirname, "..");
const THUMB_DIR = path.join(ROOT, "public", "thumbs");

const WIDTH = 480;
const HEIGHT = 300;
const ASPECT = WIDTH / HEIGHT;

const PAPER_RGB = { r: 239, g: 230, b: 211 };

/** Content detection threshold (RGB Euclidean distance from the background). */
const CONTENT_THRESHOLD = 22;
/** Pixels within this distance of paper after recomb are snapped to paper. */
const PAPER_SNAP_DISTANCE = 12;
/** Crop the legacy thumbnail's top/bottom UI artifact rows. */
const LEGACY_ARTIFACT_ROWS = 2;

/** Top-right UI overlay band of studio hero captures (fractions of the frame). */
const STUDIO_UI_BAND = { left: 0.7, bottom: 0.07 };

function rgbDistance(r, g, b, bg) {
  return Math.hypot(r - bg.r, g - bg.g, b - bg.b);
}

function cornerBackground(data, width, height) {
  const sample = (x, y) => {
    const i = (y * width + x) * 3;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const points = [
    sample(2, 2),
    sample(width - 3, 2),
    sample(2, height - 3),
    sample(width - 3, height - 3),
  ];
  const avg = [0, 0, 0];
  for (const p of points) {
    avg[0] += p[0] / points.length;
    avg[1] += p[1] / points.length;
    avg[2] += p[2] / points.length;
  }
  return { r: avg[0], g: avg[1], b: avg[2] };
}

/** Bounding box of pixels that differ from the background. */
function contentBox(data, width, height, bg, threshold = CONTENT_THRESHOLD) {
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 3;
      if (rgbDistance(data[i], data[i + 1], data[i + 2], bg) > threshold) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < x0 || y1 < y0) {
    return { left: 0, top: 0, width, height };
  }
  return { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/** Expand a crop to the 16:10 thumbnail aspect, clamped to the image. */
function fitAspect(crop, width, height, margin) {
  let left = crop.left - margin;
  let top = crop.top - margin;
  let w = crop.width + margin * 2;
  let h = crop.height + margin * 2;
  if (w / h > ASPECT) {
    h = w / ASPECT;
  } else {
    w = h * ASPECT;
  }
  left = crop.left + crop.width / 2 - w / 2;
  top = crop.top + crop.height / 2 - h / 2;
  w = Math.min(w, width);
  h = Math.min(h, height);
  left = Math.max(0, Math.min(left, width - w));
  top = Math.max(0, Math.min(top, height - h));
  return {
    left: Math.round(left),
    top: Math.round(top),
    width: Math.round(w),
    height: Math.round(h),
  };
}

/**
 * Recombine channels so the sampled background maps exactly onto pure
 * `#EFE6D3`, then snap near-paper pixels to paper so no faint banding or
 * studio glow survives.
 */
function unifyBackground(data, bg) {
  const gain = [
    PAPER_RGB.r / bg.r,
    PAPER_RGB.g / bg.g,
    PAPER_RGB.b / bg.b,
  ];
  for (let i = 0; i < data.length; i += 3) {
    const r = Math.min(255, Math.round(data[i] * gain[0]));
    const g = Math.min(255, Math.round(data[i + 1] * gain[1]));
    const b = Math.min(255, Math.round(data[i + 2] * gain[2]));
    const dist = rgbDistance(r, g, b, PAPER_RGB);
    if (dist < PAPER_SNAP_DISTANCE) {
      const t = (PAPER_SNAP_DISTANCE - dist) / PAPER_SNAP_DISTANCE;
      data[i] = Math.round(r + (PAPER_RGB.r - r) * t);
      data[i + 1] = Math.round(g + (PAPER_RGB.g - g) * t);
      data[i + 2] = Math.round(b + (PAPER_RGB.b - b) * t);
    } else {
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
  }
  return data;
}

async function encodeThumb(sharpImage) {
  return sharpImage
    .resize(WIDTH, HEIGHT, { fit: "cover", position: "centre" })
    .png({ compressionLevel: 9, palette: true, colours: 256, dither: 0 })
    .toBuffer();
}

/** Paint the faint top-right UI overlay band of a studio capture to `bg`. */
function cleanStudioUiArtifacts(data, width, height, bg) {
  const x0 = Math.floor(width * STUDIO_UI_BAND.left);
  const y1 = Math.floor(height * STUDIO_UI_BAND.bottom);
  for (let y = 0; y < y1; y += 1) {
    for (let x = x0; x < width; x += 1) {
      const i = (y * width + x) * 3;
      data[i] = Math.round(bg.r);
      data[i + 1] = Math.round(bg.g);
      data[i + 2] = Math.round(bg.b);
    }
  }
}

/** Build a 480x300 thumb from a clean studio hero shot. */
async function buildFromStudioShot(file) {
  const raw = await sharp(path.join(ROOT, file))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = raw.info;
  const data = Buffer.from(raw.data);
  const bg = cornerBackground(data, width, height);
  cleanStudioUiArtifacts(data, width, height, bg);
  const box = contentBox(data, width, height, bg);
  const margin = Math.round(Math.max(box.width, box.height) * 0.05);
  const crop = fitAspect(box, width, height, margin);
  const unified = unifyBackground(data, bg);
  const cropped = await sharp(unified, {
    raw: { width, height, channels: 3 },
  })
    .extract(crop)
    .png()
    .toBuffer();
  return encodeThumb(sharp(cropped));
}

/** True when the legacy thumbnail has already been cleaned. */
function legacyThumbIsClean(data, width, height) {
  const paper = { r: PAPER_RGB.r, g: PAPER_RGB.g, b: PAPER_RGB.b };
  const box = contentBox(data, width, height, paper, 1);
  const sample = (x, y) => {
    const i = (y * width + x) * 3;
    return { r: data[i], g: data[i + 1], b: data[i + 2] };
  };
  const probes = [
    sample(Math.floor(width / 2), 0),
    sample(Math.min(width - 1, box.left + 40), 8),
    sample(Math.max(0, width - 60), 8),
  ];
  return (
    probes.every(
      (p) => rgbDistance(p.r, p.g, p.b, PAPER_RGB) <= 3,
    ) &&
    box.left > 0 &&
    box.left + box.width < width
  );
}

/** Soft edge feather (pixels) that melts the cropped model edges into paper. */
const LEGACY_FEATHER = 22;

/**
 * Clean the legacy `public/thumbs/chua-mot-cot.png` in place: crop out the
 * letterbox bands and the 2px top/bottom UI artifacts, unify the inner studio
 * background to pure paper, feather the cropped left/right/bottom model edges
 * into the paper, and re-centre the result on a 480x300 paper card.
 */
async function cleanLegacyThumb(file) {
  const raw = await sharp(file)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = raw.info;
  const data = Buffer.from(raw.data);
  if (legacyThumbIsClean(data, width, height)) {
    return null;
  }
  const paper = { r: PAPER_RGB.r, g: PAPER_RGB.g, b: PAPER_RGB.b };
  const box = contentBox(data, width, height, paper, 1);
  const innerX = Math.min(width - 1, box.left + 6);
  const innerY = Math.min(height - 1, LEGACY_ARTIFACT_ROWS + 4);
  const i = (innerY * width + innerX) * 3;
  const innerBg = { r: data[i], g: data[i + 1], b: data[i + 2] };
  const unified = unifyBackground(data, innerBg);
  const crop = {
    left: box.left,
    top: LEGACY_ARTIFACT_ROWS,
    width: box.width,
    height: height - LEGACY_ARTIFACT_ROWS * 2,
  };
  const inner = await sharp(unified, {
    raw: { width, height, channels: 3 },
  })
    .extract(crop)
    .raw()
    .toBuffer();
  // Alpha ramp on the three cropped model edges; the top edge is background.
  const rgba = Buffer.alloc(crop.width * crop.height * 4);
  for (let y = 0; y < crop.height; y += 1) {
    for (let x = 0; x < crop.width; x += 1) {
      const src = (y * crop.width + x) * 3;
      const dst = (y * crop.width + x) * 4;
      const edge = Math.min(
        x / LEGACY_FEATHER,
        (crop.width - 1 - x) / LEGACY_FEATHER,
        (crop.height - 1 - y) / LEGACY_FEATHER,
        1,
      );
      const smooth = edge * edge * (3 - 2 * edge);
      rgba[dst] = inner[src];
      rgba[dst + 1] = inner[src + 1];
      rgba[dst + 2] = inner[src + 2];
      rgba[dst + 3] = Math.round(smooth * 255);
    }
  }
  const feathered = await sharp(rgba, {
    raw: { width: crop.width, height: crop.height, channels: 4 },
  })
    .resize(WIDTH, HEIGHT, { fit: "contain", background: { ...PAPER_RGB, alpha: 0 } })
    .png()
    .toBuffer();
  return sharp({
    create: { width: WIDTH, height: HEIGHT, channels: 3, background: PAPER_RGB },
  })
    .composite([{ input: feathered, gravity: "center" }])
    .png({ compressionLevel: 9, palette: true, colours: 256, dither: 0 })
    .toBuffer();
}

const SLUGS = [
  {
    slug: "khue-van-cac",
    studioShot: "docs/shots/v5.0/01-kvc-heritage-hero-clean.png",
  },
  {
    slug: "chua-mot-cot",
    legacyThumb: "public/thumbs/chua-mot-cot.png",
  },
  {
    slug: "thap-rua",
  },
];

async function main() {
  await mkdir(THUMB_DIR, { recursive: true });
  for (const entry of SLUGS) {
    const out = path.join(THUMB_DIR, `${entry.slug}.png`);
    const heroShot = path.join(ROOT, "docs/shots/v6.0", `${entry.slug}-hero.png`);
    let png = null;
    let source = null;
    let alreadyClean = false;
    if (existsSync(heroShot)) {
      png = await buildFromStudioShot(path.relative(ROOT, heroShot));
      source = path.relative(ROOT, heroShot);
    } else if (entry.studioShot !== undefined) {
      const studioFile = path.join(ROOT, entry.studioShot);
      if (existsSync(studioFile)) {
        png = await buildFromStudioShot(entry.studioShot);
        source = entry.studioShot;
      }
    } else if (entry.legacyThumb !== undefined) {
      const legacyFile = path.join(ROOT, entry.legacyThumb);
      if (existsSync(legacyFile)) {
        png = await cleanLegacyThumb(legacyFile);
        if (png === null) {
          alreadyClean = true;
          source = `${entry.legacyThumb} (already clean)`;
        } else {
          source = entry.legacyThumb;
        }
      }
    }
    if (png === null) {
      console.log(
        alreadyClean
          ? `keep ${entry.slug}: ${source}`
          : `skip ${entry.slug}: no source shot yet`,
      );
      continue;
    }
    await writeFile(out, png);
    const meta = await sharp(png).metadata();
    console.log(
      `wrote public/thumbs/${entry.slug}.png: ${meta.width}x${meta.height}, ${(png.length / 1024).toFixed(1)} KB (from ${source})`,
    );
  }
}

await main();
