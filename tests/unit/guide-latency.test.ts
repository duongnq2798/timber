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

const NONCE = "nonce-abc-123";

describe("parseGuideStream", () => {
  it("returns the whole buffer as text while no trailer has arrived", () => {
    expect(parseGuideStream("Năm 1049 [F01].", NONCE)).toEqual({
      text: "Năm 1049 [F01].",
      timings: { firstTokenMs: null, totalMs: null },
    });
  });

  it("accepts a nonce-framed trailer at the end and reads both timings", () => {
    const raw =
      "Năm 1049 [F01]." + encodeGuideMeta({ firstTokenMs: 420, totalMs: 1210 }, NONCE);

    expect(parseGuideStream(raw, NONCE)).toEqual({
      text: "Năm 1049 [F01].",
      timings: { firstTokenMs: 420, totalMs: 1210 },
    });
  });

  it("rounds fractional milliseconds and rejects invalid values", () => {
    const raw =
      "x" +
      GUIDE_META_MARKER +
      NONCE +
      "\u001e" +
      JSON.stringify({ firstTokenMs: 12.6, totalMs: -1 });
    expect(parseGuideStream(raw, NONCE)).toEqual({
      text: "x",
      timings: { firstTokenMs: 13, totalMs: null },
    });
  });

  it("rejects a trailer framed with a different nonce", () => {
    const raw =
      "answer" + encodeGuideMeta({ firstTokenMs: 1, totalMs: 1 }, "other-nonce");
    const parsed = parseGuideStream(raw, NONCE);
    expect(parsed.timings).toEqual({ firstTokenMs: null, totalMs: null });
    expect(parsed.text).toBe("answer");
  });

  it("rejects a trailer that is not the true end of the stream", () => {
    const raw =
      "answer" +
      encodeGuideMeta({ firstTokenMs: 1, totalMs: 1 }, NONCE) +
      "trailing junk";
    expect(parseGuideStream(raw, NONCE).timings).toEqual({
      firstTokenMs: null,
      totalMs: null,
    });
  });

  it("strips a marker the model echoed inside its answer", () => {
    const spoof = `${GUIDE_META_MARKER}{"firstTokenMs":1,"totalMs":1}`;
    const raw = `real answer ${spoof}`;
    const parsed = parseGuideStream(raw, NONCE);
    expect(parsed.timings).toEqual({ firstTokenMs: null, totalMs: null });
    expect(parsed.text).toBe("real answer ");
    expect(parsed.text).not.toContain("GUIDE_META");
  });

  it("ignores a spoofed marker even when the real trailer follows", () => {
    const spoof = `${GUIDE_META_MARKER}{"firstTokenMs":1,"totalMs":1}`;
    const raw =
      `real answer ${spoof}` +
      encodeGuideMeta({ firstTokenMs: 420, totalMs: 1210 }, NONCE);

    const parsed = parseGuideStream(raw, NONCE);
    expect(parsed.timings).toEqual({ firstTokenMs: 420, totalMs: 1210 });
    expect(parsed.text).toBe("real answer ");
  });

  it("never flashes a marker split across chunks", () => {
    const nonce = NONCE;
    const steps = [
      "Năm 1049 [F01].",
      "Năm 1049 [F01].\n\u001eGUI",
      "Năm 1049 [F01].\n\u001eGUIDE_META\u001e",
      "Năm 1049 [F01].\n\u001eGUIDE_META\u001e{\"firstTokenMs\":1",
      "Năm 1049 [F01].\n\u001eGUIDE_META\u001e{\"firstTokenMs\":1,\"totalMs\":1}",
    ];
    for (const raw of steps) {
      const { text } = parseGuideStream(raw, nonce);
      expect(text).toBe("Năm 1049 [F01].");
      expect(text).not.toContain("\u001e");
      expect(text).not.toContain("GUIDE_META");
    }
  });
});

describe("encodeGuideMeta", () => {
  it("round-trips through parseGuideStream", () => {
    const timings = { firstTokenMs: 50, totalMs: 900 };
    const raw = "answer" + encodeGuideMeta(timings, NONCE);
    expect(parseGuideStream(raw, NONCE).timings).toEqual(timings);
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
