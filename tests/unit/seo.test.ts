import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => {
  const font = () => ({ variable: "--font-mock" });
  return {
    Be_Vietnam_Pro: font,
    Cormorant_Garamond: font,
    EB_Garamond: font,
  };
});

const ROOT = path.resolve(import.meta.dirname, "../..");

interface MonumentEntry {
  id: string;
  slug: string;
  name: { vi: string; en: string };
}

function readMonuments(): MonumentEntry[] {
  const raw = readFileSync(path.join(ROOT, "data/monuments.json"), "utf8");
  const parsed = JSON.parse(raw) as { monuments: MonumentEntry[] };
  return parsed.monuments;
}

function publicFileFor(url: string): string {
  return path.join(ROOT, "public", url.replace(/^\//, ""));
}

function pngSize(file: string): { width: number; height: number } {
  const header = readFileSync(file).subarray(0, 24);
  expect(header.subarray(1, 4).toString("ascii")).toBe("PNG");
  return {
    width: header.readUInt32BE(16),
    height: header.readUInt32BE(20),
  };
}

const VIETNAMESE_PROSE =
  /\b(Atlat|kể lại|không gian|lớp|Di sản|Kiến trúc|Vật liệu|Hoàn thiện)\b/i;

function expectEnglishCopy(
  text: string | null | undefined,
  label: string,
): void {
  expect(text, label).toBeTruthy();
  expect(text as string, label).toMatch(/[A-Za-z]{3}/);
  expect(text as string, label).not.toMatch(VIETNAMESE_PROSE);
}

function imageUrls(images: unknown): string[] {
  const list = Array.isArray(images) ? images : images === undefined ? [] : [images];
  return list.map((image: unknown) => {
    if (typeof image === "string") return image;
    if (image instanceof URL) return image.toString();
    if (typeof image === "object" && image !== null && "url" in image) {
      const url = (image as { url: string | URL }).url;
      return typeof url === "string" ? url : url.toString();
    }
    return "";
  });
}

function twitterCard(twitter: unknown): string | undefined {
  if (typeof twitter !== "object" || twitter === null) return undefined;
  const card = (twitter as { card?: unknown }).card;
  return typeof card === "string" ? card : undefined;
}

describe("SEO / Open Graph contract", () => {
  it("uses the short Mộc Bản title on the atlas home", async () => {
    const { metadata } = await import("../../src/app/layout");
    expect(metadata.title).toBe("Mộc Bản");
  });

  it("points the home openGraph images at a file that exists in public/", async () => {
    const { metadata } = await import("../../src/app/layout");
    const urls = imageUrls(metadata.openGraph?.images);
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url).toMatch(/^\/.+\.(png|jpg|jpeg|webp)$/i);
      expect(existsSync(publicFileFor(url)), url).toBe(true);
    }
  });

  it("ships the 1200x630 v5 OG card in public/", async () => {
    const { metadata } = await import("../../src/app/layout");
    const urls = imageUrls(metadata.openGraph?.images);
    expect(urls).toContain("/og-moc-ban-v6.png");
    const file = publicFileFor("/og-moc-ban-v6.png");
    expect(existsSync(file)).toBe(true);
    expect(pngSize(file)).toEqual({ width: 1200, height: 630 });
  });

  it("uses clean English social copy on the atlas home", async () => {
    const { metadata } = await import("../../src/app/layout");
    expectEnglishCopy(metadata.description, "description");
    expect(metadata.openGraph?.locale).toBe("en_US");
    const images = metadata.openGraph?.images;
    const alt = Array.isArray(images)
      ? (images[0] as { alt?: string } | undefined)?.alt
      : undefined;
    expectEnglishCopy(alt, "og alt");
  });

  it("returns openGraph images, twitter card and a valid title for every monument", async () => {
    const { generateMetadata } = await import(
      "../../src/app/monument/[slug]/page"
    );
    const monuments = readMonuments();
    expect(monuments.length).toBeGreaterThan(0);
    for (const monument of monuments) {
      const meta = await generateMetadata({
        params: Promise.resolve({ slug: monument.slug }),
      });
      expect(meta.title, monument.slug).toBe(`${monument.name.en} · Mộc Bản`);
      expectEnglishCopy(meta.description, `${monument.slug} description`);
      const urls = imageUrls(meta.openGraph?.images);
      const ownCard = `/og-${monument.slug}.png`;
      const expected = existsSync(publicFileFor(ownCard))
        ? ownCard
        : "/og-moc-ban-v6.png";
      expect(urls, monument.slug).toEqual([expected]);
      for (const url of urls) {
        expect(existsSync(publicFileFor(url)), `${monument.slug}: ${url}`).toBe(
          true,
        );
      }
      expect(twitterCard(meta.twitter), monument.slug).toBe("summary_large_image");
      expect(imageUrls(meta.twitter?.images), monument.slug).toEqual([expected]);
    }
  });

  it("ships a dedicated 1200x630 OG card for Khuê Văn Các and Chùa Một Cột", async () => {
    const { generateMetadata } = await import(
      "../../src/app/monument/[slug]/page"
    );
    for (const slug of ["khue-van-cac", "chua-mot-cot"]) {
      const meta = await generateMetadata({
        params: Promise.resolve({ slug }),
      });
      const urls = imageUrls(meta.openGraph?.images);
      expect(urls, slug).toEqual([`/og-${slug}.png`]);
      const file = publicFileFor(`/og-${slug}.png`);
      expect(existsSync(file), slug).toBe(true);
      expect(pngSize(file), slug).toEqual({ width: 1200, height: 630 });
    }
  });
});
