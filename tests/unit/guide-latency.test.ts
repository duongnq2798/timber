import { describe, expect, it } from "vitest";
import {
  GUIDE_MODEL_DISPLAY,
  formatGuideLatency,
  formatGuideOffline,
  parseGuideLatency,
} from "@/lib/guide";

function headers(map: Record<string, string>): {
  get(name: string): string | null;
} {
  return {
    get: (name) => map[name.toLowerCase()] ?? null,
  };
}

describe("parseGuideLatency", () => {
  it("reads the latency and model headers", () => {
    expect(
      parseGuideLatency(
        headers({
          "x-guide-latency-ms": "620",
          "x-guide-model": "Fireworks Nexus",
        }),
      ),
    ).toEqual({ latencyMs: 620, model: "Fireworks Nexus" });
  });

  it("treats missing, negative or non-numeric values as unavailable", () => {
    expect(parseGuideLatency(headers({}))).toEqual({
      latencyMs: null,
      model: null,
    });
    expect(
      parseGuideLatency(headers({ "x-guide-latency-ms": "soon" })),
    ).toEqual({ latencyMs: null, model: null });
    expect(
      parseGuideLatency(headers({ "x-guide-latency-ms": "-5" })),
    ).toEqual({ latencyMs: null, model: null });
    expect(
      parseGuideLatency(headers({ "x-guide-model": "   " })),
    ).toEqual({ latencyMs: null, model: null });
  });

  it("rounds fractional milliseconds", () => {
    expect(
      parseGuideLatency(headers({ "x-guide-latency-ms": "12.6" })).latencyMs,
    ).toBe(13);
  });
});

describe("formatGuideLatency", () => {
  it("formats Vietnamese with a comma decimal separator", () => {
    expect(
      formatGuideLatency({ latencyMs: 620, model: "Fireworks Nexus" }, "vi"),
    ).toBe("Trả lời trong 0,62 s · Fireworks Nexus");
  });

  it("formats English with a dot decimal separator", () => {
    expect(
      formatGuideLatency({ latencyMs: 620, model: "Fireworks Nexus" }, "en"),
    ).toBe("Answered in 0.62 s · Fireworks Nexus");
  });

  it("falls back to the display model name when none was reported", () => {
    expect(formatGuideLatency({ latencyMs: 50, model: null }, "en")).toBe(
      `Answered in 0.05 s · ${GUIDE_MODEL_DISPLAY}`,
    );
  });

  it("returns null when the latency is unknown", () => {
    expect(formatGuideLatency({ latencyMs: null, model: "x" }, "vi")).toBeNull();
  });
});

describe("formatGuideOffline", () => {
  it("localises the offline line", () => {
    expect(formatGuideOffline("vi")).toBe("Trả lời ngoại tuyến");
    expect(formatGuideOffline("en")).toBe("Answered offline");
  });
});
