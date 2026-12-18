import { describe, expect, it, vi } from "vitest";
import type { SourceWithText } from "../src/research/authority.js";
import {
  extractClaimsFromSources,
  verifyQuoteInText,
} from "../src/research/extractor.js";
import type {
  FetchedSourceProof,
  ResearchLlmClient,
  ResearchLlmRequest,
  ResearchLlmResponse,
  ResearchPlan,
  SourceAuthorityTier,
} from "../src/research/types.js";
import type { SpanAttributes, StageName, TraceRecorder } from "../src/types.js";

const PLAN: ResearchPlan = {
  monument: "chua-mot-cot",
  nameVi: "Chùa Một Cột",
  nameEn: "One Pillar Pagoda",
  buildingTypology: "pavilion_on_pillar",
  structuralParts: ["pillar", "pavilion", "roof"],
  subQuestions: [
    { id: "Q1", question: "Pillar diameter?", priority: "critical", expectedType: "number" },
  ],
  searchQueries: ["Chùa Một Cột đường kính cột", "One Pillar Pagoda pillar diameter"],
  targetParams: [
    { key: "pillar.diameter", unit: "m", description: "Diameter of pillar", critical: true },
  ],
};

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
    sha256: "b".repeat(64),
    byteLength: 100,
    tokenEstimate: 25,
    snapshotPath: `snapshots/${id}.txt`,
    discoveryTier: 1,
    discoveryProvider: "wikipedia",
  };
}

function sourceEntry(
  id: string,
  text: string,
  tier: SourceAuthorityTier = "B",
): SourceWithText {
  return { source: makeSource(id, `https://example.org/${id}`, tier), text };
}

function sourceIdFromPrompt(request: ResearchLlmRequest): string {
  const content = request.messages[0]?.content ?? "";
  const match = /Source id: ([^.]+)\./u.exec(content);
  return match?.[1] ?? "unknown";
}

function jsonClient(handler: (sourceId: string) => unknown): ResearchLlmClient {
  return {
    async complete(request: ResearchLlmRequest): Promise<ResearchLlmResponse> {
      const sourceId = sourceIdFromPrompt(request);
      const result = handler(sourceId);
      if (result instanceof Error) throw result;
      return { text: JSON.stringify(result), inputTokens: 10, outputTokens: 10 };
    },
  };
}

function recordingTracer(): TraceRecorder & { errors: Array<unknown>; spans: string[] } {
  const errors: unknown[] = [];
  const spans: string[] = [];
  return {
    errors,
    spans,
    async withRunSpan(_meta, fn) {
      return fn();
    },
    async withStageSpan<T>(_stage: StageName, attrs: SpanAttributes, fn: () => Promise<T>) {
      spans.push(String(attrs["step"]));
      return fn();
    },
    async withToolSpan(_tool, _input, fn) {
      const outcome = await fn();
      return outcome.result;
    },
    recordMetrics() {},
    captureError(error: unknown) {
      errors.push(error);
    },
    async flush() {
      return true;
    },
  };
}

describe("verifyQuoteInText", () => {
  it("matches an exact substring", () => {
    expect(
      verifyQuoteInText("cột đá cao 1,25 m", "Theo sử, cột đá cao 1,25 m."),
    ).toBe(true);
  });

  it("ignores Unicode normalization form (NFC vs NFD)", () => {
    const composed = "Chùa Một Cột";
    const decomposed = composed.normalize("NFD");
    expect(decomposed).not.toBe(composed);
    expect(verifyQuoteInText(decomposed, `Ngôi ${composed} ở Hà Nội`)).toBe(true);
  });

  it("ignores case and collapsed whitespace", () => {
    expect(verifyQuoteInText("ONE  PILLAR\n\tPAGODA", "the one pillar pagoda stands")).toBe(true);
  });

  it("ignores light punctuation differences", () => {
    expect(verifyQuoteInText("cao 1,25 m.", "Cột đá cao 1.25 m;")).toBe(true);
    expect(verifyQuoteInText("“Cột đá”", "cột đá")).toBe(true);
  });

  it("rejects a quote that is not in the snapshot", () => {
    expect(verifyQuoteInText("cột gỗ cao 3 m", "cột đá cao 1,25 m")).toBe(false);
  });

  it("rejects empty quotes and empty sources", () => {
    expect(verifyQuoteInText("", "some text")).toBe(false);
    expect(verifyQuoteInText("   ...", "some text")).toBe(false);
    expect(verifyQuoteInText("some text", "")).toBe(false);
  });
});

