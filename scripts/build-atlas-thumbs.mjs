/**
 * Build the atlas card thumbnails (480x300 RGBA PNG) from clean studio hero
 * shots.
 *
 * Sources, in priority order:
 *   - `docs/shots/v6.0/<slug>-hero.png` when present (Chùa Một Cột, Tháp Rùa),
 *   - the clean studio hero shot under `docs/shots/` (Khuê Văn Các).
 *
 * Each thumbnail keeps only the monument on a transparent background so the
 * card frame shows through with no visible box. Studio hero captures carry a
 * faint top-right UI overlay; the script paints that band back to the sampled
 * background before keying. Model edges get a soft alpha ramp, and the flat
 * studio ground shadow is re-keyed as a subtle translucent shadow. Re-running
 * the script is idempotent and takes about a second.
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

/** Content detection threshold (RGB Euclidean distance from the background). */
const CONTENT_THRESHOLD = 22;
/** Exterior flood fill: pixels within this distance of the background are paper. */
const BG_TOLERANCE = 20;
/** Soft edge ramp on silhouette pixels: alpha 0 at TOLERANCE, 1 at EDGE_OPAQUE. */
const EDGE_OPAQUE = 110;
/** Pixels within this many px of the exterior get the soft edge ramp. */
const EDGE_BAND = 2;
/** Ground shadow keying: channel-ratio spread allowed for a flat shadow pixel. */
const SHADOW_RATIO_SPREAD = 0.06;
/** Ground shadow keying: luminance ratio range (studio shadow is ~0.5 of paper). */
const SHADOW_RATIO_MIN = 0.42;
const SHADOW_RATIO_MAX = 0.62;
/** How strongly a keyed shadow is kept (1 = as dark as the studio shot). */
const SHADOW_STRENGTH = 0.5;
/** Maximum shadow alpha so the ground shadow stays subtle on the card. */
const SHADOW_MAX_ALPHA = 0.3;
const SHADOW_RGB = { r: 46, g: 36, b: 24 };

/** Top-right UI overlay band of studio hero captures (fractions of the frame). */
const STUDIO_UI_BAND = { left: 0.7, bottom: 0.07 };

