import factsMarkdown from "../../data/facts.chua-mot-cot.md?raw";

export type Fact = {
  id: string;
  vi: string;
  en: string;
  sourceIds: string[];
};

const FACT_LINE =
  /^\s*-\s*\[(F\d+)\]\s*(.*?)\s*\|\|\s*(.*?)\s*\(sources:\s*([^)]*)\)\s*$/u;

export function parseFacts(md: string): Fact[] {
  const facts: Fact[] = [];
  for (const line of md.split(/\r?\n/)) {
    const match = FACT_LINE.exec(line);
    if (match === null) continue;
    const [, id, vi, en, sources] = match;
    facts.push({
      id,
      vi: vi.trim(),
      en: en.trim(),
      sourceIds: sources
        .split(",")
        .map((source) => source.trim())
        .filter((source) => source.length > 0),
    });
  }
  return facts;
}

let factsCache: Fact[] | undefined;

export function getFacts(): Fact[] {
  if (factsCache === undefined) {
    factsCache = parseFacts(factsMarkdown);
  }
  return factsCache;
}

const factsByIdCache = new Map<string, Fact>();

export function getFact(id: string): Fact | undefined {
  if (factsByIdCache.size === 0) {
    for (const fact of getFacts()) {
      factsByIdCache.set(fact.id, fact);
    }
  }
  return factsByIdCache.get(id);
}
