import { describe, expect, it } from "vitest";
import { CORE_FACT_IDS, RETRIEVAL_TOP_N, selectFacts } from "@/lib/guide";
import { getFacts } from "@/server/guide/facts";
import { buildMessages } from "@/server/guide/prompt";
import qaData from "../../data/qa-fallback.chua-mot-cot.json";

type QA = {
  id: string;
  question: { vi: string; en: string };
  factIds: string[];
};

const QA = qaData as QA[];
const SUGGESTED = QA.slice(0, 4);

const ids = (question: string): string[] =>
  selectFacts(question, getFacts()).map((fact) => fact.id);

describe("selectFacts", () => {
  it("always includes the core facts, even with no keywords", () => {
    for (const question of ["", "zzz", "Cột đá cao bao nhiêu?"]) {
      const selected = ids(question);
      for (const core of CORE_FACT_IDS) {
        expect(selected).toContain(core);
      }
    }
  });

  it("keeps every fact id the suggested questions cite", () => {
    for (const qa of SUGGESTED) {
      for (const lang of ["vi", "en"] as const) {
        const selected = ids(qa.question[lang]);
        for (const needed of qa.factIds) {
          expect(selected).toContain(needed);
        }
      }
    }
  });

  it("sends at most the top N facts in total", () => {
    for (const qa of SUGGESTED) {
      expect(ids(qa.question.vi).length).toBeLessThanOrEqual(RETRIEVAL_TOP_N);
      expect(ids(qa.question.en).length).toBeLessThanOrEqual(RETRIEVAL_TOP_N);
    }
  });

  it("builds a much shorter prompt than sending every fact", () => {
    const all = getFacts();
    const question = "Cột đá cao bao nhiêu?";
    const selected = selectFacts(question, all);

    const full = buildMessages(question, "vi", all)[0].content.length;
    const short = buildMessages(question, "vi", selected)[0].content.length;

    expect(selected.length).toBeLessThan(all.length);
    expect(short).toBeLessThan(full * 0.6);
  });

  it("returns the facts in their original order", () => {
    const all = getFacts();
    const selected = selectFacts("Cột đá cao bao nhiêu?", all);
    const order = selected.map((fact) => all.findIndex((f) => f.id === fact.id));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("is deterministic", () => {
    const question = "Chuyện gì xảy ra với chùa năm 1954?";
    expect(ids(question)).toEqual(ids(question));
  });
});
