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

  it("drops the legacy og-timber.png and og-moc-ban-v4.png cards", () => {
    expect(existsSync(path.join(ROOT, "public/og-timber.png"))).toBe(false);
    expect(existsSync(path.join(ROOT, "public/og-moc-ban-v4.png"))).toBe(false);
  });

  it("ships per-monument 1200x630 OG cards under 250 KB", async () => {
    for (const slug of ["khue-van-cac", "chua-mot-cot"]) {
      const file = path.join(ROOT, `public/og-${slug}.png`);
      expect(existsSync(file), slug).toBe(true);
      const meta = await sharp(file).metadata();
      expect(meta.width, slug).toBe(1200);
      expect(meta.height, slug).toBe(630);
      expect(statSync(file).size, slug).toBeLessThanOrEqual(250 * 1024);
    }
  });

  it("resolves the per-monument og:image and twitter card on monument pages", async () => {
    const { generateMetadata } = await import(
      "../../src/app/monument/[slug]/page"
    );
    const chua = await generateMetadata({
      params: Promise.resolve({ slug: "chua-mot-cot" }),
    });
    expect(chua.title).toBe("One Pillar Pagoda · Mộc Bản");
    expect(chua.openGraph?.images).toEqual([
      {
        url: "/og-chua-mot-cot.png",
        width: 1200,
        height: 630,
        type: "image/png",
        alt: "One Pillar Pagoda — Mộc Bản 3D Atlas of Vietnamese Heritage Architecture",
      },
    ]);
    expect(chua.twitter).toMatchObject({
      card: "summary_large_image",
      images: ["/og-chua-mot-cot.png"],
    });

    const kvc = await generateMetadata({
      params: Promise.resolve({ slug: "khue-van-cac" }),
    });
    expect(kvc.title).toBe("Constellation of Literature Pavilion · Mộc Bản");
    expect(kvc.openGraph?.images).toEqual([
      {
        url: "/og-khue-van-cac.png",
        width: 1200,
        height: 630,
        type: "image/png",
        alt: "Constellation of Literature Pavilion — Mộc Bản 3D Atlas of Vietnamese Heritage Architecture",
      },
    ]);
    expect(kvc.twitter).toMatchObject({
      card: "summary_large_image",
      images: ["/og-khue-van-cac.png"],
    });

    const missing = await generateMetadata({
      params: Promise.resolve({ slug: "does-not-exist" }),
    });
    expect(missing.title).toBe("Mộc Bản");
  });

  it("falls back to the shared card when a monument has no OG card yet", async () => {
    const { generateMetadata } = await import(
      "../../src/app/monument/[slug]/page"
    );
    const meta = await generateMetadata({
      params: Promise.resolve({ slug: "khue-van-cac" }),
    });
    // The shared card stays in public/ as the fallback for future monuments.
    expect(existsSync(path.join(ROOT, "public/og-moc-ban-v6.png"))).toBe(true);
    expect(meta.openGraph?.images).not.toEqual([
      expect.objectContaining({ url: "/og-moc-ban-v6.png" }),
    ]);
  });

  it("uses an SVG icon and drops the default favicon.ico", () => {
    expect(existsSync(path.join(ROOT, "src/app/icon.svg"))).toBe(true);
    expect(existsSync(path.join(ROOT, "src/app/favicon.ico"))).toBe(false);
  });
});
