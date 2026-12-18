import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readImageSize } from "../src/research/image-size.js";
import { reviewPhotos, type VisionClient } from "../src/research/photo-review.js";
import type { PhotoProof } from "../src/research/types.js";
import { findCommonsCategories } from "../src/research/wikidata.js";
import { fetchWikimediaPhotos } from "../src/research/wikimedia.js";

const UA = "TimberTest/1.0";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function urlOf(input: string | URL | Request): URL {
  return new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
}

describe("findCommonsCategories", () => {
  it("returns P373 and the commonswiki sitelink of items whose label equals a name", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = urlOf(input);
      if (url.searchParams.get("action") === "wbsearchentities") {
        return json({
          search: [
            { id: "Q1", label: "Constellation of Literature pavilion" },
            { id: "Q2", label: "Constellation of Literature pavilion in art" },
          ],
        });
      }
      expect(url.searchParams.get("ids")).toBe("Q1");
      return json({
        entities: {
          Q1: {
            claims: {
              P373: [{ mainsnak: { datavalue: { value: "Constellation pavilion (Hanoi)" } } }],
            },
            sitelinks: { commonswiki: { title: "Category:Constellation pavilion (Hanoi)" } },
          },
        },
      });
    });
    const categories = await findCommonsCategories(["Constellation of Literature Pavilion"], {
      userAgent: UA,
      fetchImpl,
    });
    expect(categories).toEqual(["Category:Constellation pavilion (Hanoi)"]);
  });

  it("returns no category when no label matches", async () => {
    const fetchImpl = vi.fn(async () => json({ search: [{ id: "Q9", label: "Other place" }] }));
    expect(await findCommonsCategories(["Khuê Văn Các"], { userAgent: UA, fetchImpl })).toEqual(
      [],
    );
  });

  it("turns a lookup failure into a warning", async () => {
    const warnings: string[] = [];
    const fetchImpl = vi.fn(async () => new Response("down", { status: 500 }));
    const categories = await findCommonsCategories(["Khuê Văn Các"], {
      userAgent: UA,
      fetchImpl,
      onWarning: (message) => warnings.push(message),
    });
    expect(categories).toEqual([]);
    expect(warnings[0]).toMatch(/Commons category lookup failed: .*HTTP 500/);
  });
});

function jpegBytes(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x04, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08,
    height >> 8, height & 0xff, width >> 8, width & 0xff,
    0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ]);
}

describe("readImageSize", () => {
  it("reads JPEG SOF dimensions after an APP segment", () => {
    expect(readImageSize(jpegBytes(1280, 853))).toEqual({ width: 1280, height: 853 });
  });

  it("skips 0xFF fill bytes before a marker", () => {
    const base = jpegBytes(1600, 900);
    const filled = new Uint8Array([...base.slice(0, 8), 0xff, 0xff, ...base.slice(8)]);
    expect(readImageSize(filled)).toEqual({ width: 1600, height: 900 });
  });

  it("reads PNG IHDR dimensions", () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const view = new DataView(png.buffer);
    view.setUint32(16, 3008);
    view.setUint32(20, 2000);
    expect(readImageSize(png)).toEqual({ width: 3008, height: 2000 });
  });

  it("returns undefined for unknown bytes", () => {
    expect(readImageSize(new TextEncoder().encode("not an image"))).toBeUndefined();
  });
});

function commonsPage(
  pageId: number,
  title: string,
  index: number,
  original = { width: 5000, height: 3750 },
): Record<string, unknown> {
  return {
    pageid: pageId,
    index,
    title: `File:${title}`,
    imageinfo: [
      {
        url: `https://upload.wikimedia.org/orig/${pageId}.jpg`,
        thumburl: `https://upload.wikimedia.org/thumb/${pageId}.jpg`,
        thumbwidth: 1280,
        thumbheight: 960,
        width: original.width,
        height: original.height,
        mime: "image/jpeg",
        extmetadata: { LicenseShortName: { value: "CC0" }, Artist: { value: "A" } },
      },
    ],
  };
}

