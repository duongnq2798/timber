import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadSharp } from "../src/detail/pbr-baker.js";
import {
  FOLIAGE_OCCLUSION_WARN_PCT,
  QUALITY_OCTANTS,
  SHARPNESS_LAP_VAR_THRESHOLD,
  analyzePixels,
  classifyPhotoOctant,
  rgbToHsv,
  screenStage0Photos,
  type PhotoQualityScreenReport,
} from "../src/research/quality-screen.js";
import type { PhotoAngle, PhotoProof } from "../src/research/types.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const KVC_MANIFEST = path.join(
  REPO_ROOT,
  "texture-pipeline",
  "SOURCES",
  "khue-van-cac",
  "ref-photos",
  "MANIFEST.json",
);

function solidRgb(width: number, height: number, r: number, g: number, b: number): Buffer {
  const buffer = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i += 1) {
    const offset = i * 3;
    buffer[offset] = r;
    buffer[offset + 1] = g;
    buffer[offset + 2] = b;
  }
  return buffer;
}

function checkerRgb(width: number, height: number, dark = 20, light = 235): Buffer {
  const buffer = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = (x + y) % 2 === 0 ? dark : light;
      const offset = (y * width + x) * 3;
      buffer[offset] = value;
      buffer[offset + 1] = value;
      buffer[offset + 2] = value;
    }
  }
  return buffer;
}

