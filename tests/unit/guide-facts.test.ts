import { describe, expect, it } from "vitest";
import { getFacts, parseFacts } from "@/server/guide/facts";
import { getSource } from "@/lib/data/load";

describe("guide facts", () => {
  it("parses a two-line sample into two facts", () => {
    const md = [
      "- [F01] Cột đá cao 4 m. || The pillar is 4 m tall. (sources: nhandan-2010, bpl-pillar)",
      "- [F02] Hồ rộng 16 m. || The pond is 16 m wide. (sources: bpl-pillar)",
    ].join("\n");

    const facts = parseFacts(md);

    expect(facts).toHaveLength(2);
    expect(facts[0]).toEqual({
      id: "F01",
      vi: "Cột đá cao 4 m.",
      en: "The pillar is 4 m tall.",
      sourceIds: ["nhandan-2010", "bpl-pillar"],
    });
    expect(facts[1]).toEqual({
      id: "F02",
      vi: "Hồ rộng 16 m.",
      en: "The pond is 16 m wide.",
      sourceIds: ["bpl-pillar"],
    });
  });

  it("loads 25 to 40 facts with unique ids", () => {
    const facts = getFacts();

    expect(facts.length).toBeGreaterThanOrEqual(25);
    expect(facts.length).toBeLessThanOrEqual(40);
    expect(new Set(facts.map((fact) => fact.id)).size).toBe(facts.length);
  });

  it("resolves every source id through the bibliography", () => {
    for (const fact of getFacts()) {
      expect(fact.sourceIds.length).toBeGreaterThan(0);
      for (const id of fact.sourceIds) {
        expect(() => getSource(id)).not.toThrow();
      }
    }
  });
});
