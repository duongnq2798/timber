import { describe, expect, it } from "vitest";
import {
  buildJudgePrompt,
  JUDGE_SYSTEM_PROMPT,
  runResearchJudge,
} from "../src/research/judge";
import type { JudgeInput, SourceExcerpt } from "../src/research/judge";
import type {
  Contradiction,
  ExtractedClaim,
  ResearchLlmClient,
  ResearchLlmRequest,
} from "../src/research/types";
import { NOOP_TRACER } from "../src/types";
import type { TraceRecorder } from "../src/types";

const MONUMENT = "Chùa Một Cột (chua-mot-cot)";

const SOURCES: SourceExcerpt[] = [
  {
    sourceId: "nhandan-2010",
    url: "https://nhandan.vn/chua-mot-cot",
    title: "Chùa Một Cột",
    text: "Cột đá đường kính 1,2 m, cao 4 m, gồm 2 đoạn đá.",
  },
];

const CLAIMS: ExtractedClaim[] = [
  {
    id: "F01",
    paramKey: "pillar.diameter",
    value: 1.2,
    unit: "m",
    statementVi: "Cột đá đường kính 1,2 m",
    statementEn: "Stone pillar diameter 1.2 m",
    status: "sourced",
    sourceId: "nhandan-2010",
    exactQuote: "đường kính 1,2 m",
  },
  {
    id: "F02",
    paramKey: "pillar.height",
    value: 4,
    unit: "m",
    statementVi: "Cột đá cao 4 m",
    statementEn: "Stone pillar 4 m tall",
    status: "sourced",
    sourceId: "nhandan-2010",
    exactQuote: "cao 4 m",
  },
  {
    id: "F03",
    paramKey: "pillar.blocks",
    value: 2,
    unit: "count",
    statementVi: "Cột gồm 2 đoạn đá",
    statementEn: "Pillar made of 2 stone blocks",
    status: "sourced",
    sourceId: "nhandan-2010",
    exactQuote: "gồm 2 đoạn đá",
  },
  {
    id: "F04",
    paramKey: "pillar.plinthHeight",
    value: 0.24,
    unit: "m",
    statementVi: "Chân cột cao 0,24 m (ước lượng)",
    statementEn: "Plinth height 0.24 m (estimated)",
    status: "estimated",
    rationale: "read from reference photo",
  },
];

const CONTRADICTIONS: Contradiction[] = [
  {
    topic: "pillar.height",
    paramKey: "pillar.height",
    claims: [
      { sourceId: "nhandan-2010", value: "4 m", quote: "cao 4 m" },
      { sourceId: "blog-x", value: "3,6 m", quote: "cao 3,6 m" },
    ],
    resolution: "prefer the Tier A source",
    resolved: true,
  },
];

interface RecordedSpan {
  toolName: string;
  input: Record<string, unknown>;
}

function createRecordingTracer(): { tracer: TraceRecorder; spans: RecordedSpan[] } {
  const spans: RecordedSpan[] = [];
  const tracer: TraceRecorder = {
    ...NOOP_TRACER,
    async withToolSpan(toolName, input, fn) {
      spans.push({ toolName, input });
      const outcome = await fn();
      return outcome.result;
    },
  };
  return { tracer, spans };
}

function scriptedClient(text: string): ResearchLlmClient & { requests: ResearchLlmRequest[] } {
  const requests: ResearchLlmRequest[] = [];
  return {
    requests,
    async complete(request) {
      requests.push(request);
      return { text, inputTokens: 100, outputTokens: 50 };
    },
  };
}

function judgeJson(payload: Record<string, unknown>): string {
  return JSON.stringify(payload);
}

function baseInput(overrides: Partial<JudgeInput> = {}): JudgeInput {
  return {
    monument: MONUMENT,
    claims: CLAIMS,
    sourceExcerpts: SOURCES,
    contradictions: CONTRADICTIONS,
    ...overrides,
  };
}

