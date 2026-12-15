import { describe, expect, it } from "vitest";
import {
  encodeGuideMeta,
  formatGuideOffline,
  formatGuideTimings,
  GUIDE_META_MARKER,
  GUIDE_MODEL_DISPLAY,
  parseGuideModel,
  parseGuideStream,
} from "@/lib/guide";

describe("parseGuideStream", () => {
  it("returns the whole buffer as text while no marker has arrived", () => {
    expect(parseGuideStream("Năm 1049 [F01].")).toEqual({
      text: "Năm 1049 [F01].",
      timings: { firstTokenMs: null, totalMs: null },
    });
  });

  it("splits off the metadata record and reads both timings", () => {
    const raw =
      "Năm 1049 [F01]." +
      encodeGuideMeta({ firstTokenMs: 420, totalMs: 1210 });

    expect(parseGuideStream(raw)).toEqual({
      text: "Năm 1049 [F01].",
      timings: { firstTokenMs: 420, totalMs: 1210 },
    });
  });

  it("rounds fractional milliseconds and rejects invalid values", () => {
    const raw =
      "x" +
      GUIDE_META_MARKER +
      JSON.stringify({ firstTokenMs: 12.6, totalMs: -1 });
    expect(parseGuideStream(raw)).toEqual({
      text: "x",
      timings: { firstTokenMs: 13, totalMs: null },
    });
  });

  it("keeps the text when the metadata is malformed", () => {
    const raw = "answer" + GUIDE_META_MARKER + "not json";
    expect(parseGuideStream(raw)).toEqual({
      text: "answer",
      timings: { firstTokenMs: null, totalMs: null },
    });
  });
});

describe("encodeGuideMeta", () => {
  it("round-trips through parseGuideStream", () => {
    const timings = { firstTokenMs: 50, totalMs: 900 };
    expect(parseGuideStream(encodeGuideMeta(timings)).timings).toEqual(timings);
  });
});

describe("parseGuideModel", () => {
  const headers = (map: Record<string, string>) => ({
    get: (name: string) => map[name.toLowerCase()] ?? null,
  });

  it("reads the display-safe model header", () => {
    expect(
      parseGuideModel(headers({ "x-guide-model": "Fireworks Nexus" })),
    ).toBe("Fireworks Nexus");
  });

  it("treats a missing or blank header as null", () => {
    expect(parseGuideModel(headers({}))).toBeNull();
    expect(parseGuideModel(headers({ "x-guide-model": "   " }))).toBeNull();
  });
});

describe("formatGuideTimings", () => {
  it("formats Vietnamese with comma decimals", () => {
    expect(
      formatGuideTimings(
        { firstTokenMs: 420, totalMs: 1210 },
        "vi",
        "Fireworks Nexus",
      ),
    ).toBe("Chữ đầu sau 0,42 s · xong trong 1,21 s · Fireworks Nexus");
  });

  it("formats English with dot decimals", () => {
    expect(
      formatGuideTimings(
        { firstTokenMs: 420, totalMs: 1210 },
        "en",
        "Fireworks Nexus",
      ),
    ).toBe("First words in 0.42 s · done in 1.21 s · Fireworks Nexus");
  });

  it("falls back to the display model name", () => {
    expect(
      formatGuideTimings({ firstTokenMs: 50, totalMs: 900 }, "en", null),
    ).toBe(`First words in 0.05 s · done in 0.90 s · ${GUIDE_MODEL_DISPLAY}`);
  });

  it("returns null until both timings are known", () => {
    expect(
      formatGuideTimings({ firstTokenMs: 50, totalMs: null }, "vi"),
    ).toBeNull();
    expect(
      formatGuideTimings({ firstTokenMs: null, totalMs: null }, "vi"),
    ).toBeNull();
  });
});

describe("formatGuideOffline", () => {
  it("localises the offline line", () => {
    expect(formatGuideOffline("vi")).toBe("Trả lời ngoại tuyến");
    expect(formatGuideOffline("en")).toBe("Answered offline");
  });
});
