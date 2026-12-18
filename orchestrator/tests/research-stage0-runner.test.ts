import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseCliArgs } from "../src/cli.js";
import { verifyQuoteInText } from "../src/research/extractor.js";
import { htmlToCleanText } from "../src/research/fetch-proof.js";
import { runResearchJudge } from "../src/research/judge.js";
import {
  completeJsonWithRetry,
  createFireworksLlmClient,
  generateResearchPlan,
  parseLlmJson,
} from "../src/research/planner.js";
import type {
  ResearchLlmClient,
  ResearchLlmRequest,
} from "../src/research/types.js";
import {
  buildDiscoveryQueries,
  curatedLang,
  focusSourceText,
  parseCuratedSources,
  readMonumentNames,
  rejectedFromWarnings,
  researchDirs,
  toRepoRelative,
  unquote,
} from "../src/research/stage0-runner.js";

const SOURCES_YAML = [
  "monument:",
  "  id: khue-van-cac",
  "  name:",
  "    vi: Khuê Văn Các",
  "    en: Constellation of Literature Pavilion",
  "",
  "sources:",
  "  - id: hn-kvc",
  "    title: Constellation of Literature Pavilion shines",
  "    publisher: Hanoi government portal",
  '    date: "2013-11-01"',
  "    url: https://thanglong.chinhphu.vn/english/kvc.htm",
  "  - id: wiki-vi-van-mieu",
  '    title: "Văn Miếu – Quốc Tử Giám"',
  "    url: https://vi.wikipedia.org/wiki/V%C4%83n_Mi%E1%BA%BFu",
  "    canonical_url: https://vi.wikipedia.org/wiki/V%C4%83n_Mi%E1%BA%BFu",
  "    sha256: abc",
  "    discovery_provider: curated_sources_yaml",
  "  - id: wiki-en-2003-asean-para-games",
  "    url: https://en.wikipedia.org/wiki/2003_ASEAN_Para_Games",
  "    discovery_provider: wikipedia_en",
  "  - id: no-url",
  "    title: missing url is skipped",
  "",
].join("\n");

describe("parseCuratedSources", () => {
  it("returns curated entries and skips router-discovered ones", () => {
    expect(parseCuratedSources(SOURCES_YAML)).toEqual([
      {
        id: "hn-kvc",
        url: "https://thanglong.chinhphu.vn/english/kvc.htm",
        title: "Constellation of Literature Pavilion shines",
        publisher: "Hanoi government portal",
      },
      {
        id: "wiki-vi-van-mieu",
        url: "https://vi.wikipedia.org/wiki/V%C4%83n_Mi%E1%BA%BFu",
        title: "Văn Miếu – Quốc Tử Giám",
      },
    ]);
  });

  it("returns nothing for an empty sources list", () => {
    expect(parseCuratedSources("monument:\n  id: x\n\nsources: []\n")).toEqual([]);
  });
});

describe("readMonumentNames", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "stage0-runner-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("reads vi and en names from sources.yaml", async () => {
    const file = path.join(dir, "sources.yaml");
    await writeFile(file, SOURCES_YAML, "utf8");
    expect(await readMonumentNames(file)).toEqual({
      vi: "Khuê Văn Các",
      en: "Constellation of Literature Pavilion",
    });
  });

  it("returns an empty object when the file is missing", async () => {
    expect(await readMonumentNames(path.join(dir, "missing.yaml"))).toEqual({});
  });
});

describe("toRepoRelative", () => {
  it("strips the repo root and uses forward slashes", () => {
    const root = path.resolve("/repo");
    expect(toRepoRelative(root, path.join(root, "a", "b.txt"))).toBe("a/b.txt");
  });

  it("keeps an already relative path", () => {
    expect(toRepoRelative("/repo", "a/b.txt")).toBe("a/b.txt");
  });

  it("refuses an absolute path outside the repo", () => {
    expect(() => toRepoRelative("/repo", "/elsewhere/x.txt")).toThrow(/outside the repository/);
  });
});

