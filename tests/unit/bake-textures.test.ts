import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const script = path.join(root, "scripts", "bake-textures.mjs");
const committedDir = path.join(root, "public", "textures");

const sha256 = (buffer: Buffer): string =>
  createHash("sha256").update(buffer).digest("hex");

function runBake(args: string[]) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: root,
    encoding: "utf8",
    timeout: 60_000,
  });
}

async function hashes(dir: string): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const files = (await readdir(dir)).filter((name) => name.endsWith(".webp")).sort();
  for (const file of files) {
    result[file] = sha256(await readFile(path.join(dir, file)));
  }
  return result;
}

async function rawRgb(file: string): Promise<{ data: Buffer; width: number; height: number }> {
  const { data, info } = await sharp(file)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

let tmpRoot: string;
let baselineDir: string;
let baselineHashes: Record<string, string>;

beforeAll(async () => {
  tmpRoot = await mkdtemp(path.join(os.tmpdir(), "timber-bake-"));
  baselineDir = path.join(tmpRoot, "baseline");
  const result = runBake(["--skip-cc0", "--out", baselineDir]);
  if (result.status !== 0) {
    throw new Error(`bake failed: ${result.stdout}\n${result.stderr}`);
  }
  baselineHashes = await hashes(baselineDir);
}, 60_000);

afterAll(async () => {
  await rm(tmpRoot, { recursive: true, force: true });
});

describe("scripts/bake-textures.mjs", () => {
  it("is deterministic, matches the committed procedural WebPs and is seed-sensitive", async () => {
    const names = Object.keys(baselineHashes);
    expect(names.length).toBeGreaterThanOrEqual(18);

    const repeatDir = path.join(tmpRoot, "repeat");
    expect(runBake(["--skip-cc0", "--out", repeatDir]).status).toBe(0);
    const repeatHashes = await hashes(repeatDir);
    expect(Object.keys(repeatHashes)).toEqual(names);

    let matchesCommitted = 0;
    for (const name of names) {
      expect(repeatHashes[name], name).toBe(baselineHashes[name]);
      const committed = path.join(committedDir, name);
      if (sha256(await readFile(committed)) === baselineHashes[name]) {
        matchesCommitted += 1;
      }
    }
    expect(matchesCommitted).toBe(names.length);

    // Changing the seed offset must change the procedural maps.
    const shiftedDir = path.join(tmpRoot, "shifted");
    expect(
      runBake(["--skip-cc0", "--seed-offset", "1", "--out", shiftedDir]).status,
    ).toBe(0);
    const shiftedHashes = await hashes(shiftedDir);
    const changed = names.filter(
      (name) => shiftedHashes[name] !== baselineHashes[name],
    );
    expect(changed.length).toBeGreaterThanOrEqual(10);
  }, 60_000);

  it("rejects non-image source files by magic bytes", async () => {
    const badSources = path.join(tmpRoot, "bad-sources");
    await mkdir(badSources, { recursive: true });
    await writeFile(
      path.join(badSources, "rough_wood_diff_1k.jpg"),
      "this is not an image",
    );
    const out = path.join(tmpRoot, "bad-out");
    const result = runBake(["--sources", badSources, "--out", out]);
    expect(result.status).not.toBe(0);
    expect(`${result.stdout}\n${result.stderr}`).toContain(
      "Refusing non-image source",
    );
  }, 60_000);

  it("keeps the guarded texture properties on the baked procedural maps", async () => {
    const file = (name: string) => path.join(committedDir, name);

    // Brick: mortar is lighter than the brick faces.
    const brick = await rawRgb(file("brick_albedo.webp"));
    const pixel = (img: { data: Buffer; width: number }, x: number, y: number) =>
      img.data[(y * img.width + x) * 3];
    expect(pixel(brick, 0, 0)).toBeGreaterThan(pixel(brick, 64, 32) + 15);

    // Tile: the UV border is darkened relative to the tile centre.
    const tile = await rawRgb(file("tile_albedo.webp"));
    let edge = 0;
    let edgeCount = 0;
    let centre = 0;
    let centreCount = 0;
    for (let y = 0; y < tile.height; y += 1) {
      for (let x = 0; x < tile.width; x += 1) {
        const value = pixel(tile, x, y);
        const distance = Math.min(x, y, tile.width - 1 - x, tile.height - 1 - y);
        if (distance < 3) {
          edge += value;
          edgeCount += 1;
        } else if (distance >= 100 && distance < 150) {
          centre += value;
          centreCount += 1;
        }
      }
    }
    expect(edge / edgeCount).toBeLessThan(centre / centreCount);

    // Moss mask spreads across most of its range.
    const moss = await rawRgb(file("moss_mask.webp"));
    let min = 255;
    let max = 0;
    for (let i = 0; i < moss.width * moss.height; i += 1) {
      const value = moss.data[i * 3];
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    expect(min).toBeLessThan(40);
    expect(max).toBeGreaterThan(210);

    // Roughness maps stay inside their approved ranges (WebP lossy tolerance).
    for (const [name, low, high] of [
      ["tile_rough.webp", 0.8, 0.94],
      ["limwood_rough.webp", 0.68, 0.88],
      ["stone_rough.webp", 0.82, 0.94],
      ["plaster_rough.webp", 0.88, 0.96],
    ] as const) {
      const rough = await rawRgb(file(name));
      let rMin = 255;
      let rMax = 0;
      for (let i = 0; i < rough.width * rough.height; i += 1) {
        const value = rough.data[i * 3];
        rMin = Math.min(rMin, value);
        rMax = Math.max(rMax, value);
      }
      expect(rMin / 255, name).toBeGreaterThanOrEqual(low - 0.015);
      expect(rMax / 255, name).toBeLessThanOrEqual(high + 0.015);
    }

    // Normal maps encode unit-length, forward-facing tangents (lossy WebP).
    for (const name of ["tile_normal.webp", "brick_normal.webp"]) {
      const normal = await rawRgb(file(name));
      for (let i = 0; i < normal.width * normal.height; i += 97) {
        const x = (normal.data[i * 3] / 255) * 2 - 1;
        const y = (normal.data[i * 3 + 1] / 255) * 2 - 1;
        const z = (normal.data[i * 3 + 2] / 255) * 2 - 1;
        expect(Math.hypot(x, y, z), name).toBeGreaterThan(0.4);
        expect(Math.hypot(x, y, z), name).toBeLessThan(1.6);
        expect(z, name).toBeGreaterThan(0.25);
      }
    }

    // Every procedural map is non-flat and opaque.
    for (const name of Object.keys(baselineHashes)) {
      const map = await rawRgb(file(name));
      const seen = new Set<number>();
      for (let i = 0; i < map.data.length && seen.size < 8; i += 3 * 101) {
        seen.add(map.data[i]);
      }
      expect(seen.size, name).toBeGreaterThan(1);
      const meta = await sharp(file(name)).metadata();
      expect(meta.hasAlpha, name).toBe(false);
    }
  });
});
