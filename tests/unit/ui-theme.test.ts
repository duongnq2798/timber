import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/theme";

// The dark "Đêm rằm" dock: text pairs sit on the near-black panel base
// (rgba(12,15,30,0.72) over the night scene), approximated here as #0C0F1E.
const PANEL = "#0C0F1E";
const PAGE = "#0B1230";
const TEXT = "#F1E6D0";
const MUTED = "#A89F8E";
const GOLD = "#D4A24C";

const PAIRS: Array<[string, string, string]> = [
  [TEXT, PANEL, "body text on panel"],
  [MUTED, PANEL, "muted text on panel"],
  [GOLD, PANEL, "gold accent on panel"],
  [TEXT, PAGE, "body text on page"],
  ["#0B1230", GOLD, "ink on gold"],
];

describe("dark UI contrast", () => {
  it.each(PAIRS)("%s on %s (%s) reaches WCAG AA", (fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
});