describe("rejectedFromWarnings", () => {
  it("maps skipped-source warnings and keeps the HTTP status", () => {
    const rejected = rejectedFromWarnings([
      "Source skipped (https://a.vn/x): Source fetch failed: HTTP 404 for https://a.vn/x",
      "Source skipped (https://b.vn/y): fetch failed",
      "Tier 2 skipped: TINYFISH_API_KEY unset",
    ]);
    expect(rejected).toEqual([
      {
        url: "https://a.vn/x",
        reason: "Source fetch failed: HTTP 404 for https://a.vn/x",
        httpStatus: 404,
      },
      { url: "https://b.vn/y", reason: "fetch failed" },
    ]);
  });
});

describe("buildDiscoveryQueries", () => {
  it("puts the names first, removes duplicates and caps the list", () => {
    const queries = buildDiscoveryQueries("Khuê Văn Các", "Constellation of Literature Pavilion", [
      "khuê văn các",
      " ",
      "q1",
      "q2",
      "q3",
      "q4",
      "q5",
    ]);
    expect(queries).toEqual([
      "Khuê Văn Các",
      "Constellation of Literature Pavilion",
      "q1",
      "q2",
      "q3",
      "q4",
    ]);
  });
});

describe("researchDirs", () => {
  it("places snapshots under source-scraper and photos under texture-pipeline", () => {
    const dirs = researchDirs("/repo", "khue-van-cac");
    expect(dirs.snapshotDir).toBe(path.join("/repo/source-scraper/SOURCES/khue-van-cac/snapshots"));
    expect(dirs.photoDir).toBe(
      path.join("/repo/texture-pipeline/SOURCES/khue-van-cac/ref-photos"),
    );
  });
});

describe("parseCliArgs research flags", () => {
  it("parses research-only options", () => {
    const options = parseCliArgs([
      "--monument",
      "khue-van-cac",
      "--research-only",
      "--research-mode",
      "deep",
      "--approve-deep-research",
      "--name-vi",
      "Khuê Văn Các",
      "--name-en=Constellation of Literature Pavilion",
    ]);
    expect(options).toMatchObject({
      monument: "khue-van-cac",
      researchOnly: true,
      researchMode: "deep",
      approveDeepResearch: true,
      nameVi: "Khuê Văn Các",
      nameEn: "Constellation of Literature Pavilion",
    });
  });

  it("defaults to auto mode without deep-research approval", () => {
    const options = parseCliArgs(["--monument", "m", "--research-only"]);
    expect(options.researchMode).toBe("auto");
    expect(options.approveDeepResearch).toBe(false);
  });

  it("rejects an unknown research mode", () => {
    expect(() => parseCliArgs(["--monument", "m", "--research-mode", "turbo"])).toThrow(
      /Valid modes: fast, auto, deep/,
    );
  });
});


function scriptedClient(replies: string[]): ResearchLlmClient & { requests: ResearchLlmRequest[] } {
  const requests: ResearchLlmRequest[] = [];
  return {
    requests,
    async complete(request) {
      requests.push(request);
      const text = replies[requests.length - 1];
      if (text === undefined) throw new Error("no scripted reply left");
      return { text };
    },
  };
}

const VALID_PLAN = JSON.stringify({
  buildingTypology: "two_storey_pavilion",
  structuralParts: ["brick pillars", "upper pavilion", "roof"],
  subQuestions: [{ id: "Q1", question: "Height?", priority: "critical", expectedType: "number" }],
  searchQueries: ["Khuê Văn Các kích thước", "Constellation of Literature Pavilion"],
  targetParams: [{ key: "total.height", unit: "m", description: "Height", critical: true }],
});

