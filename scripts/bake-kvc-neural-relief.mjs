#!/usr/bin/env node
/**
 * Bake the RTX 3090 neural-depth relief maps of Khuê Văn Các into the Stage 6.5
 * detail WebPs:
 *
 *   - pillar-relief-normal.webp   512x1024 from pillar_relief-neural-normal.png
 *   - gallery-frieze-normal.webp  1024x256 from gallery_frieze-neural-normal.png
 *   - pillar-relief-orm.webp      R channel blended with pillar_relief-neural-ao.png
 *   - gallery-frieze-orm.webp     R channel blended with gallery_frieze-neural-ao.png
 *
 * The neural maps are Depth-Anything-V2-Large depth normals/AO generated on an
 * RTX 3090 (`exp7_neural_depth.py`), which avoids the Sobel noise of an RGB
 * luma height field. They are cropped and resized with the EXACT same bounds
 * and kernel as the albedo in `build-kvc-detail-textures.mjs`:
 *
 *   - pillar relief: left 15%, top 8.5% of the 756x1344 photo -> 512x1024
 *   - gallery frieze: dark-backdrop band rows 245..510 of the 1344x756 photo
 *     (full width) -> 1024x256
 *
 * Normals are encoded at quality 92 with `smartSubsample: false`; ORM stays
 * half-resolution near-lossless RGB WebP with R = 0.5 * analytical contact AO
 * + 0.5 * neural AO.
 *
 * Usage:
 *   KVC_NEURAL_DEPTH_DIR=/path/to/exp7_neural_depth \
 *     node scripts/bake-kvc-neural-relief.mjs
 */
import { existsSync } from "node:fs";
import { readdir, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(ROOT, "texture-pipeline", "package.json"));
const sharp = require("sharp");

const NEURAL_DIR =
  process.env.KVC_NEURAL_DEPTH_DIR ?? "/mnt/e/2026/Timber/outputs/exp7_neural_depth";
const OUT_DIR = path.join(ROOT, "public", "textures", "heritage", "khue-van-cac", "details");
const BUDGET_BYTES = 850 * 1024;

export const NEURAL_NORMAL_QUALITY = 92;
export const NEURAL_AO_BLEND = 0.5;
/** Same crop as buildPillarRelief(): 15% left, 8.5% top of 756x1344. */
export const PILLAR_CROP = { left: 113, top: 114, width: 530, height: 1116 };
/** Same dark-backdrop band as detectBand() on the 1344x756 frieze photo. */
export const FRIEZE_CROP = { left: 0, top: 245, width: 1344, height: 266 };

const TARGETS = [
  {
    name: "pillar-relief",
    normal: "pillar_relief-neural-normal.png",
    ao: "pillar_relief-neural-ao.png",
    crop: PILLAR_CROP,
    width: 512,
    height: 1024,
    ormWidth: 256,
    ormHeight: 512,
  },
  {
    name: "gallery-frieze",
    normal: "gallery_frieze-neural-normal.png",
    ao: "gallery_frieze-neural-ao.png",
    crop: FRIEZE_CROP,
    width: 1024,
    height: 256,
    ormWidth: 512,
    ormHeight: 128,
  },
];

function neuralPath(file) {
  const full = path.join(NEURAL_DIR, file);
  if (!existsSync(full)) {
    throw new Error(
      `missing neural relief map ${full}; set KVC_NEURAL_DEPTH_DIR to the RTX 3090 exp7 output`,
    );
  }
  return full;
}

async function encodeNeuralNormal(target) {
  const source = neuralPath(target.normal);
  const buffer = await sharp(source)
    .extract(target.crop)
    .resize(target.width, target.height, { fit: "fill", kernel: "lanczos3" })
    .removeAlpha()
    .webp({
      quality: NEURAL_NORMAL_QUALITY,
      smartSubsample: false,
      effort: 6,
    })
    .toBuffer();
  const file = path.join(OUT_DIR, `${target.name}-normal.webp`);
  await writeFile(file, buffer);
  return { file, bytes: buffer.length };
}

async function blendNeuralAo(target) {
  const ormFile = path.join(OUT_DIR, `${target.name}-orm.webp`);
  const { data: orm, info } = await sharp(ormFile)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (
    info.width !== target.ormWidth ||
    info.height !== target.ormHeight ||
    info.channels !== 3
  ) {
    throw new Error(
      `${ormFile}: expected ${target.ormWidth}x${target.ormHeight} RGB, got ` +
        `${info.width}x${info.height} ${info.channels}ch`,
    );
  }
  const { data: ao, info: aoInfo } = await sharp(neuralPath(target.ao))
    .extract(target.crop)
    .resize(target.ormWidth, target.ormHeight, { fit: "fill", kernel: "lanczos3" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (
    aoInfo.width !== target.ormWidth ||
    aoInfo.height !== target.ormHeight ||
    aoInfo.channels !== 1
  ) {
    throw new Error(`${target.ao}: expected greyscale ${target.ormWidth}x${target.ormHeight}`);
  }
  for (let i = 0; i < orm.length / 3; i += 1) {
    const analytical = orm[i * 3] / 255;
    const neural = ao[i] / 255;
    orm[i * 3] = Math.round(
      Math.min(1, Math.max(0, (1 - NEURAL_AO_BLEND) * analytical + NEURAL_AO_BLEND * neural)) * 255,
    );
  }
  const buffer = await sharp(orm, { raw: { width: info.width, height: info.height, channels: 3 } })
    .webp({ nearLossless: true, quality: 20, effort: 6 })
    .toBuffer();
  await writeFile(ormFile, buffer);
  return { file: ormFile, bytes: buffer.length };
}

async function main() {
  console.log(`Baking RTX 3090 neural relief maps from ${NEURAL_DIR}`);
  for (const target of TARGETS) {
    const normal = await encodeNeuralNormal(target);
    const orm = await blendNeuralAo(target);
    console.log(
      `  ${target.name}-normal.webp ${(normal.bytes / 1024).toFixed(1)} KB, ` +
        `${target.name}-orm.webp ${(orm.bytes / 1024).toFixed(1)} KB`,
    );
  }
  let total = 0;
  for (const name of await readdir(OUT_DIR)) {
    if (name.endsWith(".webp")) {
      total += (await stat(path.join(OUT_DIR, name))).size;
    }
  }
  console.log(`Total detail maps ${(total / 1024).toFixed(1)} KB (budget ${BUDGET_BYTES / 1024} KB)`);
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