async function pngFromRgb(rgb: Buffer, width: number, height: number): Promise<Buffer> {
  const sharp = loadSharp();
  return sharp(rgb, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
}

function photoProof(id: string, localPath: string, angle: PhotoAngle, title = id): PhotoProof {
  return {
    id,
    title,
    url: `https://example.test/${id}.png`,
    localPath,
    angle,
    width: 64,
    height: 64,
    mimeType: "image/png",
    license: "CC0",
    author: "test",
    sha256: "0".repeat(64),
  };
}

describe("analyzePixels", () => {
  it("scores a sharp checkerboard well above the Laplacian threshold", () => {
    const result = analyzePixels(checkerRgb(64, 64), 64, 64);
    expect(result.sharpPass).toBe(true);
    expect(result.lapVar).toBeGreaterThan(SHARPNESS_LAP_VAR_THRESHOLD);
  });

  it("scores a flat grey image as blurry with zero foliage", () => {
    const result = analyzePixels(solidRgb(64, 64, 128, 128, 128), 64, 64);
    expect(result.sharpPass).toBe(false);
    expect(result.lapVar).toBe(0);
    expect(result.foliagePct).toBe(0);
  });

  it("flags foliage-heavy green frames", () => {
    const result = analyzePixels(solidRgb(64, 64, 60, 150, 45), 64, 64);
    expect(result.foliagePct).toBe(100);
    expect(result.foliagePct).toBeGreaterThan(FOLIAGE_OCCLUSION_WARN_PCT);
  });

  it("separates sky blue from warm architectural tones", () => {
    const sky = analyzePixels(solidRgb(64, 64, 120, 170, 230), 64, 64);
    expect(sky.skyPct).toBe(100);
    expect(sky.foliagePct).toBe(0);
    const arch = analyzePixels(solidRgb(64, 64, 200, 180, 150), 64, 64);
    expect(arch.architecturalPct).toBe(100);
    expect(arch.skyPct).toBe(0);
  });

  it("converts RGB to HSV hue in degrees", () => {
    expect(rgbToHsv(255, 0, 0)).toEqual({ h: 0, s: 1, v: 1 });
    expect(rgbToHsv(0, 255, 0)).toEqual({ h: 120, s: 1, v: 1 });
    expect(rgbToHsv(0, 0, 255)).toEqual({ h: 240, s: 1, v: 1 });
    expect(rgbToHsv(255, 255, 255)).toEqual({ h: 0, s: 0, v: 1 });
  });
});

describe("classifyPhotoOctant", () => {
  it("maps the five Stage 0 angles onto the five octants", () => {
    expect(classifyPhotoOctant({ angle: "front_elevation", title: "a", id: "a" })).toBe(
      "front_elevation",
    );
    expect(classifyPhotoOctant({ angle: "hero_3_4", title: "a", id: "a" })).toBe("hero_3_4");
    expect(classifyPhotoOctant({ angle: "roof_detail", title: "a", id: "a" })).toBe(
      "closeup_detail",
    );
    expect(classifyPhotoOctant({ angle: "material_closeup", title: "a", id: "a" })).toBe(
      "closeup_detail",
    );
    expect(classifyPhotoOctant({ angle: "context", title: "a", id: "a" })).toBe("context");
  });

  it("detects side or back views from the title", () => {
    expect(
      classifyPhotoOctant({ angle: "hero_3_4", title: "Pagoda rear view", id: "x" }),
    ).toBe("side_or_back");
    expect(
      classifyPhotoOctant({ angle: "hero_3_4", title: "Mặt bên chùa", id: "x" }),
    ).toBe("side_or_back");
  });
});

describe("screenStage0Photos", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), "quality-screen-"));
  });

  afterEach(async () => {
    await rm(tmpDir, { recursive: true, force: true });
  });

  async function writePng(name: string, rgb: Buffer, size = 64): Promise<string> {
    const buffer = await pngFromRgb(rgb, size, size);
    const file = path.join(tmpDir, name);
    await writeFile(file, buffer);
    return file;
  }

  it("flags blurry and foliage-heavy photos with structured warnings", async () => {
    const sharpFile = await writePng("sharp.png", checkerRgb(64, 64));
    const blurryFile = await writePng("blurry.png", solidRgb(64, 64, 128, 128, 128));
    const foliageFile = await writePng("foliage.png", solidRgb(64, 64, 60, 150, 45));

    const report = await screenStage0Photos({
      monument: "synthetic",
      photos: [
        photoProof("sharp", sharpFile, "hero_3_4"),
        photoProof("blurry", blurryFile, "hero_3_4"),
        photoProof("foliage", foliageFile, "context"),
      ],
    });

    expect(report.ok).toBe(false);
    const sharp = report.photos.find((photo) => photo.id === "sharp")!;
    expect(sharp.metrics.sharpPass).toBe(true);
    expect(sharp.warnings).toEqual([]);
    expect(sharp.recommendedAction).toBe("keep");

    const blurry = report.photos.find((photo) => photo.id === "blurry")!;
    expect(blurry.metrics.sharpPass).toBe(false);
    expect(blurry.warnings.join(" ")).toMatch(/low sharpness/u);
    // Same octant as a sharp photo, so the blurry one is a drop candidate.
    expect(blurry.soleInOctant).toBe(false);
    expect(blurry.recommendedAction).toBe("drop");

    const foliage = report.photos.find((photo) => photo.id === "foliage")!;
    expect(foliage.metrics.foliagePct).toBe(100);
    expect(foliage.warnings.join(" ")).toMatch(/heavy foliage occlusion/u);
    // Sole view of `context`: quota-aware policy keeps it despite the warning.
    expect(foliage.soleInOctant).toBe(true);
    expect(foliage.recommendedAction).toBe("keep");
    expect(foliage.warnings.join(" ")).toMatch(/sole view of octant "context"/u);
    expect(report.warnings.some((warning) => warning.includes('sparse octant "context"'))).toBe(
      true,
    );
  });

  it("reports missing octants and validates the report schema", async () => {
    const sharpFile = await writePng("sharp.png", checkerRgb(64, 64));
    const report = await screenStage0Photos({
      monument: "synthetic",
      photos: [photoProof("only", sharpFile, "front_elevation")],
    });
    expect(report.octantCounts.front_elevation).toBe(1);
    expect(report.missingOctants).toEqual(
      QUALITY_OCTANTS.filter((octant) => octant !== "front_elevation"),
    );
    expect(report.ok).toBe(false);
    expect(report.warnings).toContain('missing octant "hero_3_4": 0 photos');
  });

  it("screens the real khue-van-cac MANIFEST and catches coverage gaps and foliage", async () => {
    const report: PhotoQualityScreenReport = await screenStage0Photos({
      manifestPath: KVC_MANIFEST,
      repoRoot: REPO_ROOT,
    });
    expect(report.monument).toBe("khue-van-cac");
    expect(report.photos).toHaveLength(9);
    expect(report.octantCounts).toEqual({
      front_elevation: 1,
      hero_3_4: 6,
      side_or_back: 0,
      closeup_detail: 0,
      context: 2,
    });
    expect(report.missingOctants).toEqual(["side_or_back", "closeup_detail"]);
    expect(report.warnings).toContain('missing octant "side_or_back": 0 photos');
    expect(report.warnings).toContain('missing octant "closeup_detail": 0 photos');
    expect(report.ok).toBe(false);

    // The two courtyard context shots are heavily occluded by foliage.
    const flagged = report.photos.filter((photo) => photo.warnings.length > 0);
    expect(flagged.map((photo) => photo.id).sort()).toEqual([
      "constellation-of-literature-pavilion-temple-of-literature-ha-4902991f",
      "hanoi-temple-of-literature-jpg-261ff3ab",
    ]);
    for (const photo of flagged) {
      expect(photo.octant).toBe("context");
      expect(photo.metrics.foliagePct).toBeGreaterThan(FOLIAGE_OCCLUSION_WARN_PCT);
      expect(photo.recommendedAction).toBe("drop");
    }
    // The sole front elevation stays protected even if flagged; here it is sharp.
    const front = report.photos.find((photo) => photo.octant === "front_elevation")!;
    expect(front.soleInOctant).toBe(true);
    expect(front.recommendedAction).toBe("keep");
    expect(report.warnings).toContain(
      'sparse octant "front_elevation": only 1 photo; do not drop the last view',
    );
    // Every photo passes the Laplacian sharpness gate.
    expect(report.photos.every((photo) => photo.metrics.sharpPass)).toBe(true);
  });
});
