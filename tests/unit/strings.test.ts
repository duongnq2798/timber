import { describe, expect, it } from "vitest";
import { STRINGS, t, type StringKey } from "@/lib/i18n/strings";

const ALL_KEYS: StringKey[] = [
  "app.tagline",
  "lang.switch",
  "webgl.unavailable",
  "lighting.dusk",
  "lighting.day",
  "explode.open",
  "explode.close",
  "explode.building",
  "parts.label",
  "info.estimated",
  "info.sources",
  "info.close",
  "timeline.label",
  "timeline.formUndocumented",
  "guide.title",
  "guide.pill",
  "guide.placeholder",
  "guide.ask",
  "guide.offline",
  "guide.notCovered",
  "guide.suggested",
  "guide.badInput",
  "guide.noSource",
  "dock.label",
  "dock.guideTab",
  "panel.collapse",
  "interface.hide",
  "interface.show",
];

const CJK = /[一-鿿]/;

describe("bilingual strings", () => {
  it("defines every StringKey", () => {
    expect(Object.keys(STRINGS).sort()).toEqual([...ALL_KEYS].sort());
  });

  it("has non-empty Vietnamese and English for every key", () => {
    for (const key of ALL_KEYS) {
      expect(STRINGS[key].vi.trim().length).toBeGreaterThan(0);
      expect(STRINGS[key].en.trim().length).toBeGreaterThan(0);
    }
  });

  it("contains no CJK ideographs", () => {
    for (const key of ALL_KEYS) {
      expect(CJK.test(STRINGS[key].vi)).toBe(false);
      expect(CJK.test(STRINGS[key].en)).toBe(false);
    }
  });

  it("t() resolves the requested language", () => {
    expect(t("explode.open", "vi")).toBe(STRINGS["explode.open"].vi);
    expect(t("explode.open", "en")).toBe(STRINGS["explode.open"].en);
  });
});