describe("fetchWikimediaPhotos with categories", () => {
  it("rejects a small original that Commons reports at the requested thumb width", async () => {
    const dir2 = await mkdtemp(path.join(os.tmpdir(), "photo-small-"));
    const fetchImpl = vi.fn(async () =>
      json({ query: { pages: { "1": commonsPage(1, "Small.jpg", 1, { width: 640, height: 480 }) } } }),
    );
    const photos = await fetchWikimediaPhotos([], {
      outputDir: dir2,
      minWidthPx: 1024,
      limit: 4,
      fetchImpl,
      downloadImpl: async () => new TextEncoder().encode("undecodable"),
      categories: ["Category:X"],
    });
    expect(photos).toEqual([]);
    await rm(dir2, { recursive: true, force: true });
  });

  it("records the stored size and skips a download narrower than the minimum", async () => {
    const dir2 = await mkdtemp(path.join(os.tmpdir(), "photo-measured-"));
    const warnings: string[] = [];
    const fetchImpl = vi.fn(async () =>
      json({
        query: { pages: { "1": commonsPage(1, "A.jpg", 1), "2": commonsPage(2, "B.jpg", 2) } },
      }),
    );
    const photos = await fetchWikimediaPhotos([], {
      outputDir: dir2,
      minWidthPx: 1024,
      limit: 4,
      fetchImpl,
      downloadImpl: async (url) => (url.includes("/1.jpg") ? jpegBytes(1280, 853) : jpegBytes(960, 1280)),
      categories: ["Category:X"],
      onWarning: (message) => warnings.push(message),
    });
    expect(photos.map((p) => [p.title, p.width, p.height])).toEqual([["A.jpg", 1280, 853]]);
    expect(warnings[0]).toMatch(/960px wide, below 1024px/);
    await rm(dir2, { recursive: true, force: true });
  });

  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "photo-src-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("takes category photos first, records thumbnail size, survives a throttled search", async () => {
    const warnings: string[] = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = urlOf(input);
      if (url.searchParams.get("generator") === "categorymembers") {
        return json({
          query: {
            pages: {
              "1": commonsPage(1, "DSC01.jpg", 1),
              "2": commonsPage(2, "DSC02.jpg", 2),
            },
          },
        });
      }
      return json({ error: { code: "cirrussearch-too-busy-error", info: "too busy" } });
    });
    const photos = await fetchWikimediaPhotos(["Khuê Văn Các"], {
      outputDir: dir,
      minWidthPx: 1024,
      limit: 4,
      fetchImpl,
      downloadImpl: async (url) => new TextEncoder().encode(url),
      categories: ["Category:Khuê Văn Các"],
      relevanceTerms: ["Khuê Văn Các"],
      retryBaseDelayMs: 0,
      onWarning: (message) => warnings.push(message),
    });
    expect(photos.map((photo) => photo.title)).toEqual(["DSC01.jpg", "DSC02.jpg"]);
    expect(photos[0]?.width).toBe(1280);
    expect(photos[0]?.url).toContain("/thumb/");
    expect(warnings.some((w) => w.startsWith("Commons search skipped"))).toBe(true);
  });
});

function photo(id: string, localPath: string): PhotoProof {
  return {
    id,
    title: id,
    url: `https://upload.wikimedia.org/${id}.jpg`,
    localPath,
    angle: "context",
    width: 1280,
    height: 960,
    mimeType: "image/jpeg",
    license: "CC0",
    author: "A",
    sha256: "0".repeat(64),
  };
}

describe("reviewPhotos", () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "photo-review-"));
    await writeFile(path.join(root, "a.jpg"), "a");
    await writeFile(path.join(root, "b.jpg"), "b");
    await writeFile(path.join(root, "c.jpg"), "c");
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("sets VLM angles, drops off-subject photos and keeps photos whose review fails", async () => {
    const replies: Record<string, string> = {
      "YQ==": '{"depictsMonument": true, "angle": "front_elevation", "reason": "straight on"}',
      "Yg==": '{"depictsMonument": false, "angle": "context", "reason": "a painting"}',
    };
    const vision: VisionClient = {
      async describe(_prompt, image) {
        const reply = replies[image.base64];
        if (!reply) throw new Error("vision down");
        return reply;
      },
    };
    const outcome = await reviewPhotos(
      [photo("a", "a.jpg"), photo("b", "b.jpg"), photo("c", "c.jpg")],
      { repoRoot: root, nameVi: "Khuê Văn Các", nameEn: "Constellation", vision },
    );
    expect(outcome.kept.map((p) => [p.id, p.angle])).toEqual([
      ["a", "front_elevation"],
      ["c", "context"],
    ]);
    expect(outcome.dropped.map((d) => [d.photo.id, d.reason])).toEqual([["b", "a painting"]]);
    expect(outcome.warnings[0]).toMatch(/Photo review failed \(c\)/);
    expect(await readdir(root)).toHaveLength(3);
  });

  it("keeps a photo whose file cannot be read, with a warning, and reviews the rest", async () => {
    const vision: VisionClient = {
      describe: async () => '{"depictsMonument": true, "angle": "hero_3_4", "reason": "r"}',
    };
    const outcome = await reviewPhotos([photo("x", "missing.jpg"), photo("a", "a.jpg")], {
      repoRoot: root,
      nameVi: "Khuê Văn Các",
      nameEn: "Constellation",
      vision,
    });
    expect(outcome.kept.map((p) => [p.id, p.angle])).toEqual([
      ["x", "context"],
      ["a", "hero_3_4"],
    ]);
    expect(outcome.warnings[0]).toMatch(/Photo review failed \(x\)/);
  });

  it("asks the vision model with thinking off unless told otherwise", async () => {
    const seen: Array<{ maxTokens?: number; disableThinking?: boolean } | undefined> = [];
    const vision: VisionClient = {
      async describe(_prompt, _image, options) {
        seen.push(options);
        return '{"depictsMonument": true, "angle": "hero_3_4", "reason": "r"}';
      },
    };
    await reviewPhotos([photo("a", "a.jpg")], {
      repoRoot: root,
      nameVi: "Khuê Văn Các",
      nameEn: "Constellation",
      vision,
    });
    expect(seen).toEqual([{}]);
  });

  it("repairs a malformed VLM reply on retry", async () => {
    const replies = ["not json", '{"depictsMonument": true, "angle": "roof_detail", "reason": "r"}'];
    const vision: VisionClient = { describe: async () => replies.shift() ?? "" };
    const outcome = await reviewPhotos([photo("a", "a.jpg")], {
      repoRoot: root,
      nameVi: "Khuê Văn Các",
      nameEn: "Constellation",
      vision,
    });
    expect(outcome.kept[0]?.angle).toBe("roof_detail");
  });
});
