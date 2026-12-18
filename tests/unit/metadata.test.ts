import { existsSync, statSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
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

describe("site metadata and social assets", () => {
  it("uses the short Mộc Bản tab title", async () => {
    const { metadata } = await import("../../src/app/layout");
    expect(metadata.title).toBe("Mộc Bản");
    expect(metadata.description).toBe(
      "Interactive 3D atlas of Vietnamese heritage architecture — source-cited reconstructions across Woodblock, Materials, and Finished craft stages.",
    );
  });

  it("declares Open Graph and Twitter card metadata", async () => {
    const { metadata } = await import("../../src/app/layout");
    expect(metadata.openGraph).toMatchObject({ siteName: "Mộc Bản" });
    expect(metadata.openGraph?.images).toEqual([
      {
        url: "/og-moc-ban-v6.png",
        width: 1200,
        height: 630,
        type: "image/png",
        alt: "Mộc Bản — 3D Atlas of Vietnamese Heritage Architecture",
      },
    ]);
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      images: ["/og-moc-ban-v6.png"],
    });
  });

  it("ships a 1200x630 og-moc-ban-v6.png under 250 KB", async () => {
    const file = path.join(ROOT, "public/og-moc-ban-v6.png");
    expect(existsSync(file)).toBe(true);
    const meta = await sharp(file).metadata();
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(630);
    expect(statSync(file).size).toBeLessThanOrEqual(250 * 1024);
  });

  it("keeps the legacy og-timber.png for old links", () => {
    expect(existsSync(path.join(ROOT, "public/og-timber.png"))).toBe(true);
  });

  it("keeps og:image and twitter card on monument pages", async () => {
    const { generateMetadata } = await import(
      "../../src/app/monument/[slug]/page"
    );
    const meta = await generateMetadata({
      params: Promise.resolve({ slug: "chua-mot-cot" }),
    });
    expect(meta.title).toBe("One Pillar Pagoda · Mộc Bản");
    expect(meta.openGraph?.images).toEqual([
      {
        url: "/og-moc-ban-v6.png",
        width: 1200,
        height: 630,
        type: "image/png",
        alt: "Mộc Bản — 3D Atlas of Vietnamese Heritage Architecture",
      },
    ]);
    expect(meta.twitter).toMatchObject({
      card: "summary_large_image",
      images: ["/og-moc-ban-v6.png"],
    });

    const missing = await generateMetadata({
      params: Promise.resolve({ slug: "does-not-exist" }),
    });
    expect(missing.title).toBe("Mộc Bản");
  });

  it("uses an SVG icon and drops the default favicon.ico", () => {
    expect(existsSync(path.join(ROOT, "src/app/icon.svg"))).toBe(true);
    expect(existsSync(path.join(ROOT, "src/app/favicon.ico"))).toBe(false);
  });
});
