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
      expect(meta.title, monument.slug).toBe(`${monument.name.vi} · Mộc Bản`);
      const urls = imageUrls(meta.openGraph?.images);
      expect(urls.length, monument.slug).toBeGreaterThan(0);
      for (const url of urls) {
        expect(existsSync(publicFileFor(url)), `${monument.slug}: ${url}`).toBe(
          true,
        );
      }
      expect(twitterCard(meta.twitter), monument.slug).toBe("summary_large_image");
      expect(imageUrls(meta.twitter?.images).length, monument.slug).toBeGreaterThan(0);
    }
  });
});
