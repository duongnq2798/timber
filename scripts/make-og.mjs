import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "public", "og-moc-ban-v4.png");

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
const PANEL_Y = 228;
const PANEL_X = [48, 610];

const SHOTS = [
  {
    file: "docs/shots/v4.0/02-chua-mot-cot-front-clear.png",
    crop: { left: 263, top: 170, width: 975, height: 630 },
    label: "Chùa Một Cột",
  },
  {
    file: "docs/shots/v4.0/04-khue-van-cac-heritage.png",
    crop: { left: 250, top: 160, width: 990, height: 640 },
    label: "Khuê Văn Các",
  },
];

async function cropShot(shot) {
  const buf = await readFile(path.join(ROOT, shot.file));
  return sharp(buf)
    .extract(shot.crop)
    .resize(PANEL_W, PANEL_H, { fit: "cover" })
    .png()
    .toBuffer();
}

function headerSvg() {
  return `
    <rect x="18" y="18" width="${W - 36}" height="${H - 36}" fill="none"
      stroke="${RULE}" stroke-width="1.5"/>
    <rect x="48" y="36" width="46" height="46" rx="2" fill="${SEAL}"/>
    <text x="71" y="56" text-anchor="middle" font-family=${JSON.stringify(SERIF)}
      font-size="13" fill="#F6EFE2">Mộc</text>
    <text x="71" y="72" text-anchor="middle" font-family=${JSON.stringify(SERIF)}
      font-size="13" fill="#F6EFE2">Bản</text>
    <text x="48" y="160" font-family=${JSON.stringify(SERIF)} font-size="64"
      letter-spacing="-1" fill="${INK}">Mộc Bản</text>
    <text x="49" y="198" font-family=${JSON.stringify(SANS)} font-size="17"
      fill="${MUTED}">Atlat 3D Kiến trúc Di sản Việt Nam</text>
    <rect x="${PANEL_X[0]}" y="${PANEL_Y}" width="${PANEL_W}" height="${PANEL_H}"
      fill="none" stroke="${RULE}" stroke-width="1.5"/>
    <rect x="${PANEL_X[1]}" y="${PANEL_Y}" width="${PANEL_W}" height="${PANEL_H}"
      fill="none" stroke="${RULE}" stroke-width="1.5"/>
  `;
}

function labelSvg(x, text) {
  const y = PANEL_Y + PANEL_H - 46;
  const width = 130;
  return `
    <rect x="${x + 16}" y="${y}" width="${width}" height="30" rx="2"
      fill="${PAPER}" fill-opacity="0.92" stroke="${WOOD}" stroke-width="1"/>
    <text x="${x + 16 + width / 2}" y="${y + 20}" text-anchor="middle"
      font-family=${JSON.stringify(SANS)} font-size="12" letter-spacing="0.8"
      fill="${INK}">${text}</text>
  `;
}

async function main() {
  const panels = await Promise.all(SHOTS.map(cropShot));
  const overlay = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      ${headerSvg()}
      ${SHOTS.map((shot, i) => labelSvg(PANEL_X[i], shot.label)).join("\n")}
    </svg>`,
  );
  const png = await sharp({
    create: { width: W, height: H, channels: 3, background: PAPER },
  })
    .composite([
      ...panels.map((input, i) => ({ input, left: PANEL_X[i], top: PANEL_Y })),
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
