import { describe, expect, it } from "vitest";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { MAX_TEXTURE_SIZE, TEXTURE_FILES } from "@/geometry/textures";

const root = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const textureDir = path.join(root, "public", "textures");

describe("baked texture assets", () => {
  it("ships every registered map as a WebP no larger than 1024 px", async () => {
    for (const file of Object.values(TEXTURE_FILES)) {
      const full = path.join(textureDir, file);
      const info = await sharp(full).metadata();
      expect(info.format, file).toBe("webp");
      expect(info.width ?? 0, file).toBeGreaterThan(0);
      expect(info.width ?? 0, file).toBeLessThanOrEqual(MAX_TEXTURE_SIZE);
      expect(info.height ?? 0, file).toBeLessThanOrEqual(MAX_TEXTURE_SIZE);
    }
  });

  it("keeps the total texture payload under 2 MB", async () => {
    let total = 0;
    for (const file of Object.values(TEXTURE_FILES)) {
      total += (await stat(path.join(textureDir, file))).size;
    }
    expect(total).toBeLessThan(2 * 1024 * 1024);
  });

  it("documents the CC0 sources in CREDITS.md", async () => {
    const credits = await readFile(path.join(textureDir, "CREDITS.md"), "utf8");
    expect(credits).toContain("CC0");
    expect(credits).toContain("rough_wood");
    expect(credits).toContain("https://polyhaven.com/a/rough_wood");
    expect(credits).toContain("worn_mossy_plasterwall");
    expect(credits).toContain("Rock032");
    expect(credits).toContain("https://ambientcg.com/view?id=Rock032");
  });
});
