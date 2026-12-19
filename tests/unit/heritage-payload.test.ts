import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");

function walk(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(full));
    } else {
      files.push(full);
    }
  }
  return files;
}

function heritagePayload(monumentId: string): number {
  let total = 0;
  for (const file of walk(path.join(ROOT, "public", "models", monumentId))) {
    if (file.endsWith(".glb")) total += statSync(file).size;
  }
  for (const file of walk(path.join(ROOT, "public", "textures", "heritage", monumentId))) {
    if (file.endsWith(".webp")) total += statSync(file).size;
  }
  return total;
}

const CMC_DETAILS = path.join(
  ROOT,
  "public",
  "textures",
  "heritage",
  "chua-mot-cot",
  "details",
);

async function ormChannels(name: string): Promise<{
  width: number;
  height: number;
  r: [number, number];
  g: [number, number];
  b: [number, number];
}> {
  const { data, info } = await sharp(path.join(CMC_DETAILS, `${name}-orm.webp`))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const r: [number, number] = [255, 0];
  const g: [number, number] = [255, 0];
  const b: [number, number] = [255, 0];
  for (let i = 0; i < info.width * info.height; i += 1) {
    const channels = [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
    [r, g, b].forEach((range, c) => {
      range[0] = Math.min(range[0], channels[c] ?? 0);
      range[1] = Math.max(range[1], channels[c] ?? 0);
    });
  }
  return { width: info.width, height: info.height, r, g, b };
}

describe("heritage payload caps for all three live monuments", () => {
  it("keeps every monument's heritage GLB + WebP payload within 5.0 MB", () => {
    for (const monumentId of ["chua-mot-cot", "khue-van-cac", "thap-rua"]) {
      const total = heritagePayload(monumentId);
      expect(total, monumentId).toBeGreaterThan(500_000);
      expect(total, monumentId).toBeLessThanOrEqual(5_000_000);
    }
  });
});

describe("Chùa Một Cột Stage 6.5 detail PBR maps", () => {
  it("ships albedo, normal and ORM maps for all four details", () => {
    for (const prefix of [
      "hoa-chanh",
      "hoanh-phi",
      "cau-doi-atlas",
      "stair-relief",
    ]) {
      for (const map of ["albedo", "normal", "orm"]) {
        const file = path.join(CMC_DETAILS, `${prefix}-${map}.webp`);
        expect(statSync(file).size, `${prefix}-${map}`).toBeGreaterThan(1_000);
      }
    }
  });

  it("packs glossy green glaze vs matte plaster in the hoa chanh ORM map", async () => {
    const orm = await ormChannels("hoa-chanh");
    // Glaze roughness 0.24 (61) and plaster border 0.82 (209) both present.
    expect(orm.g[0]).toBeLessThan(90);
    expect(orm.g[1]).toBeGreaterThan(180);
    // Ceramic metalness 0.04 (~10/255).
    expect(orm.b[0]).toBeGreaterThanOrEqual(6);
    expect(orm.b[1]).toBeLessThanOrEqual(16);
    expect(orm.r[1]).toBeGreaterThan(200);
  });

  it("packs 0.85 gold metalness and lacquer/gold roughness on the gilded boards", async () => {
    for (const prefix of ["hoanh-phi", "cau-doi-atlas"]) {
      const orm = await ormChannels(prefix);
      expect(orm.b[1], `${prefix} gold metalness`).toBeGreaterThanOrEqual(200);
      expect(orm.b[0], `${prefix} lacquer metalness`).toBeLessThanOrEqual(8);
      // Lacquer 0.45 (115) and gold 0.28 (71).
      expect(orm.g[0], `${prefix} gold roughness`).toBeLessThan(95);
      expect(orm.g[1], `${prefix} lacquer roughness`).toBeGreaterThan(100);
    }
  });

  it("keeps the stair cheek relief dielectric and weathered", async () => {
    const orm = await ormChannels("stair-relief");
    expect(orm.b[1]).toBe(0);
    expect(orm.g[0]).toBeGreaterThan(190);
  });
});
