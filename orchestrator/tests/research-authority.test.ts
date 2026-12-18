import { describe, expect, it } from "vitest";
import {
  classifySourceAuthority,
  deduplicateSources,
  type SourceWithText,
} from "../src/research/authority.js";
import type { FetchedSourceProof, SourceAuthorityTier } from "../src/research/types.js";

function makeSource(
  id: string,
  url: string,
  authorityTier: SourceAuthorityTier = "B",
): FetchedSourceProof {
  return {
    id,
    url,
    canonicalUrl: url,
    title: `Title ${id}`,
    publisher: "Publisher",
    lang: "vi",
    authorityTier,
    httpStatus: 200,
    fetchedAt: "2026-12-18T08:00:00.000Z",
    sha256: "a".repeat(64),
    byteLength: 120,
    tokenEstimate: 30,
    snapshotPath: `snapshots/${id}.txt`,
    discoveryTier: 1,
    discoveryProvider: "wikipedia",
  };
}

function words(count: number, prefix = "word"): string {
  return Array.from({ length: count }, (_, index) => `${prefix}${index}`).join(" ");
}

function entry(id: string, text: string, tier: SourceAuthorityTier = "B"): SourceWithText {
  return { source: makeSource(id, `https://example.org/${id}`, tier), text };
}

describe("classifySourceAuthority", () => {
  it.each([
    ["https://chinhphu.vn/van-ban", "A"],
    ["https://dsvh.gov.vn/di-tich", "A"],
    ["https://vanmieu.gov.vn/vi", "A"],
    ["https://hoangthanhthanglong.vn/en/one-pillar-pagoda/", "A"],
    ["https://whc.unesco.org/en/list/123", "A"],
    ["https://www.unesco.org/en/culture", "A"],
    ["https://tapchikientruc.com.vn/a/b", "A"],
    ["https://hust.edu.vn/luan-van", "A"],
    ["https://baotanglichsu.vn/hien-vat", "A"],
    ["https://www.researchgate.net/publication/1", "A"],
    ["https://independent.academia.edu/paper", "A"],
    ["https://www.jstor.org/stable/123", "A"],
  ])("classifies %s as Tier A", (url, expected) => {
    expect(classifySourceAuthority(url)).toBe(expected);
  });

  it.each([
    ["https://vi.wikipedia.org/wiki/Chua_Mot_Cot", "B"],
    ["https://en.wikipedia.org/wiki/One_Pillar_Pagoda", "B"],
    ["https://commons.wikimedia.org/wiki/File:x.jpg", "B"],
    ["https://www.vietnamplus.vn/article.vnp", "B"],
    ["https://vnexpress.net/du-lich", "B"],
    ["https://nhandan.vn/bai-viet", "B"],
    ["https://tuoitre.vn/tin", "B"],
    ["https://thanhnien.vn/tin", "B"],
    ["https://www.britannica.com/place/Hanoi", "B"],
    ["https://vov.vn/van-hoa", "B"],
  ])("classifies %s as Tier B", (url, expected) => {
    expect(classifySourceAuthority(url)).toBe(expected);
  });

  it.each([
    "https://vinwonders.com/vi/chua-mot-cot/",
    "https://mia.vn/bai-viet",
    "https://www.klook.com/vi/activity",
    "https://www.tripadvisor.com/Attraction_Review",
    "https://www.tripadvisor.com.vn/Attraction",
    "https://www.traveloka.com/vi-vn/explore",
    "https://vntrip.vn/khach-san",
    "https://random-blog.example.com/post",
    "https://baophapluat.vn/bai-viet",
  ])("classifies %s as Tier C", (url) => {
    expect(classifySourceAuthority(url)).toBe("C");
  });

  it("returns C for an empty or unparseable URL", () => {
    expect(classifySourceAuthority("")).toBe("C");
    expect(classifySourceAuthority("not a url")).toBe("C");
  });

  it("is case-insensitive and strips www", () => {
    expect(classifySourceAuthority("HTTPS://WWW.VANMIEU.GOV.VN/vi")).toBe("A");
  });
});

describe("deduplicateSources", () => {
  it("flags an identical copy as duplicate of the original", () => {
    const text = words(60);
    const result = deduplicateSources([entry("s1", text), entry("s2", text)]);
    expect(result).toHaveLength(2);
    expect(result[0]?.source.duplicateOf).toBeUndefined();
    expect(result[1]?.source.duplicateOf).toBe("s1");
  });

  it("keeps the higher authority copy even when it comes later", () => {
    const text = words(60);
    const result = deduplicateSources([
      entry("low", text, "C"),
      entry("high", text, "A"),
    ]);
    expect(result[0]?.source.duplicateOf).toBe("high");
    expect(result[1]?.source.duplicateOf).toBeUndefined();
  });

  it("keeps the higher tier on B vs A duplicates and the earlier on ties", () => {
    const text = words(60);
    const result = deduplicateSources([
      entry("b1", text, "B"),
      entry("a1", text, "A"),
      entry("b2", text, "B"),
    ]);
    expect(result[0]?.source.duplicateOf).toBe("a1");
    expect(result[1]?.source.duplicateOf).toBeUndefined();
    expect(result[2]?.source.duplicateOf).toBe("a1");
  });

  it("keeps sources whose similarity is below the threshold", () => {
    const base = Array.from({ length: 40 }, (_, i) => `common${i}`).join(" ");
    const other = Array.from({ length: 40 }, (_, i) => `different${i}`).join(" ");
    const result = deduplicateSources([
      entry("s1", `${base} ${other}`),
      entry("s2", `${base} ${Array.from({ length: 40 }, (_, i) => `unique${i}`).join(" ")}`),
    ]);
    expect(result[0]?.source.duplicateOf).toBeUndefined();
    expect(result[1]?.source.duplicateOf).toBeUndefined();
  });

  it("respects a custom threshold", () => {
    const shared = Array.from({ length: 8 }, (_, i) => `shared${i}`);
    const textA = [...shared, "a1", "a2"].join(" ");
    const textB = [...shared, "b1", "b2"].join(" ");
    const loose = deduplicateSources([entry("s1", textA), entry("s2", textB)], 0.4);
    const strict = deduplicateSources([entry("s1", textA), entry("s2", textB)], 0.95);
    expect(loose[1]?.source.duplicateOf).toBe("s1");
    expect(strict[1]?.source.duplicateOf).toBeUndefined();
  });

  it("does not treat empty or very short texts as duplicates", () => {
    const result = deduplicateSources([
      entry("e1", ""),
      entry("e2", ""),
      entry("t1", "short text"),
      entry("t2", "short text"),
    ]);
    expect(result.every((item) => item.source.duplicateOf === undefined)).toBe(true);
  });

  it("detects duplicates across whitespace and case differences", () => {
    const text = words(30, "Mot");
    const result = deduplicateSources([
      entry("s1", text),
      entry("s2", `  ${text.toUpperCase().replace(/ /g, "\n")}  `),
    ]);
    expect(result[1]?.source.duplicateOf).toBe("s1");
  });

  it("does not mutate its input", () => {
    const text = words(40);
    const input = [entry("s1", text), entry("s2", text)];
    deduplicateSources(input);
    expect(input[0]?.source.duplicateOf).toBeUndefined();
    expect(input[1]?.source.duplicateOf).toBeUndefined();
  });
});
