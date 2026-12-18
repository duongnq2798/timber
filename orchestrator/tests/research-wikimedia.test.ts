import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  classifyPhotoAngle,
  fetchWikimediaPhotos,
  isAllowedLicense,
  type PhotoDownloader,
} from "../src/research/wikimedia";

interface MockImageInput {
  pageId: number;
  title: string;
  url: string;
  width: number;
  height: number;
  mime: string;
  license: string;
  author?: string;
  description?: string;
}

let tempDir: string;

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), "timber-wikimedia-"));
});

afterEach(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

function commonsResponse(images: MockImageInput[]): Response {
  const pages: Record<string, unknown> = {};
  for (const image of images) {
    pages[String(image.pageId)] = {
      pageid: image.pageId,
      title: `File:${image.title}`,
      imageinfo: [
        {
          url: image.url,
          thumburl: image.url,
          width: image.width,
          height: image.height,
          mime: image.mime,
          extmetadata: {
            LicenseShortName: { value: image.license },
            Artist: { value: image.author ?? "<a href='#'>Unknown Author</a>" },
            ImageDescription: { value: image.description ?? "" },
          },
        },
      ],
    };
  }
  return new Response(JSON.stringify({ query: { pages } }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function imageBytes(label: string): Uint8Array {
  return new TextEncoder().encode(`fake-image-bytes:${label}`);
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

describe("isAllowedLicense", () => {
  it.each([
    "CC0",
    "CC0 1.0",
    "CC BY 4.0",
    "CC BY-SA 4.0",
    "CC BY-SA 3.0",
    "Public domain",
    "PD-old-100",
  ])("allows %s", (license) => {
    expect(isAllowedLicense(license)).toBe(true);
  });

  it.each(["CC BY-NC-SA 4.0", "CC BY-ND 4.0", "CC BY-NC 4.0", "All rights reserved", "", "GFDL"])(
    "rejects %s",
    (license) => {
      expect(isAllowedLicense(license)).toBe(false);
    },
  );
});

describe("classifyPhotoAngle", () => {
  it("classifies roof, material, front, hero and context keywords", () => {
    expect(classifyPhotoAngle("Chua_Mot_Cot_roof_tiles.jpg")).toBe("roof_detail");
    expect(classifyPhotoAngle("wooden_column_detail.jpg")).toBe("material_closeup");
    expect(classifyPhotoAngle("ChuaMotCot_front_facade.jpg")).toBe("front_elevation");
    expect(classifyPhotoAngle("ChuaMotCot_hero_angle.jpg")).toBe("hero_3_4");
    expect(classifyPhotoAngle("ChuaMotCot_aerial_view.jpg")).toBe("context");
  });

  it("matches Vietnamese descriptions with diacritics", () => {
    expect(classifyPhotoAngle("IMG_01.jpg", "Mái ngói cong")).toBe("roof_detail");
    expect(classifyPhotoAngle("IMG_02.jpg", "Cột gỗ chạm khắc")).toBe("material_closeup");
  });

  it("defaults to context when nothing matches", () => {
    expect(classifyPhotoAngle("IMG_9999.jpg")).toBe("context");
  });
});

describe("fetchWikimediaPhotos", () => {
  it("filters by width, license and mime, downloads and hashes accepted photos", async () => {
    const fetchImpl = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) =>
      commonsResponse([
        {
          pageId: 1,
          title: "ChuaMotCot_front_facade.jpg",
          url: "https://upload.wikimedia.org/a.jpg",
          width: 1600,
          height: 1200,
          mime: "image/jpeg",
          license: "CC BY-SA 4.0",
          author: "<a href='#'>Photographer A</a>",
        },
        {
          pageId: 2,
          title: "ChuaMotCot_small.jpg",
          url: "https://upload.wikimedia.org/small.jpg",
          width: 800,
          height: 600,
          mime: "image/jpeg",
          license: "CC0",
        },
        {
          pageId: 3,
          title: "ChuaMotCot_nc.jpg",
          url: "https://upload.wikimedia.org/nc.jpg",
          width: 1600,
          height: 1200,
          mime: "image/jpeg",
          license: "CC BY-NC-SA 4.0",
        },
        {
          pageId: 4,
          title: "ChuaMotCot_roof_detail.png",
          url: "https://upload.wikimedia.org/roof.png",
          width: 2048,
          height: 1536,
          mime: "image/png",
          license: "CC0",
        },
        {
          pageId: 5,
          title: "ChuaMotCot_anim.gif",
          url: "https://upload.wikimedia.org/anim.gif",
          width: 1600,
          height: 1200,
          mime: "image/gif",
          license: "CC0",
        },
      ]),
    );
    const downloadImpl = vi.fn<PhotoDownloader>(async (url: string) =>
      imageBytes(url.split("/").pop() ?? "x"),
    );

    const photos = await fetchWikimediaPhotos(["Chùa Một Cột"], {
      outputDir: tempDir,
      minWidthPx: 1024,
      limit: 10,
      fetchImpl,
      downloadImpl,
    });

    expect(photos).toHaveLength(2);
    expect(downloadImpl).toHaveBeenCalledTimes(2);
    const [first, second] = photos;
    expect(first?.title).toBe("ChuaMotCot_front_facade.jpg");
    expect(first?.angle).toBe("front_elevation");
    expect(first?.license).toBe("CC BY-SA 4.0");
    expect(first?.author).toBe("Photographer A");
    expect(first?.width).toBe(1600);
    expect(first?.mimeType).toBe("image/jpeg");
    const firstBytes = imageBytes("a.jpg");
    expect(first?.sha256).toBe(sha256Hex(firstBytes));
    expect(first?.localPath.endsWith(".jpg")).toBe(true);
    expect(existsSync(first?.localPath ?? "")).toBe(true);
    expect(readFileSync(first?.localPath ?? "")).toEqual(Buffer.from(firstBytes));
    expect(second?.angle).toBe("roof_detail");
    expect(second?.localPath.endsWith(".png")).toBe(true);

    const requestUrl = String(fetchImpl.mock.calls[0]?.[0]);
    expect(requestUrl).toContain("commons.wikimedia.org/w/api.php");
    expect(requestUrl).toContain("gsrnamespace=6");
    expect(requestUrl).toContain("prop=imageinfo");
    expect(requestUrl).toContain("iiprop=url%7Csize%7Cmime%7Cextmetadata");
  });

  it("dedupes photos across queries and respects the limit", async () => {
    const fetchImpl = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) =>
      commonsResponse([
        {
          pageId: 10,
          title: "ChuaMotCot_hero.jpg",
          url: "https://upload.wikimedia.org/hero.jpg",
          width: 1600,
          height: 1200,
          mime: "image/jpeg",
          license: "CC0",
        },
        {
          pageId: 11,
          title: "ChuaMotCot_roof.jpg",
          url: "https://upload.wikimedia.org/roof.jpg",
          width: 1600,
          height: 1200,
          mime: "image/jpeg",
          license: "CC BY 4.0",
        },
      ]),
    );
    const downloadImpl: PhotoDownloader = async () => imageBytes("dup");

    const photos = await fetchWikimediaPhotos(["query one", "query two"], {
      outputDir: tempDir,
      minWidthPx: 1024,
      limit: 2,
      fetchImpl,
      downloadImpl,
    });

    expect(photos).toHaveLength(2);
    expect(new Set(photos.map((photo) => photo.title)).size).toBe(2);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("skips a failed download with a warning and keeps the rest", async () => {
    const fetchImpl = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) =>
      commonsResponse([
        {
          pageId: 20,
          title: "broken.jpg",
          url: "https://upload.wikimedia.org/broken.jpg",
          width: 1600,
          height: 1200,
          mime: "image/jpeg",
          license: "CC0",
        },
        {
          pageId: 21,
          title: "ok.jpg",
          url: "https://upload.wikimedia.org/ok.jpg",
          width: 1600,
          height: 1200,
          mime: "image/jpeg",
          license: "CC0",
        },
      ]),
    );
    const downloadImpl: PhotoDownloader = async (url) => {
      if (url.includes("broken")) throw new Error("HTTP 404 downloading broken.jpg");
      return imageBytes("ok");
    };
    const warnings: string[] = [];

    const photos = await fetchWikimediaPhotos(["query"], {
      outputDir: tempDir,
      minWidthPx: 1024,
      limit: 5,
      fetchImpl,
      downloadImpl,
      onWarning: (message) => warnings.push(message),
    });

    expect(photos).toHaveLength(1);
    expect(photos[0]?.title).toBe("ok.jpg");
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("broken.jpg");
  });

  it("throws when the Commons API fails with a non-retryable status", async () => {
    const fetchImpl = vi.fn(async () => new Response("boom", { status: 500 }));
    await expect(
      fetchWikimediaPhotos(["query"], {
        outputDir: tempDir,
        minWidthPx: 1024,
        limit: 5,
        fetchImpl,
        downloadImpl: async () => imageBytes("x"),
      }),
    ).rejects.toThrow(/Wikimedia Commons API request failed: HTTP 500/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("retries a throttled Commons API and gives up after the last attempt", async () => {
    const fetchImpl = vi.fn(async () => new Response("busy", { status: 503 }));
    await expect(
      fetchWikimediaPhotos(["query"], {
        outputDir: tempDir,
        minWidthPx: 1024,
        limit: 5,
        fetchImpl,
        downloadImpl: async () => imageBytes("x"),
        retryBaseDelayMs: 0,
      }),
    ).rejects.toThrow(/Wikimedia Commons API still throttled after 4 attempts \(HTTP 503\)/);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it("returns an empty list for limit 0 without calling fetch", async () => {
    const fetchImpl = vi.fn(async () => commonsResponse([]));
    const photos = await fetchWikimediaPhotos(["query"], {
      outputDir: tempDir,
      minWidthPx: 1024,
      limit: 0,
      fetchImpl,
    });
    expect(photos).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("validates required options", async () => {
    await expect(
      fetchWikimediaPhotos(["q"], { outputDir: "", minWidthPx: 1024, limit: 1 }),
    ).rejects.toThrow(/outputDir is required/);
    await expect(
      fetchWikimediaPhotos(["q"], { outputDir: tempDir, minWidthPx: 0, limit: 1 }),
    ).rejects.toThrow(/minWidthPx/);
    await expect(
      fetchWikimediaPhotos(["q"], { outputDir: tempDir, minWidthPx: 1024, limit: -1 }),
    ).rejects.toThrow(/limit/);
  });
});
