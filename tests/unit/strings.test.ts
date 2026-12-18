import { describe, expect, it } from "vitest";
import { STRINGS, nfc, t, type StringKey } from "@/lib/i18n/strings";

const ALL_KEYS = Object.keys(STRINGS) as StringKey[];
const CJK = /[一-鿿]/;

describe("bilingual strings", () => {
  it("defines non-empty Vietnamese and English for every key", () => {
    for (const key of ALL_KEYS) {
      expect(STRINGS[key].vi.trim().length, `${key} vi`).toBeGreaterThan(0);
      expect(STRINGS[key].en.trim().length, `${key} en`).toBeGreaterThan(0);
    }
  });

  it("contains no CJK ideographs", () => {
    for (const key of ALL_KEYS) {
      expect(CJK.test(STRINGS[key].vi), `${key} vi`).toBe(false);
      expect(CJK.test(STRINGS[key].en), `${key} en`).toBe(false);
    }
  });

  it("uses the Option C labels", () => {
    expect(t("mode.overview", "vi")).toBe("Xem");
    expect(t("mode.build", "vi")).toBe("Dựng");
    expect(t("mode.build", "en")).toBe("Build");
    expect(t("mode.explode", "vi")).toBe("Tách kết cấu");
    expect(t("shading.material", "vi")).toBe("Chất liệu");
    expect(t("shading.provenance", "vi")).toBe("Nguồn dữ liệu");
    expect(t("provenance.sourced", "vi")).toBe("Có nguồn");
    expect(t("provenance.partial", "vi")).toBe("Một phần");
    expect(t("provenance.estimated", "vi")).toBe("Ước lượng");
    expect(t("finish.label", "vi")).toBe("Chất liệu");
    expect(t("finish.label", "en")).toBe("Finish");
    expect(t("finish.wooden", "vi")).toBe("Mộc bản");
    expect(t("finish.wooden", "en")).toBe("Woodblock");
    expect(t("finish.materials", "vi")).toBe("Vật liệu");
    expect(t("finish.materials", "en")).toBe("Materials");
    expect(t("finish.heritage", "vi")).toBe("Hoàn thiện");
    expect(t("finish.heritage", "en")).toBe("Finished");
  });

  it("normalises Vietnamese text to NFC", () => {
    // Decomposed "ê" (e + combining circumflex) becomes the precomposed form.
    expect(nfc("ê")).toBe("ê");
    expect(nfc("Chùa")).toBe("Chùa");
  });

  it("t() resolves the requested language", () => {
    expect(t("mode.build", "vi")).toBe(STRINGS["mode.build"].vi);
    expect(t("mode.build", "en")).toBe(STRINGS["mode.build"].en);
  });
});