describe("extractClaimsFromSources", () => {
  it("keeps grounded sourced claims and assigns sequential ids", async () => {
    const sources = [
      sourceEntry("s1", "Cột đá cao 1,25 m và có 2 khối đá.", "A"),
      sourceEntry("s2", "Chiều rộng phương đình là 3 m.", "B"),
    ];
    const client = jsonClient((sourceId) => {
      if (sourceId === "s1") {
        return {
          claims: [
            {
              paramKey: "pillar.height",
              value: 1.25,
              unit: "m",
              statementVi: "Cột đá cao 1,25 m",
              statementEn: "The stone pillar is 1.25 m tall",
              status: "sourced",
              exactQuote: "Cột đá cao 1,25 m",
            },
          ],
          materials: [
            {
              part: "pillar",
              material: "đá xanh",
              statementVi: "Cột bằng đá xanh",
              statementEn: "Pillar of blue stone",
              status: "sourced",
              exactQuote: "Cột đá cao 1,25 m",
            },
          ],
          sculpts: [],
        };
      }
      return {
        claims: [
          {
            paramKey: "pavilion.side",
            value: 3,
            unit: "m",
            statementVi: "Phương đình rộng 3 m",
            statementEn: "Pavilion side is 3 m",
            status: "sourced",
            exactQuote: "phương đình là 3 m",
          },
        ],
        materials: [],
        sculpts: [
          {
            name: "rồng",
            part: "roof",
            descriptionVi: "Đầu đao rồng",
            descriptionEn: "Dragon roof finial",
            status: "estimated",
          },
        ],
      };
    });

    const result = await extractClaimsFromSources(PLAN, sources, client);
    expect(result.claims.map((claim) => claim.id)).toEqual(["F01", "F02"]);
    expect(result.claims[0]?.status).toBe("sourced");
    expect(result.claims[0]?.sourceId).toBe("s1");
    expect(result.claims[1]?.sourceId).toBe("s2");
    expect(result.ungroundedClaimIds).toEqual([]);
    expect(result.failedSourceIds).toEqual([]);
    expect(result.materials).toHaveLength(1);
    expect(result.materials[0]?.material).toBe("đá xanh");
    expect(result.sculpts).toHaveLength(1);
    expect(result.sculpts[0]?.name).toBe("rồng");
    expect(result.contradictions).toEqual([]);
  });

  it("downgrades a sourced claim whose quote is not in the snapshot", async () => {
    const sources = [sourceEntry("s1", "Cột đá cao 1,25 m.")];
    const client = jsonClient(() => ({
      claims: [
        {
          paramKey: "pillar.height",
          value: 9,
          unit: "m",
          statementVi: "Cột cao 9 m",
          statementEn: "Pillar is 9 m",
          status: "sourced",
          exactQuote: "cột cao 9 m",
        },
      ],
      materials: [],
      sculpts: [],
    }));

    const result = await extractClaimsFromSources(PLAN, sources, client);
    expect(result.claims[0]?.status).toBe("estimated");
    expect(result.claims[0]?.rationale).toContain("UNGROUNDED");
    expect(result.ungroundedClaimIds).toEqual(["F01"]);
  });

  it("downgrades a sourced claim that carries no quote at all", async () => {
    const sources = [sourceEntry("s1", "Some text.")];
    const client = jsonClient(() => ({
      claims: [
        {
          statementVi: "Không có trích dẫn",
          statementEn: "No quote",
          status: "sourced",
        },
      ],
      materials: [],
      sculpts: [],
    }));

    const result = await extractClaimsFromSources(PLAN, sources, client);
    expect(result.claims[0]?.status).toBe("estimated");
    expect(result.ungroundedClaimIds).toEqual(["F01"]);
  });

  it("drops an ungrounded quote from a non-sourced claim and marks it", async () => {
    const sources = [sourceEntry("s1", "Real snapshot text.")];
    const client = jsonClient(() => ({
      claims: [
        {
          statementVi: "Ước lượng",
          statementEn: "Estimate",
          status: "estimated",
          exactQuote: "invented quote",
        },
      ],
      materials: [
        {
          part: "roof",
          material: "ngói",
          statementVi: "Mái ngói",
          statementEn: "Tiled roof",
          status: "sourced",
          exactQuote: "invented roof quote",
        },
      ],
      sculpts: [],
    }));

    const result = await extractClaimsFromSources(PLAN, sources, client);
    expect(result.claims[0]?.exactQuote).toBeUndefined();
    expect(result.claims[0]?.status).toBe("estimated");
    expect(result.ungroundedClaimIds).toEqual(["F01"]);
    expect(result.materials[0]?.status).toBe("estimated");
    expect(result.materials[0]?.exactQuote).toBeUndefined();
  });

  it("detects contradictions between sources on the same paramKey", async () => {
    const sources = [
      sourceEntry("gov", "Cột đá cao 1,25 m.", "A"),
      sourceEntry("news", "Cột đá cao 1,40 m.", "B"),
      sourceEntry("other", "Cột đá cao 1,25 m.", "B"),
    ];
    const client = jsonClient((sourceId) => {
      const value = sourceId === "news" ? 1.4 : 1.25;
      const quote = sourceId === "news" ? "Cột đá cao 1,40 m" : "Cột đá cao 1,25 m";
      return {
        claims: [
          {
            paramKey: "pillar.height",
            value,
            unit: "m",
            statementVi: `Cột cao ${value} m`,
            statementEn: `Pillar ${value} m`,
            status: "sourced",
            exactQuote: quote,
          },
        ],
        materials: [],
        sculpts: [],
      };
    });

    const result = await extractClaimsFromSources(PLAN, sources, client);
    expect(result.contradictions).toHaveLength(1);
    const contradiction = result.contradictions[0];
    expect(contradiction?.paramKey).toBe("pillar.height");
    expect(contradiction?.topic).toBe("pillar.height");
    expect(contradiction?.claims).toHaveLength(3);
    expect(contradiction?.resolved).toBe(false);
    expect(contradiction?.resolution).toContain("gov");
    expect(contradiction?.resolution).toContain("Tier A");
  });

  it("does not flag values that agree within tolerance", async () => {
    const sources = [
      sourceEntry("s1", "Cao 1,25 m.", "A"),
      sourceEntry("s2", "Cao 1,26 m.", "B"),
    ];
    const client = jsonClient((sourceId) => ({
      claims: [
        {
          paramKey: "pillar.height",
          value: sourceId === "s1" ? 1.25 : 1.26,
          unit: "m",
          statementVi: "Cột cao",
          statementEn: "Pillar height",
          status: "estimated",
        },
      ],
      materials: [],
      sculpts: [],
    }));

    const result = await extractClaimsFromSources(PLAN, sources, client);
    expect(result.contradictions).toEqual([]);
  });

  it("limits parallel LLM calls to the configured concurrency", async () => {
    const sources = Array.from({ length: 7 }, (_, index) =>
      sourceEntry(`s${index}`, `Text ${index}`),
    );
    let active = 0;
    let maxActive = 0;
    const client: ResearchLlmClient = {
      async complete() {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 5));
        active -= 1;
        return { text: JSON.stringify({ claims: [], materials: [], sculpts: [] }) };
      },
    };

    const result = await extractClaimsFromSources(PLAN, sources, client, { concurrency: 3 });
    expect(maxActive).toBeLessThanOrEqual(3);
    expect(maxActive).toBeGreaterThanOrEqual(2);
    expect(result.failedSourceIds).toEqual([]);
  });

  it("skips a failing source, reports it to the tracer and keeps the rest", async () => {
    const sources = [
      sourceEntry("bad", "Broken source text."),
      sourceEntry("good", "Cột đá cao 1,25 m."),
    ];
    const client = jsonClient((sourceId) => {
      if (sourceId === "bad") return new Error("LLM timeout");
      return {
        claims: [
          {
            paramKey: "pillar.height",
            value: 1.25,
            unit: "m",
            statementVi: "Cột cao 1,25 m",
            statementEn: "Pillar 1.25 m",
            status: "sourced",
            exactQuote: "Cột đá cao 1,25 m",
          },
        ],
        materials: [],
        sculpts: [],
      };
    });
    const tracer = recordingTracer();

    const result = await extractClaimsFromSources(PLAN, sources, client, { tracer });
    expect(result.failedSourceIds).toEqual(["bad"]);
    expect(result.claims).toHaveLength(1);
    expect(result.claims[0]?.sourceId).toBe("good");
    expect(tracer.errors).toHaveLength(1);
    expect(tracer.spans).toContain("0.5");
  });

  it("returns an empty result for no sources without calling the LLM", async () => {
    const complete = vi.fn();
    const result = await extractClaimsFromSources(PLAN, [], { complete });
    expect(complete).not.toHaveBeenCalled();
    expect(result.claims).toEqual([]);
    expect(result.contradictions).toEqual([]);
  });

  it("ignores malformed claim items while keeping valid ones", async () => {
    const sources = [sourceEntry("s1", "Cột đá cao 1,25 m.")];
    const client = jsonClient(() => ({
      claims: [
        { statementEn: "missing vietnamese" },
        {
          statementVi: "Cột cao 1,25 m",
          statementEn: "Pillar 1.25 m",
          status: "estimated",
        },
      ],
      materials: [],
      sculpts: [],
    }));

    const result = await extractClaimsFromSources(PLAN, sources, client);
    expect(result.claims).toHaveLength(1);
    expect(result.claims[0]?.statementEn).toBe("Pillar 1.25 m");
  });

  it("skips a source whose reply is not valid JSON", async () => {
    const sources = [sourceEntry("s1", "Text.")];
    const client: ResearchLlmClient = {
      async complete() {
        return { text: "I cannot answer that." };
      },
    };
    const tracer = recordingTracer();
    const result = await extractClaimsFromSources(PLAN, sources, client, { tracer });
    expect(result.failedSourceIds).toEqual(["s1"]);
    expect(tracer.errors).toHaveLength(1);
  });

  it("captures spatialTopology and geo when a source states them", async () => {
    const sources = [sourceEntry("s1", "Chùa ở Hà Nội, tọa độ 21.0359, 105.8336.", "A")];
    const client = jsonClient(() => ({
      claims: [],
      materials: [],
      sculpts: [],
      spatialTopology: {
        entryAxis: "stairs on the east side",
        columnLayout: "four columns per side around the pillar",
        clearanceNotes: "stair entry kept clear",
        gableClosure: "plaster closes both gable ends",
      },
      geo: { lat: 21.0359, lon: 105.8336 },
    }));

    const result = await extractClaimsFromSources(PLAN, sources, client);
    expect(result.spatialTopology).toEqual({
      entryAxis: "stairs on the east side",
      columnLayout: "four columns per side around the pillar",
      clearanceNotes: "stair entry kept clear",
      gableClosure: "plaster closes both gable ends",
    });
    expect(result.geo).toEqual({ lat: 21.0359, lon: 105.8336, sourceId: "s1" });
  });

  it("ignores malformed spatialTopology and out-of-range geo without failing the source", async () => {
    const sources = [sourceEntry("s1", "Cột đá cao 1,25 m.")];
    const client = jsonClient(() => ({
      claims: [
        {
          paramKey: "pillar.height",
          value: 1.25,
          unit: "m",
          statementVi: "Cột cao 1,25 m",
          statementEn: "Pillar 1.25 m",
          status: "sourced",
          exactQuote: "Cột đá cao 1,25 m",
        },
      ],
      materials: [],
      sculpts: [],
      spatialTopology: { entryAxis: "east" },
      geo: { lat: 120, lon: 105.8336 },
    }));

    const result = await extractClaimsFromSources(PLAN, sources, client);
    expect(result.failedSourceIds).toEqual([]);
    expect(result.claims).toHaveLength(1);
    expect(result.spatialTopology).toBeUndefined();
    expect(result.geo).toBeUndefined();
  });

  it("omits spatialTopology and geo when sources do not state them", async () => {
    const sources = [sourceEntry("s1", "Cột đá cao 1,25 m.")];
    const client = jsonClient(() => ({ claims: [], materials: [], sculpts: [] }));
    const result = await extractClaimsFromSources(PLAN, sources, client);
    expect("spatialTopology" in result).toBe(false);
    expect("geo" in result).toBe(false);
  });
});