describe("buildJudgePrompt", () => {
  it("includes only sourced claims, the excerpts, contradictions and monument", () => {
    const prompt = buildJudgePrompt(CLAIMS, SOURCES, CONTRADICTIONS, MONUMENT);
    expect(prompt).toContain(MONUMENT);
    expect(prompt).toContain("[F01]");
    expect(prompt).toContain("[F02]");
    expect(prompt).toContain("[F03]");
    expect(prompt).not.toContain("[F04]");
    expect(prompt).not.toContain("Chân cột cao 0,24 m");
    expect(prompt).toContain("đường kính 1,2 m");
    expect(prompt).toContain("source=nhandan-2010");
    expect(prompt).toContain("pillar.height [resolved]");
    expect(prompt).toContain("SUPPORTED");
    expect(prompt).toContain("PARTIAL");
    expect(prompt).toContain("UNSUPPORTED");
    expect(prompt).toContain("CONTRADICTED");
    expect(prompt).toContain("honestyOnUncertainty");
    expect(prompt).toContain("architecturalActionability");
  });

  it("tells the judge to verify against excerpts, not memory", () => {
    const prompt = buildJudgePrompt(CLAIMS, SOURCES, CONTRADICTIONS, MONUMENT);
    expect(JUDGE_SYSTEM_PROMPT).toMatch(/Never use your own memory/);
    expect(prompt).toMatch(/verify it strictly against the cited source excerpt/);
  });

  it("handles empty excerpts and contradictions", () => {
    const prompt = buildJudgePrompt([], [], [], MONUMENT);
    expect(prompt).toContain("## Sourced claims\n(none)");
    expect(prompt).toContain("## Source excerpts\n(none)");
    expect(prompt).toContain("## Contradictions flagged by the extractor\n(none)");
  });
});