function rgbDistance(r, g, b, bg) {
  return Math.hypot(r - bg.r, g - bg.g, b - bg.b);
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(t) {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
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

/** True when a pixel is the background darkened evenly, i.e. a flat shadow. */
function isFlatShadow(r, g, b, bg) {
  const rr = r / bg.r;
  const rg = g / bg.g;
  const rb = b / bg.b;
  const spread = Math.max(rr, rg, rb) - Math.min(rr, rg, rb);
  const ratio = (rr + rg + rb) / 3;
  return (
    spread < SHADOW_RATIO_SPREAD &&
    ratio >= SHADOW_RATIO_MIN &&
    ratio <= SHADOW_RATIO_MAX
  );
}

/**
 * Flood fill from the image border through background and flat-shadow pixels.
 * Returns a mask of exterior pixels (1 = background or ground shadow).
 */
function exteriorMask(data, width, height, bg) {
  const mask = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  const isExterior = (x, y) => {
    const idx = y * width + x;
    if (mask[idx] === 1) {
      return false;
    }
    const i = idx * 3;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const dist = rgbDistance(r, g, b, bg);
    return dist <= BG_TOLERANCE || isFlatShadow(r, g, b, bg);
  };
  const push = (x, y) => {
    if (!isExterior(x, y)) {
      return;
    }
    mask[y * width + x] = 1;
    queue[tail] = y * width + x;
    tail += 1;
  };
  for (let x = 0; x < width; x += 1) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    push(0, y);
    push(width - 1, y);
  }
  while (head < tail) {
    const idx = queue[head];
    head += 1;
    const x = idx % width;
    const y = (idx - x) / width;
    if (x > 0) push(x - 1, y);
    if (x < width - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < height - 1) push(x, y + 1);
  }
  return mask;
}

/** True when any pixel within EDGE_BAND of (x, y) is exterior. */
function nearExterior(mask, width, height, x, y) {
  for (let dy = -EDGE_BAND; dy <= EDGE_BAND; dy += 1) {
    for (let dx = -EDGE_BAND; dx <= EDGE_BAND; dx += 1) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
        continue;
      }
      if (mask[ny * width + nx] === 1) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Key a studio capture to RGBA: exterior background becomes transparent, the
 * exterior flat studio shadow becomes a subtle translucent shadow, and
 * silhouette pixels fade via a soft alpha ramp.
 */
function keyToAlpha(data, width, height, bg) {
  const rgba = Buffer.alloc(width * height * 4);
  const mask = exteriorMask(data, width, height, bg);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = y * width + x;
      const i = idx * 3;
      const p = idx * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      if (mask[idx] === 1) {
        const dist = rgbDistance(r, g, b, bg);
        if (dist <= BG_TOLERANCE || !isFlatShadow(r, g, b, bg)) {
          continue;
        }
        const ratio = (r / bg.r + g / bg.g + b / bg.b) / 3;
        const strength = clamp01((1 - ratio) * SHADOW_STRENGTH);
        rgba[p] = SHADOW_RGB.r;
        rgba[p + 1] = SHADOW_RGB.g;
        rgba[p + 2] = SHADOW_RGB.b;
        rgba[p + 3] = Math.round(Math.min(SHADOW_MAX_ALPHA, strength) * 255);
        continue;
      }
      let alpha = 1;
      if (nearExterior(mask, width, height, x, y)) {
        const dist = rgbDistance(r, g, b, bg);
        alpha = smoothstep((dist - BG_TOLERANCE) / (EDGE_OPAQUE - BG_TOLERANCE));
      }
      rgba[p] = r;
      rgba[p + 1] = g;
      rgba[p + 2] = b;
      rgba[p + 3] = Math.round(alpha * 255);
    }
  }
  return rgba;
}

async function encodeThumb(sharpImage) {
  return sharpImage
    .resize(WIDTH, HEIGHT, {
      fit: "cover",
      position: "centre",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png({ compressionLevel: 9, palette: true, colours: 256, dither: 0 })
    .toBuffer();
}

/** Build a 480x300 transparent thumb from a clean studio hero shot. */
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
  const rgba = keyToAlpha(data, width, height, bg);
  const cropped = await sharp(rgba, {
    raw: { width, height, channels: 4 },
  })
    .extract(crop)
    .png()
    .toBuffer();
  return encodeThumb(sharp(cropped));
}

const SLUGS = [
  {
    slug: "khue-van-cac",
    studioShot: "docs/shots/v5.0/01-kvc-heritage-hero-clean.png",
  },
  { slug: "chua-mot-cot" },
  { slug: "thap-rua" },
];

async function main() {
  await mkdir(THUMB_DIR, { recursive: true });
  for (const entry of SLUGS) {
    const out = path.join(THUMB_DIR, `${entry.slug}.png`);
    const heroShot = path.join(ROOT, entry.slug === "thap-rua" ? "docs/shots/v6.1" : "docs/shots/v6.0", `${entry.slug}-hero.png`);
    let source = null;
    let png = null;
    if (existsSync(heroShot)) {
      source = path.relative(ROOT, heroShot);
      png = await buildFromStudioShot(source);
    } else if (entry.studioShot !== undefined) {
      const studioFile = path.join(ROOT, entry.studioShot);
      if (existsSync(studioFile)) {
        source = entry.studioShot;
        png = await buildFromStudioShot(source);
      }
    }
    if (png === null) {
      console.log(`skip ${entry.slug}: no source shot yet`);
      continue;
    }
    await writeFile(out, png);
    const meta = await sharp(png).metadata();
    console.log(
      `wrote public/thumbs/${entry.slug}.png: ${meta.width}x${meta.height}, ` +
        `${(png.length / 1024).toFixed(1)} KB (from ${source})`,
    );
  }
}

await main();