describe("completeJsonWithRetry (live malformed-JSON regression)", () => {
  it("repairs a reply with a missing comma on the second attempt", async () => {
    const client = scriptedClient(['{"a": [1, 2 3]}', '{"a": [1, 2, 3]}']);
    const value = await completeJsonWithRetry(
      client,
      { messages: [{ role: "user", content: "give json" }] },
      (text) => parseLlmJson(text),
    );
    expect(value).toEqual({ a: [1, 2, 3] });
    expect(client.requests).toHaveLength(2);
    const repair = client.requests[1]?.messages ?? [];
    expect(repair.map((message) => message.role)).toEqual(["user", "assistant", "user"]);
    expect(repair[2]?.content).toMatch(/complete corrected JSON/);
  });

  it("throws the last parse error when every attempt fails", async () => {
    const client = scriptedClient(["not json", "still not json", "never json"]);
    await expect(
      completeJsonWithRetry(
        client,
        { messages: [{ role: "user", content: "x" }] },
        (text) => parseLlmJson(text),
      ),
    ).rejects.toThrow(/valid JSON/);
    expect(client.requests).toHaveLength(3);
  });

  it("retries a failed call (empty reasoning-only reply) with the same messages", async () => {
    let calls = 0;
    const requests: ResearchLlmRequest[] = [];
    const client: ResearchLlmClient = {
      async complete(request) {
        requests.push(request);
        calls += 1;
        if (calls === 1) throw new Error("Fireworks Nexus returned an empty message");
        return { text: '{"ok": true}' };
      },
    };
    const value = await completeJsonWithRetry(
      client,
      { messages: [{ role: "user", content: "x" }] },
      (text) => parseLlmJson(text),
    );
    expect(value).toEqual({ ok: true });
    expect(requests[1]?.messages).toEqual([{ role: "user", content: "x" }]);
  });

  it("doubles max_tokens after a reasoning-only reply cut at the limit", async () => {
    const requests: ResearchLlmRequest[] = [];
    const client: ResearchLlmClient = {
      async complete(request) {
        requests.push(request);
        if (requests.length === 1) {
          throw new Error(
            "Fireworks Nexus returned an empty message (stop_reason=max_tokens, blocks=thinking)",
          );
        }
        return { text: '{"ok": true}' };
      },
    };
    await completeJsonWithRetry(
      client,
      { messages: [{ role: "user", content: "x" }], maxTokens: 16384 },
      (text) => parseLlmJson(text),
    );
    expect(requests.map((request) => request.maxTokens)).toEqual([16384, 32768]);
    expect(requests.map((request) => request.disableThinking)).toEqual([undefined, true]);
  });

  it("retries JSON truncated at the token limit with the original messages and more tokens", async () => {
    const requests: ResearchLlmRequest[] = [];
    const replies = [
      { text: '{"claims": [1, 2', outputTokens: 1000 },
      { text: '{"claims": [1, 2]}', outputTokens: 400 },
    ];
    const client: ResearchLlmClient = {
      async complete(request) {
        requests.push(request);
        return replies.shift() ?? { text: "" };
      },
    };
    const value = await completeJsonWithRetry(
      client,
      { messages: [{ role: "user", content: "x" }], maxTokens: 1000 },
      (text) => parseLlmJson(text),
    );
    expect(value).toEqual({ claims: [1, 2] });
    expect(requests[1]?.maxTokens).toBe(2000);
    expect(requests[1]?.messages).toEqual([{ role: "user", content: "x" }]);
  });

  it("lets the planner recover from a truncated first reply", async () => {
    const client = scriptedClient([VALID_PLAN.slice(0, 120), VALID_PLAN]);
    const plan = await generateResearchPlan(
      { monument: "khue-van-cac", nameVi: "Khuê Văn Các", nameEn: "Constellation" },
      client,
    );
    expect(plan.monument).toBe("khue-van-cac");
    expect(plan.targetParams[0]?.key).toBe("total.height");
  });

  it("lets the judge recover from a malformed first reply", async () => {
    const judgeJson = JSON.stringify({
      claimJudgements: [{ claimId: "F1", verdict: "SUPPORTED", reason: "quoted" }],
      race: {
        completeness: 8,
        honestyOnUncertainty: 8,
        contradictionTransparency: 8,
        architecturalActionability: 8,
      },
      summary: "ok",
      recommendations: [],
    });
    const client = scriptedClient(["{ claimJudgements: [", judgeJson]);
    const result = await runResearchJudge(
      {
        monument: "khue-van-cac",
        claims: [
          {
            id: "F1",
            statementVi: "Gác có hai tầng",
            statementEn: "Two storeys",
            status: "sourced",
            sourceId: "s1",
            exactQuote: "hai tầng",
          },
        ],
        sourceExcerpts: [{ sourceId: "s1", text: "gác có hai tầng" }],
        contradictions: [],
      },
      client,
    );
    expect(result.citationPrecision).toBe(1);
    expect(client.requests).toHaveLength(2);
  });
});

