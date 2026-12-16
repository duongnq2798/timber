import { describe, expect, it } from "vitest";
import { PARAM_KEYS } from "@/lib/data/schema";
import { getSource, getSources } from "@/lib/data/load";
import { PARAM_FACTS, citationsForParam } from "@/lib/citations";
import { getFact } from "@/lib/facts";

describe("inspector citations", () => {
  it("maps every parameter to at least one fact", () => {
    for (const key of PARAM_KEYS) {
      expect(PARAM_FACTS[key].length, key).toBeGreaterThan(0);
      expect(citationsForParam(key).length, key).toBeGreaterThan(0);
    }
  });

  it("resolves [Fxx] citations through data/sources.json", () => {
    const knownUrls = new Set(getSources().map((source) => source.url));
    for (const key of PARAM_KEYS) {
      for (const citation of citationsForParam(key)) {
        const fact = getFact(citation.factId);
        expect(fact, citation.factId).toBeDefined();
        expect(citation.sources.length).toBeGreaterThan(0);
        for (const source of citation.sources) {
          expect(knownUrls.has(source.url)).toBe(true);
          expect(getSource(source.id).url).toBe(source.url);
        }
      }
    }
  });

  it("links the pillar diameter to fact F14 and its Nhân Dân source", () => {
    const citations = citationsForParam("pillar.diameter");
    expect(citations.map((citation) => citation.factId)).toEqual(["F14"]);
    expect(citations[0].sources[0].id).toBe("nhandan-2010");
    expect(citations[0].fact.vi).toMatch(/1,2 m/);
  });
});