describe("runResearchJudge", () => {
  it("parses raw JSON and computes citation precision and RACE score", async () => {
    const client = scriptedClient(
      judgeJson({
        claimJudgements: [
          { claimId: "F01", verdict: "SUPPORTED", reason: "exact value in excerpt" },
          { claimId: "F02", verdict: "SUPPORTED", reason: "exact value in excerpt" },
          { claimId: "F03", verdict: "PARTIAL", reason: "mentions 2 blocks vaguely" },
        ],
        race: {
          completeness: 8,
          honestyOnUncertainty: 6,
          contradictionTransparency: 4,
          architecturalActionability: 10,
        },
        summary: "Solid sourcing for the pillar dimensions.",
        recommendations: ["Verify the plinth height with a measured source."],
      }),
    );
    const { tracer, spans } = createRecordingTracer();
    const result = await runResearchJudge(baseInput(), client, tracer);

    expect(result.citationPrecision).toBeCloseTo(2 / 3, 4);
    expect(result.supportedCount).toBe(2);
    expect(result.evaluatedCount).toBe(3);
    expect(result.raceScore).toBe(7);
    expect(result.summary).toBe("Solid sourcing for the pillar dimensions.");
    expect(result.recommendations).toEqual([
      "Verify the plinth height with a measured source.",
    ]);
    expect(result.warnings).toEqual([]);
    expect(result.claimJudgements).toHaveLength(3);
    expect(result.claimJudgements[2]?.verdict).toBe("PARTIAL");

    expect(client.requests).toHaveLength(1);
    expect(client.requests[0]?.system).toBe(JUDGE_SYSTEM_PROMPT);
    expect(client.requests[0]?.messages[0]?.role).toBe("user");
    expect(client.requests[0]?.temperature).toBe(0);

    expect(spans).toHaveLength(1);
    expect(spans[0]?.toolName).toBe("research.llm_judge");
    expect(spans[0]?.input["monument"]).toBe(MONUMENT);
    expect(spans[0]?.input["sourcedClaims"]).toBe(3);
  });

  it("accepts a markdown-fenced JSON response", async () => {
    const payload = judgeJson({
      claimJudgements: [
        { claimId: "F01", verdict: "SUPPORTED", reason: "" },
        { claimId: "F02", verdict: "SUPPORTED", reason: "" },
        { claimId: "F03", verdict: "SUPPORTED", reason: "" },
      ],
      race: {
        completeness: 9,
        honestyOnUncertainty: 9,
        contradictionTransparency: 9,
        architecturalActionability: 9,
      },
      summary: "ok",
      recommendations: [],
    });
    const client = scriptedClient(`Here is the judgement:\n\`\`\`json\n${payload}\n\`\`\``);
    const result = await runResearchJudge(baseInput(), client);
    expect(result.citationPrecision).toBe(1);
    expect(result.raceScore).toBe(9);
  });

  it("returns precision 1.0 with a warning when there are no sourced claims", async () => {
    const client = scriptedClient(
      judgeJson({
        claimJudgements: [],
        race: {
          completeness: 5,
          honestyOnUncertainty: 7,
          contradictionTransparency: 6,
          architecturalActionability: 4,
        },
        summary: "Only estimates present.",
        recommendations: ["Find sourced dimensions."],
      }),
    );
    const estimatedOnly = CLAIMS.filter((claim) => claim.status === "estimated");
    const result = await runResearchJudge(baseInput({ claims: estimatedOnly }), client);
    expect(result.citationPrecision).toBe(1);
    expect(result.evaluatedCount).toBe(0);
    expect(result.supportedCount).toBe(0);
    expect(result.warnings.some((warning) => /No sourced claims/.test(warning))).toBe(true);
  });

  it("counts omitted claims as UNSUPPORTED and ignores unknown claim ids", async () => {
    const client = scriptedClient(
      judgeJson({
        claimJudgements: [
          { claimId: "F01", verdict: "SUPPORTED", reason: "ok" },
          { claimId: "F99", verdict: "SUPPORTED", reason: "not a sourced claim" },
        ],
        race: {
          completeness: 8,
          honestyOnUncertainty: 8,
          contradictionTransparency: 8,
          architecturalActionability: 8,
        },
        summary: "partial coverage",
        recommendations: [],
      }),
    );
    const result = await runResearchJudge(baseInput(), client);
    expect(result.citationPrecision).toBeCloseTo(1 / 3, 4);
    expect(result.claimJudgements.find((j) => j.claimId === "F02")?.verdict).toBe(
      "UNSUPPORTED",
    );
    expect(result.claimJudgements.find((j) => j.claimId === "F03")?.verdict).toBe(
      "UNSUPPORTED",
    );
    expect(result.warnings.some((warning) => /unknown claim F99/.test(warning))).toBe(true);
    expect(result.warnings.some((warning) => /omitted claim F02/.test(warning))).toBe(true);
  });

  it("keeps the first verdict when the judge duplicates a claim id", async () => {
    const client = scriptedClient(
      judgeJson({
        claimJudgements: [
          { claimId: "F01", verdict: "CONTRADICTED", reason: "first" },
          { claimId: "F01", verdict: "SUPPORTED", reason: "second" },
          { claimId: "F02", verdict: "SUPPORTED", reason: "" },
          { claimId: "F03", verdict: "SUPPORTED", reason: "" },
        ],
        race: {
          completeness: 8,
          honestyOnUncertainty: 8,
          contradictionTransparency: 8,
          architecturalActionability: 8,
        },
        summary: "dup",
        recommendations: [],
      }),
    );
    const result = await runResearchJudge(baseInput(), client);
    expect(result.claimJudgements[0]?.verdict).toBe("CONTRADICTED");
    expect(result.warnings.some((warning) => /duplicate verdict/.test(warning))).toBe(true);
    expect(result.citationPrecision).toBeCloseTo(2 / 3, 4);
  });

  it("normalizes lowercase verdicts", async () => {
    const client = scriptedClient(
      judgeJson({
        claimJudgements: [
          { claimId: "F01", verdict: "supported", reason: "" },
          { claimId: "F02", verdict: "Supported", reason: "" },
          { claimId: "F03", verdict: " supported ", reason: "" },
        ],
        race: {
          completeness: 10,
          honestyOnUncertainty: 10,
          contradictionTransparency: 10,
          architecturalActionability: 10,
        },
        summary: "ok",
        recommendations: [],
      }),
    );
    const result = await runResearchJudge(baseInput(), client);
    expect(result.citationPrecision).toBe(1);
  });

  it("throws a clear error when the response has no JSON object", async () => {
    const client = scriptedClient("I cannot judge this.");
    await expect(runResearchJudge(baseInput(), client)).rejects.toThrow(
      /contains no JSON object/,
    );
  });

  it("throws a clear error when the JSON is malformed", async () => {
    const client = scriptedClient("{not valid json");
    await expect(runResearchJudge(baseInput(), client)).rejects.toThrow(
      /not valid JSON|no JSON object/,
    );
  });

  it("throws a clear error when a verdict is invalid", async () => {
    const client = scriptedClient(
      judgeJson({
        claimJudgements: [{ claimId: "F01", verdict: "MAYBE", reason: "" }],
        race: {
          completeness: 8,
          honestyOnUncertainty: 8,
          contradictionTransparency: 8,
          architecturalActionability: 8,
        },
        summary: "bad verdict",
        recommendations: [],
      }),
    );
    await expect(runResearchJudge(baseInput(), client)).rejects.toThrow(
      /invalid verdict "MAYBE" for claim F01/,
    );
  });

  it("throws when the response fails schema validation", async () => {
    const client = scriptedClient(
      judgeJson({
        claimJudgements: [],
        race: {
          completeness: 11,
          honestyOnUncertainty: 8,
          contradictionTransparency: 8,
          architecturalActionability: 8,
        },
        summary: "out of range",
        recommendations: [],
      }),
    );
    await expect(runResearchJudge(baseInput(), client)).rejects.toThrow(
      /failed schema validation/,
    );
  });

  it("throws when the race block is missing", async () => {
    const client = scriptedClient(
      judgeJson({
        claimJudgements: [],
        summary: "no race",
        recommendations: [],
      }),
    );
    await expect(runResearchJudge(baseInput(), client)).rejects.toThrow(
      /failed schema validation/,
    );
  });
});
