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
  it("declares Open Graph and Twitter card metadata", async () => {
    const { metadata } = await import("../../src/app/layout");
    expect(metadata.openGraph?.images).toEqual([
      {
        url: "/og-timber.png",
        width: 1200,
        height: 630,
        alt: "Timber · Mộc Bản — Chùa Một Cột 3D (Mộc bản & Hoàn thiện)",
      },
    ]);
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      images: ["/og-timber.png"],
    });
  });

  it("ships a 1200x630 og-timber.png under 400 KB", async () => {
    const file = path.join(ROOT, "public/og-timber.png");
    expect(existsSync(file)).toBe(true);
    const meta = await sharp(file).metadata();
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(630);
    expect(statSync(file).size).toBeLessThanOrEqual(400 * 1024);
  });

  it("uses an SVG icon and drops the default favicon.ico", () => {
    expect(existsSync(path.join(ROOT, "src/app/icon.svg"))).toBe(true);
    expect(existsSync(path.join(ROOT, "src/app/favicon.ico"))).toBe(false);
  });
});
