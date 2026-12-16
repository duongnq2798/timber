import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { contrastRatio } from "@/lib/theme";

const GIAY = "#EFE6D3";
const MUC = "#3A2213";
const MUC_NHAT = "#6E5646";
const THEN = "#4A2B1A";
const SEN = "#2E4A2B";
const SON = "#8C2B22";

const PAIRS: Array<[string, string, string]> = [
  [MUC, GIAY, "ink on paper"],
  [MUC_NHAT, GIAY, "secondary ink on paper"],
  [GIAY, THEN, "paper on lacquer button"],
  [GIAY, SEN, "paper on lotus-leaf action"],
  [SEN, GIAY, "lotus-leaf text on paper"],
  ["#F3E2D0", SON, "seal ivory on seal red"],
];

describe("Option C token contrast", () => {
  it.each(PAIRS)("%s on %s (%s) reaches WCAG AA", (fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("forbids glassmorphism, drop shadows and the old scrim in globals.css", () => {
    const css = readFileSync(
      path.resolve(process.cwd(), "src/app/globals.css"),
      "utf8",
    );
    expect(css).not.toMatch(/backdrop-filter/);
    expect(css).not.toMatch(/box-shadow/);
    expect(css).toContain("font-synthesis: none");
    expect(css).toContain("--giay: #efe6d3");
    expect(css).toContain("--son: #8c2b22");
  });
});