describe("quote grounding on tag-stripped HTML (live G3 regression)", () => {
  it("does not leave a space before punctuation where an inline tag ended", () => {
    const text = htmlToCleanText(
      "<p>The pavilion has <a href='#'>16 stars</a> . Built in <b>1805</b> , it stands (<i>on</i> four pillars).</p>",
    );
    expect(text).toBe("The pavilion has 16 stars. Built in 1805, it stands (on four pillars).");
  });

  it("grounds a quote whose snapshot has a space before the full stop", () => {
    expect(
      verifyQuoteInText(
        "consists of 16 stars in the Western constellations Andromeda and Pisces.",
        "The constellation Kui consists of 16 stars in the Western constellations Andromeda and Pisces . An older",
      ),
    ).toBe(true);
  });
});

describe("focusSourceText (live long-source regression)", () => {
  const filler = (label: string): string => `${label} ${"x".repeat(300)}`;

  it("keeps the paragraphs naming the monument and their neighbours, in order", () => {
    const paragraphs = [
      filler("intro"),
      filler("before"),
      "Khue Van Cac stands on four brick pillars.",
      filler("after"),
      filler("far"),
      "Gác Khuê Văn Các cao gần chín thước.",
    ];
    const focused = focusSourceText(paragraphs.join("\n"), ["Khuê Văn Các"], 100);
    expect(focused.split("\n").map((line) => line.split(" ")[0])).toEqual([
      "before",
      "Khue",
      "after",
      "far",
      "Gác",
    ]);
  });

  it("returns short text unchanged", () => {
    expect(focusSourceText("a\nb", ["Khuê Văn Các"], 100)).toBe("a\nb");
  });

  it("returns long text unchanged when it never names the monument", () => {
    const text = [filler("a"), filler("b")].join("\n");
    expect(focusSourceText(text, ["Khuê Văn Các"], 100)).toBe(text);
  });
});

describe("createFireworksLlmClient thinking switch", () => {
  it("sends thinking disabled only when the request asks for it", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify({ content: [{ type: "text", text: "{}" }] }), {
        status: 200,
      });
    }) as typeof fetch;
    const client = createFireworksLlmClient({ apiKey: "test-key", fetchImpl });
    await client.complete({ messages: [{ role: "user", content: "a" }] });
    await client.complete({ messages: [{ role: "user", content: "b" }], disableThinking: true });
    expect(bodies[0]?.["thinking"]).toBeUndefined();
    expect(bodies[1]?.["thinking"]).toEqual({ type: "disabled" });
  });
});

describe("curatedLang", () => {
  it("prefers the lang field, then the Wikipedia subdomain, else und", () => {
    expect(curatedLang({ id: "a", url: "https://x.vn/a", lang: "vi" })).toBe("vi");
    expect(curatedLang({ id: "b", url: "https://vi.wikipedia.org/wiki/X" })).toBe("vi");
    expect(curatedLang({ id: "c", url: "https://thanglong.chinhphu.vn/english/x" })).toBe("und");
  });
});

describe("unquote (hand-written sources.yaml values)", () => {
  it("reads double-quoted, single-quoted and plain values", () => {
    expect(unquote('"Khuê Văn Các \\"KVC\\""')).toBe('Khuê Văn Các "KVC"');
    expect(unquote("'https://a.vn/x'")).toBe("https://a.vn/x");
    expect(unquote("'it''s'")).toBe("it's");
    expect(unquote("https://a.vn/x # curated by hand")).toBe("https://a.vn/x");
    expect(unquote('"https://a.vn/#frag" # note')).toBe("https://a.vn/#frag");
  });
});
