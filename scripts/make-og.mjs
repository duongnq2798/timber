import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "public", "og-timber.png");

const PAPER = "#EFE6D3";
const INK = "#2B251F";
const SEAL = "#8F2D22";
const RULE = "#D8CCB8";
const WOOD = "#C69C6D";
const MUTED = "#5E5346";

const SERIF = "Baskerville, 'Times New Roman', serif";
const SANS = "'Avenir Next', Helvetica, Arial, sans-serif";

const W = 1200;
const H = 630;
const PANEL_W = 542;
const PANEL_H = 350;
const PANEL_Y = 240;
const PANEL_X = [48, 610];

async function cropShot(relPath) {
  const buf = await readFile(path.join(ROOT, relPath));
  return sharp(buf)
    .extract({ left: 160, top: 150, width: 960, height: 598 })
    .resize(PANEL_W, PANEL_H, { fit: "cover" })
    .png()
    .toBuffer();
}

function headerSvg() {
  return `
    <rect x="18" y="18" width="${W - 36}" height="${H - 36}" fill="none"
      stroke="${RULE}" stroke-width="1.5"/>
    <rect x="48" y="38" width="46" height="46" rx="2" fill="${SEAL}"/>
    <text x="71" y="58" text-anchor="middle" font-family=${JSON.stringify(SERIF)}
      font-size="13" fill="#F6EFE2">Mộc</text>
    <text x="71" y="74" text-anchor="middle" font-family=${JSON.stringify(SERIF)}
      font-size="13" fill="#F6EFE2">Bản</text>
    <text x="108" y="68" font-family=${JSON.stringify(SERIF)} font-size="21"
      letter-spacing="0.5" fill="${INK}">Timber · Mộc Bản</text>
    <rect x="878" y="45" width="274" height="32" rx="16" fill="none"
      stroke="${WOOD}" stroke-width="1.2"/>
    <text x="1015" y="66" text-anchor="middle" font-family=${JSON.stringify(SANS)}
      font-size="11" letter-spacing="2" fill="${MUTED}">ONE PILLAR PAGODA · HÀ NỘI</text>
    <text x="48" y="168" font-family=${JSON.stringify(SERIF)} font-size="66"
      letter-spacing="-1" fill="${INK}">Chùa Một Cột <tspan fill="${SEAL}">in 3D.</tspan></text>
    <text x="49" y="208" font-family=${JSON.stringify(SANS)} font-size="16"
      fill="${MUTED}">Source-cited 3D architectural reconstruction — Wooden CAD maquette &amp; Heritage PBR finish.</text>
    <rect x="${PANEL_X[0]}" y="${PANEL_Y}" width="${PANEL_W}" height="${PANEL_H}"
      fill="none" stroke="${RULE}" stroke-width="1.5"/>
    <rect x="${PANEL_X[1]}" y="${PANEL_Y}" width="${PANEL_W}" height="${PANEL_H}"
      fill="none" stroke="${RULE}" stroke-width="1.5"/>
  `;
}

function labelSvg(x, text) {
  const y = PANEL_Y + PANEL_H - 46;
  const width = 104;
  return `
    <rect x="${x + 16}" y="${y}" width="${width}" height="30" rx="2"
      fill="${PAPER}" fill-opacity="0.92" stroke="${WOOD}" stroke-width="1"/>
    <text x="${x + 16 + width / 2}" y="${y + 20}" text-anchor="middle"
      font-family=${JSON.stringify(SANS)} font-size="12" letter-spacing="0.8"
      fill="${INK}">${text}</text>
  `;
}

async function main() {
  const [wooden, heritage] = await Promise.all([
    cropShot("docs/shots/v2.0/01-wooden-maquette.png"),
    cropShot("docs/shots/v2.1/01-heritage-hero.png"),
  ]);
  const overlay = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      ${headerSvg()}
      ${labelSvg(PANEL_X[0], "Mộc bản")}
      ${labelSvg(PANEL_X[1], "Hoàn thiện")}
    </svg>`,
  );
  const png = await sharp({
    create: { width: W, height: H, channels: 3, background: PAPER },
  })
    .composite([
      { input: wooden, left: PANEL_X[0], top: PANEL_Y },
      { input: heritage, left: PANEL_X[1], top: PANEL_Y },
      { input: overlay, left: 0, top: 0 },
    ])
    .png({ compressionLevel: 9, palette: true, quality: 85 })
    .toBuffer();
  await writeFile(OUT, png);
  const meta = await sharp(png).metadata();
  console.log(
    `wrote ${path.relative(ROOT, OUT)}: ${meta.width}x${meta.height}, ${(png.length / 1024).toFixed(1)} KB`,
  );
}

await main();
