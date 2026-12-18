import { describe, expect, it, vi } from "vitest";
import { getMediaWikiJson } from "../src/research/mediawiki.js";
import { foldForRelevance, mentionsAnyTerm } from "../src/research/relevance.js";
import { classifyPhotoAngle } from "../src/research/wikimedia.js";

const UA = "TimberTest/1.0";

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

describe("getMediaWikiJson", () => {
  it("retries an HTTP 200 'search too busy' error and returns the next good reply", async () => {
    const replies = [
      jsonResponse({ error: { code: "search-too-busy", info: "Search is currently too busy." } }),
      jsonResponse({ query: { pages: {} } }),
    ];
    const fetchImpl = vi.fn(async () => replies.shift() as Response);
    const sleeps: number[] = [];
    const data = await getMediaWikiJson("https://x/api.php", {
      userAgent: UA,
      fetchImpl,
      baseDelayMs: 10,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    expect(data).toEqual({ query: { pages: {} } });
    expect(sleeps).toEqual([10]);
  });

  it("honours Retry-After on HTTP 429", async () => {
    const replies = [
      new Response("slow down", { status: 429, headers: { "retry-after": "2" } }),
      jsonResponse({ ok: 1 }),
    ];
    const sleeps: number[] = [];
    await getMediaWikiJson("https://x/api.php", {
      userAgent: UA,
      fetchImpl: async () => replies.shift() as Response,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    expect(sleeps).toEqual([2000]);
  });

  it("retries a network error and a non-JSON body", async () => {
    let calls = 0;
    const fetchImpl = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new TypeError("fetch failed");
      if (calls === 2) return new Response("<html>error</html>", { status: 200 });
      return jsonResponse({ ok: 1 });
    });
    const data = await getMediaWikiJson("https://x/api.php", {
      userAgent: UA,
      fetchImpl,
      sleep: async () => {},
    });
    expect(data).toEqual({ ok: 1 });
    expect(calls).toBe(3);
  });

  it("never waits less than the base delay when Retry-After is 0", async () => {
    const replies = [
      new Response("", { status: 429, headers: { "retry-after": "0" } }),
      jsonResponse({}),
    ];
    const sleeps: number[] = [];
    await getMediaWikiJson("https://x/api.php", {
      userAgent: UA,
      fetchImpl: async () => replies.shift() as Response,
      baseDelayMs: 500,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    expect(sleeps).toEqual([500]);
  });

  it("throws at once on a non-retryable API error", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ error: { code: "badvalue", info: "Unrecognized value" } }),
    );
    await expect(
      getMediaWikiJson("https://x/api.php", { userAgent: UA, fetchImpl, label: "Commons" }),
    ).rejects.toThrow(/Commons error badvalue: Unrecognized value/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("sends the User-Agent header", async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      jsonResponse({}),
    );
    await getMediaWikiJson("https://x/api.php", { userAgent: UA, fetchImpl });
    const init = fetchImpl.mock.calls[0]?.[1];
    expect((init?.headers as Record<string, string>)["User-Agent"]).toBe(UA);
  });
});

describe("relevance", () => {
  it("folds Vietnamese accents and đ", () => {
    expect(foldForRelevance("  Khuê  Văn Các — Đà Nẵng ")).toBe("khue van cac — da nang");
  });

  it("accepts text that names the monument with or without accents", () => {
    expect(mentionsAnyTerm("Photo of Khue Van Cac at dusk", ["Khuê Văn Các"])).toBe(true);
    expect(
      mentionsAnyTerm("The Constellation of Literature Pavilion gate", [
        "Khuê Văn Các",
        "Constellation of Literature Pavilion",
      ]),
    ).toBe(true);
  });

  it("rejects off-topic text and accepts everything without terms", () => {
    expect(mentionsAnyTerm("2003 ASEAN Para Games emblem", ["Khuê Văn Các"])).toBe(false);
    expect(mentionsAnyTerm("anything", [])).toBe(true);
  });
});

describe("classifyPhotoAngle", () => {
  it("matches Vietnamese keywords that end in an accented letter", () => {
    expect(classifyPhotoAngle("Khuê Văn Các mái ngói.jpg")).toBe("roof_detail");
    expect(classifyPhotoAngle("Khuê Văn Các cột gạch.jpg")).toBe("material_closeup");
  });

  it("does not match a keyword inside a longer word", () => {
    expect(classifyPhotoAngle("Stonehenge_panorama.jpg")).toBe("context");
  });

  it("falls back to the query hint only when the title names no angle", () => {
    expect(classifyPhotoAngle("Khue Van Cac 01.jpg", "", "Khuê Văn Các roof")).toBe("roof_detail");
    expect(classifyPhotoAngle("Khue Van Cac front.jpg", "", "Khuê Văn Các roof")).toBe(
      "front_elevation",
    );
    expect(classifyPhotoAngle("Khue Van Cac 01.jpg")).toBe("context");
  });
});
