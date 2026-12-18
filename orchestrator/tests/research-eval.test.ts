import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CHUA_MOT_COT_GOLDEN_PARAMS,
  evaluateG8,
  evaluateResearchBundle,
  isOpenPhotoLicense,
  VIETNAM_GEO_BOUNDS,
} from "../src/research/eval";
import type { G8Input, GoldenParamSpec, ResearchEvalInput } from "../src/research/eval";
import type { JudgeResult } from "../src/research/judge";
import {
  ResearchEvalReportSchema,
} from "../src/research/types";
import type {
  ExtractedClaim,
  FetchedSourceProof,
  PhotoProof,
  ResearchLlmClient,
  ResearchPlan,
} from "../src/research/types";
import { NOOP_TRACER } from "../src/types";
import type { SpanAttributes, TraceRecorder } from "../src/types";

const SNAPSHOT_ONE = [
  "Chùa Một Cột (One Pillar Pagoda) là công trình lịch sử Hà Nội.",
  "Cột đá đường kính 1,2 m và chiều cao 4 m, gồm 2 đoạn đá.",
  "Nhà rộng 3 m mỗi cạnh, có 8 cột gỗ, khoảng cách sàn đến mái 2,2 m.",
  "Có 8 thanh chống xòe, mái 4 dốc với 4 góc mái.",
  "Cầu thang có 13 bậc, rộng 1,4 m.",
  "Ao vuông cạnh 16 m bao quanh công trình.",
].join("\n");

interface ClaimSeed {
  key: string;
  value: number;
  unit: string;
  quote: string;
}

const CLAIM_SEEDS: ClaimSeed[] = [
  { key: "pillar.diameter", value: 1.2, unit: "m", quote: "đường kính 1,2 m" },
  { key: "pillar.height", value: 4, unit: "m", quote: "chiều cao 4 m" },
  { key: "pillar.blocks", value: 2, unit: "count", quote: "gồm 2 đoạn đá" },
  { key: "pavilion.side", value: 3, unit: "m", quote: "rộng 3 m mỗi cạnh" },
  { key: "pavilion.columns", value: 8, unit: "count", quote: "có 8 cột gỗ" },
  { key: "pavilion.floorToEave", value: 2.2, unit: "m", quote: "sàn đến mái 2,2 m" },
  { key: "struts.count", value: 8, unit: "count", quote: "8 thanh chống xòe" },
  { key: "roof.slopes", value: 4, unit: "count", quote: "mái 4 dốc" },
  { key: "roof.cornerCount", value: 4, unit: "count", quote: "4 góc mái" },
  { key: "steps.count", value: 13, unit: "count", quote: "13 bậc" },
  { key: "steps.width", value: 1.4, unit: "m", quote: "rộng 1,4 m" },
  { key: "pond.side", value: 16, unit: "m", quote: "cạnh 16 m" },
];

function sha256(content: string | Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

function buildClaims(seeds: ClaimSeed[] = CLAIM_SEEDS): ExtractedClaim[] {
  return seeds.map((seed, index) => ({
    id: `F${String(index + 1).padStart(2, "0")}`,
    paramKey: seed.key,
    value: seed.value,
    unit: seed.unit,
    statementVi: `${seed.key} = ${seed.value} ${seed.unit}`,
    statementEn: `${seed.key} = ${seed.value} ${seed.unit}`,
    status: "sourced",
    sourceId: "s1",
    exactQuote: seed.quote,
  }));
}

function writeFile(dir: string, name: string, content: string | Buffer): string {
  const filePath = join(dir, name);
  writeFileSync(filePath, content);
  return filePath;
}

interface Fixture {
  dir: string;
  sources: FetchedSourceProof[];
  photos: PhotoProof[];
  claims: ExtractedClaim[];
  judgeResult: JudgeResult;
  input: ResearchEvalInput;
}

function makeSource(
  dir: string,
  id: string,
  text: string,
  overrides: Partial<FetchedSourceProof> = {},
): FetchedSourceProof {
  const snapshotPath = writeFile(dir, `${id}.txt`, text);
  return {
    id,
    url: `https://example.gov.vn/${id}`,
    canonicalUrl: `https://example.gov.vn/${id}`,
    title: `Source ${id}`,
    publisher: "example",
    lang: "vi",
    authorityTier: "A",
    httpStatus: 200,
    fetchedAt: "2026-12-18T00:00:00.000Z",
    sha256: sha256(text),
    byteLength: Buffer.byteLength(text),
    tokenEstimate: 100,
    snapshotPath,
    discoveryTier: 1,
    discoveryProvider: "wikipedia",
    ...overrides,
  };
}

function makePhoto(
  dir: string,
  id: string,
  overrides: Partial<PhotoProof> = {},
): PhotoProof {
  const content = `photo-bytes-${id}`;
  const localPath = writeFile(dir, `${id}.jpg`, content);
  return {
    id,
    title: `Photo ${id}`,
    url: `https://commons.wikimedia.org/wiki/File:${id}.jpg`,
    localPath,
    angle: "hero_3_4",
    width: 1600,
    height: 1200,
    mimeType: "image/jpeg",
    license: "CC BY-SA 4.0",
    author: "Author",
    sha256: sha256(content),
    ...overrides,
  };
}

function makeJudgeResult(overrides: Partial<JudgeResult> = {}): JudgeResult {
  return {
    claimJudgements: CLAIM_SEEDS.map((seed, index) => ({
      claimId: `F${String(index + 1).padStart(2, "0")}`,
      verdict: "SUPPORTED" as const,
      reason: "grounded",
    })),
    citationPrecision: 1,
    supportedCount: 12,
    evaluatedCount: 12,
    race: {
      completeness: 9,
      honestyOnUncertainty: 8,
      contradictionTransparency: 8,
      architecturalActionability: 9,
    },
    raceScore: 8.5,
    summary: "Research bundle is grounded and actionable.",
    recommendations: ["Add a measured source for the roof height."],
    warnings: [],
    ...overrides,
  };
}

function createFixture(dir: string): Fixture {
  const sources = [
    makeSource(dir, "s1", SNAPSHOT_ONE),
    makeSource(dir, "s2", "Nguồn tham khảo bổ sung về Chùa Một Cột."),
    makeSource(dir, "s3", "Tư liệu lịch sử khác về Chùa Một Cột."),
  ];
  const photos = [
    makePhoto(dir, "p1", { angle: "hero_3_4", license: "CC BY-SA 4.0" }),
    makePhoto(dir, "p2", { angle: "front_elevation", license: "CC0" }),
    makePhoto(dir, "p3", { angle: "roof_detail", license: "Public domain", width: 1200 }),
    makePhoto(dir, "p4", { angle: "material_closeup", license: "CC BY 4.0", width: 1024 }),
  ];
  const claims = buildClaims();
  const judgeResult = makeJudgeResult();
  const input: ResearchEvalInput = {
    runId: "run-1",
    mode: "auto",
    monument: "chua-mot-cot",
    sources,
    photos,
    claims,
    contradictions: [],
    budget: { maxTier3Runs: 1, maxCostUsd: 2.5, minPhotos: 4, minPhotoWidthPx: 1024 },
    tier3Runs: 1,
    totalCostUsd: 1.5,
    tierMaxUsed: 1,
    judgeResult,
    goldenParams: CHUA_MOT_COT_GOLDEN_PARAMS,
  };
  return { dir, sources, photos, claims, judgeResult, input };
}

function gate(report: Awaited<ReturnType<typeof evaluateResearchBundle>>, id: string) {
  const found = report.gates.find((entry) => entry.gate === id);
  if (!found) {
    throw new Error(`gate ${id} missing from report`);
  }
  return found;
}

function createRecordingTracer(): {
  tracer: TraceRecorder;
  spans: Array<{ toolName: string; input: Record<string, unknown> }>;
  metrics: SpanAttributes[];
} {
  const spans: Array<{ toolName: string; input: Record<string, unknown> }> = [];
  const metrics: SpanAttributes[] = [];
  const tracer: TraceRecorder = {
    ...NOOP_TRACER,
    async withToolSpan(toolName, input, fn) {
      spans.push({ toolName, input });
      const outcome = await fn();
      return outcome.result;
    },
    recordMetrics(attrs) {
      metrics.push(attrs);
    },
  };
  return { tracer, spans, metrics };
}

let fixture: Fixture;

beforeEach(() => {
  const dir = mkdtempSync(join(tmpdir(), "timber-eval-"));
  fixture = createFixture(dir);
});

afterEach(() => {
  rmSync(fixture.dir, { recursive: true, force: true });
});

describe("golden params and helpers", () => {
  it("exports the 12 sourced Chùa Một Cột golden params", () => {
    expect(CHUA_MOT_COT_GOLDEN_PARAMS).toHaveLength(12);
    const byKey = new Map(CHUA_MOT_COT_GOLDEN_PARAMS.map((p) => [p.key, p.value]));
    expect(byKey.get("pillar.diameter")).toBe(1.2);
    expect(byKey.get("pillar.height")).toBe(4);
    expect(byKey.get("pillar.blocks")).toBe(2);
    expect(byKey.get("pavilion.side")).toBe(3);
    expect(byKey.get("steps.count")).toBe(13);
    expect(byKey.get("pond.side")).toBe(16);
    expect(new Set(CHUA_MOT_COT_GOLDEN_PARAMS.map((p) => p.key)).size).toBe(12);
  });

  it("classifies open licenses and rejects NC/ND variants", () => {
    expect(isOpenPhotoLicense("CC0")).toBe(true);
    expect(isOpenPhotoLicense("CC BY 4.0")).toBe(true);
    expect(isOpenPhotoLicense("CC BY-SA 4.0")).toBe(true);
    expect(isOpenPhotoLicense("Public domain")).toBe(true);
    expect(isOpenPhotoLicense("PD")).toBe(true);
    expect(isOpenPhotoLicense("CC BY-NC 4.0")).toBe(false);
    expect(isOpenPhotoLicense("CC BY-ND 4.0")).toBe(false);
    expect(isOpenPhotoLicense("All rights reserved")).toBe(false);
  });

});

describe("evaluateResearchBundle — all gates pass", () => {
  it("returns a schema-valid passing report with 8 gates", async () => {
    const report = await evaluateResearchBundle(fixture.input);
    expect(() => ResearchEvalReportSchema.parse(report)).not.toThrow();
    expect(report.ok).toBe(true);
    expect(report.gates.map((entry) => entry.gate)).toEqual([
      "G1_url_liveness",
      "G2_proof_integrity",
      "G3_quote_grounding",
      "G4_photo_coverage",
      "G5_citation_precision",
      "G6_golden_recall",
      "G7_cost_guardrail",
      "G8_spatial_topology_and_geo",
    ]);
    expect(report.gates.every((entry) => entry.ok)).toBe(true);
    expect(report.citationPrecision).toBe(1);
    expect(report.raceScore).toBe(8.5);
    expect(report.totalCostUsd).toBe(1.5);
    expect(report.tierMaxUsed).toBe(1);
    expect(report.judgeSummary).toBe("Research bundle is grounded and actionable.");
    expect(report.recommendations).toEqual(["Add a measured source for the roof height."]);
    expect(typeof report.generatedAt).toBe("string");
  });

  it("excludes duplicate sources from the G1 liveness check", async () => {
    const duplicate = makeSource(fixture.dir, "s1-dup", "copy", {
      duplicateOf: "s1",
      httpStatus: 404,
    });
    const report = await evaluateResearchBundle({
      ...fixture.input,
      sources: [...fixture.sources, duplicate],
    });
    expect(gate(report, "G1_url_liveness").ok).toBe(true);
  });

  it("resolves relative snapshot paths against baseDir", async () => {
    const relativeSources = fixture.sources.map((source) => ({
      ...source,
      snapshotPath: `${source.id}.txt`,
    }));
    const report = await evaluateResearchBundle({
      ...fixture.input,
      sources: relativeSources,
      baseDir: fixture.dir,
    });
    expect(gate(report, "G2_proof_integrity").ok).toBe(true);
    expect(gate(report, "G3_quote_grounding").ok).toBe(true);
  });

  it("records a research.eval_gate span and gate metrics on the tracer", async () => {
    const { tracer, spans, metrics } = createRecordingTracer();
    const report = await evaluateResearchBundle({ ...fixture.input, tracer });
    expect(report.ok).toBe(true);
    expect(spans).toHaveLength(1);
    expect(spans[0]?.toolName).toBe("research.eval_gate");
    expect(spans[0]?.input["monument"]).toBe("chua-mot-cot");
    expect(metrics).toHaveLength(1);
    expect(metrics[0]?.["timber.research.eval_ok"]).toBe(true);
    expect(metrics[0]?.["timber.research.gate.G1_url_liveness.ok"]).toBe(true);
    expect(metrics[0]?.["timber.research.gate.G7_cost_guardrail.ok"]).toBe(true);
  });
});

describe("G1_url_liveness", () => {
  it("fails when any retained source is not HTTP 200", async () => {
    const sources = fixture.sources.map((source) =>
      source.id === "s2" ? { ...source, httpStatus: 404 } : source,
    );
    const report = await evaluateResearchBundle({ ...fixture.input, sources });
    const g1 = gate(report, "G1_url_liveness");
    expect(g1.ok).toBe(false);
    expect(g1.detail).toMatch(/HTTP 404/);
    expect(report.ok).toBe(false);
  });

  it("fails when fewer than 3 retained sources exist", async () => {
    const sources = fixture.sources.slice(0, 2);
    const report = await evaluateResearchBundle({ ...fixture.input, sources });
    expect(gate(report, "G1_url_liveness").ok).toBe(false);
    expect(gate(report, "G1_url_liveness").notes?.join(" ")).toMatch(/retained sources 2 < min 3/);
  });
});

describe("G2_proof_integrity", () => {
  it("fails when a snapshot file on disk does not match its declared sha256", async () => {
    const target = fixture.sources[1];
    writeFileSync(target.snapshotPath, "tampered snapshot content");
    const report = await evaluateResearchBundle(fixture.input);
    const g2 = gate(report, "G2_proof_integrity");
    expect(g2.ok).toBe(false);
    expect(g2.detail).toMatch(/s2: snapshot sha256 mismatch/);
  });

  it("fails when a photo file on disk does not match its declared sha256", async () => {
    const target = fixture.photos[0];
    writeFileSync(target.localPath, "tampered photo bytes");
    const report = await evaluateResearchBundle(fixture.input);
    const g2 = gate(report, "G2_proof_integrity");
    expect(g2.ok).toBe(false);
    expect(g2.detail).toMatch(/p1: photo sha256 mismatch/);
  });

  it("fails when a snapshot file is missing", async () => {
    const sources = fixture.sources.map((source) =>
      source.id === "s3" ? { ...source, snapshotPath: join(fixture.dir, "missing.txt") } : source,
    );
    const report = await evaluateResearchBundle({ ...fixture.input, sources });
    const g2 = gate(report, "G2_proof_integrity");
    expect(g2.ok).toBe(false);
    expect(g2.detail).toMatch(/s3: snapshot unreadable/);
  });
});

describe("G3_quote_grounding", () => {
  it("fails when fewer than 95% of sourced claims are grounded", async () => {
    const claims = fixture.claims.map((claim, index) =>
      index < 2 ? { ...claim, exactQuote: "câu không có trong nguồn" } : claim,
    );
    const report = await evaluateResearchBundle({ ...fixture.input, claims });
    const g3 = gate(report, "G3_quote_grounding");
    expect(g3.ok).toBe(false);
    expect(g3.score).toBeCloseTo(10 / 12, 4);
    expect(g3.notes).toEqual(["F01", "F02"]);
  });

  it("passes at 19/20 (95%) grounded sourced claims", async () => {
    const extras: ClaimSeed[] = Array.from({ length: 8 }, (_, index) => ({
      key: `extra.${index}`,
      value: 1,
      unit: "m",
      quote: "13 bậc",
    }));
    const seeds = [...CLAIM_SEEDS, ...extras];
    const claims = buildClaims(seeds).map((claim) =>
      claim.id === "F13" ? { ...claim, exactQuote: "không có" } : claim,
    );
    const report = await evaluateResearchBundle({ ...fixture.input, claims });
    const g3 = gate(report, "G3_quote_grounding");
    expect(g3.ok).toBe(true);
    expect(g3.score).toBeCloseTo(0.95, 4);
  });

  it("matches quotes after NFC, case and whitespace normalization", async () => {
    const claims = fixture.claims.map((claim, index) =>
      index === 0 ? { ...claim, exactQuote: "  ĐƯỜNG   KÍNH\n1,2 M  " } : claim,
    );
    const report = await evaluateResearchBundle({ ...fixture.input, claims });
    expect(gate(report, "G3_quote_grounding").ok).toBe(true);
  });

  it("fails when a claim points at a missing source or has no quote", async () => {
    const claims = fixture.claims.map((claim, index) => {
      if (index === 0) {
        return { ...claim, sourceId: "unknown-source" };
      }
      if (index === 1) {
        const { exactQuote: _removed, ...rest } = claim;
        return rest;
      }
      return claim;
    });
    const report = await evaluateResearchBundle({ ...fixture.input, claims });
    const g3 = gate(report, "G3_quote_grounding");
    expect(g3.ok).toBe(false);
    expect(g3.notes).toEqual(["F01", "F02"]);
  });

  it("fails when there are no sourced claims", async () => {
    const claims = fixture.claims.map((claim) => ({ ...claim, status: "estimated" as const }));
    const report = await evaluateResearchBundle({ ...fixture.input, claims });
    const g3 = gate(report, "G3_quote_grounding");
    expect(g3.ok).toBe(false);
    expect(g3.detail).toMatch(/no sourced claims/);
  });
});

describe("G4_photo_coverage", () => {
  it("fails with fewer than 4 valid photos", async () => {
    const photos = fixture.photos.slice(0, 3);
    const report = await evaluateResearchBundle({ ...fixture.input, photos });
    const g4 = gate(report, "G4_photo_coverage");
    expect(g4.ok).toBe(false);
    expect(g4.detail).toMatch(/3 valid photos/);
  });

  it("fails when valid photos cover only one angle", async () => {
    const photos = fixture.photos.map((photo) => ({ ...photo, angle: "hero_3_4" as const }));
    const report = await evaluateResearchBundle({ ...fixture.input, photos });
    const g4 = gate(report, "G4_photo_coverage");
    expect(g4.ok).toBe(false);
    expect(g4.detail).toMatch(/1 angles/);
  });

  it("rejects photos narrower than 1024px or under a non-open license", async () => {
    const photos = fixture.photos.map((photo, index) => {
      if (index === 0) {
        return { ...photo, width: 800 };
      }
      if (index === 1) {
        return { ...photo, license: "CC BY-NC 4.0" };
      }
      return photo;
    });
    const report = await evaluateResearchBundle({ ...fixture.input, photos });
    const g4 = gate(report, "G4_photo_coverage");
    expect(g4.ok).toBe(false);
    expect(g4.notes?.join(" ")).toMatch(/p1: width 800 < 1024/);
    expect(g4.notes?.join(" ")).toMatch(/p2: license "CC BY-NC 4.0" not open/);
  });
});

describe("G5_citation_precision", () => {
  it("fails when citationPrecision is below 0.90", async () => {
    const judgeResult = makeJudgeResult({ citationPrecision: 0.89 });
    const report = await evaluateResearchBundle({ ...fixture.input, judgeResult });
    const g5 = gate(report, "G5_citation_precision");
    expect(g5.ok).toBe(false);
    expect(g5.score).toBe(0.89);
    expect(report.citationPrecision).toBe(0.89);
  });

  it("passes at the 0.90 threshold", async () => {
    const judgeResult = makeJudgeResult({ citationPrecision: 0.9 });
    const report = await evaluateResearchBundle({ ...fixture.input, judgeResult });
    expect(gate(report, "G5_citation_precision").ok).toBe(true);
  });

  it("runs the clean-context judge through llmClient when no judgeResult is given", async () => {
    const requests: unknown[] = [];
    const llmClient: ResearchLlmClient = {
      async complete(request) {
        requests.push(request);
        return {
          text: JSON.stringify({
            claimJudgements: fixture.claims.map((claim) => ({
              claimId: claim.id,
              verdict: "SUPPORTED",
              reason: "grounded",
            })),
            race: {
              completeness: 9,
              honestyOnUncertainty: 8,
              contradictionTransparency: 8,
              architecturalActionability: 9,
            },
            summary: "Judge ran via llmClient.",
            recommendations: ["Keep going."],
          }),
        };
      },
    };
    const { tracer, spans } = createRecordingTracer();
    const { judgeResult: _unused, ...withoutJudge } = fixture.input;
    const report = await evaluateResearchBundle({
      ...withoutJudge,
      llmClient,
      tracer,
    });
    expect(report.ok).toBe(true);
    expect(report.citationPrecision).toBe(1);
    expect(report.judgeSummary).toBe("Judge ran via llmClient.");
    expect(requests).toHaveLength(1);
    expect(spans.map((span) => span.toolName)).toEqual([
      "research.eval_gate",
      "research.llm_judge",
    ]);
  });

  it("fails when neither judgeResult nor llmClient is provided", async () => {
    const { judgeResult: _unused, ...withoutJudge } = fixture.input;
    const report = await evaluateResearchBundle(withoutJudge);
    const g5 = gate(report, "G5_citation_precision");
    expect(g5.ok).toBe(false);
    expect(g5.detail).toMatch(/no judgeResult or llmClient/);
    expect(report.judgeSummary).toMatch(/no judgeResult or llmClient/);
  });

  it("fails G5 with the judge error when the judge call throws", async () => {
    const llmClient: ResearchLlmClient = {
      async complete() {
        return { text: "not json at all" };
      },
    };
    const { judgeResult: _unused, ...withoutJudge } = fixture.input;
    const report = await evaluateResearchBundle({ ...withoutJudge, llmClient });
    const g5 = gate(report, "G5_citation_precision");
    expect(g5.ok).toBe(false);
    expect(g5.detail).toMatch(/judge failed/);
  });
});

describe("G6_golden_recall", () => {
  it("passes with 10/12 golden params within 2% tolerance", async () => {
    const offKeys = new Set(["roof.slopes", "pond.side"]);
    const claims = fixture.claims.map((claim) =>
      claim.paramKey && offKeys.has(claim.paramKey)
        ? { ...claim, value: (claim.value ?? 0) * 1.5 }
        : claim,
    );
    const report = await evaluateResearchBundle({ ...fixture.input, claims });
    const g6 = gate(report, "G6_golden_recall");
    expect(g6.ok).toBe(true);
    expect(g6.score).toBeCloseTo(10 / 12, 4);
  });

  it("fails with 9/12 golden params (recall 0.75 < 0.80)", async () => {
    const offKeys = new Set(["roof.slopes", "pond.side", "steps.count"]);
    const claims = fixture.claims.map((claim) =>
      claim.paramKey && offKeys.has(claim.paramKey)
        ? { ...claim, value: (claim.value ?? 0) * 1.5 }
        : claim,
    );
    const report = await evaluateResearchBundle({ ...fixture.input, claims });
    const g6 = gate(report, "G6_golden_recall");
    expect(g6.ok).toBe(false);
    expect(g6.score).toBe(0.75);
    expect(g6.notes).toEqual(["roof.slopes", "steps.count", "pond.side"]);
  });

  it("applies the 2% tolerance boundary exactly", async () => {
    const golden: GoldenParamSpec[] = [{ key: "pillar.diameter", value: 1.2 }];
    const within = fixture.claims.map((claim) =>
      claim.paramKey === "pillar.diameter" ? { ...claim, value: 1.224 } : claim,
    );
    const outside = fixture.claims.map((claim) =>
      claim.paramKey === "pillar.diameter" ? { ...claim, value: 1.23 } : claim,
    );
    const passReport = await evaluateResearchBundle({
      ...fixture.input,
      claims: within,
      goldenParams: golden,
    });
    const failReport = await evaluateResearchBundle({
      ...fixture.input,
      claims: outside,
      goldenParams: golden,
    });
    expect(gate(passReport, "G6_golden_recall").ok).toBe(true);
    expect(gate(failReport, "G6_golden_recall").ok).toBe(false);
  });

  it("passes as skipped when no golden benchmark is provided", async () => {
    const { goldenParams: _none, ...withoutGolden } = fixture.input;
    const report = await evaluateResearchBundle(withoutGolden);
    const g6 = gate(report, "G6_golden_recall");
    expect(g6.ok).toBe(true);
    expect(g6.skipped).toBe(true);
    expect(g6.detail).toBe("no golden benchmark for new monument (skipped)");
    expect(report.ok).toBe(true);
  });

  it("passes as skipped for an empty golden param list", async () => {
    const report = await evaluateResearchBundle({ ...fixture.input, goldenParams: [] });
    const g6 = gate(report, "G6_golden_recall");
    expect(g6.ok).toBe(true);
    expect(g6.skipped).toBe(true);
    expect(g6.detail).toBe("no golden benchmark for new monument (skipped)");
  });
});

describe("G7_cost_guardrail", () => {
  it("fails when tier3Runs exceeds the budget", async () => {
    const report = await evaluateResearchBundle({ ...fixture.input, tier3Runs: 2 });
    const g7 = gate(report, "G7_cost_guardrail");
    expect(g7.ok).toBe(false);
    expect(g7.detail).toMatch(/tier3Runs=2\/1/);
  });

  it("fails when totalCostUsd exceeds the budget", async () => {
    const report = await evaluateResearchBundle({ ...fixture.input, totalCostUsd: 2.6 });
    const g7 = gate(report, "G7_cost_guardrail");
    expect(g7.ok).toBe(false);
    expect(g7.detail).toMatch(/totalCostUsd=2\.6\/2\.5/);
  });

  it("passes at the exact budget boundaries", async () => {
    const report = await evaluateResearchBundle({
      ...fixture.input,
      tier3Runs: 1,
      totalCostUsd: 2.5,
    });
    expect(gate(report, "G7_cost_guardrail").ok).toBe(true);
  });
});

describe("G8_spatial_topology_and_geo", () => {
  const topology = {
    entryAxis: "east-west, stairs on the east side",
    columnLayout: "two rows of four columns around the central pillar",
    clearanceNotes: "stair entry 1.4 m wide kept clear from floor to eave",
    gableClosure: "gable ends closed with lime plaster, beams flush",
  };
  const geo = { lat: 21.0359, lon: 105.8336 };

  it("passes as skipped for a legacy bundle with neither spatialTopology nor geo", async () => {
    const report = await evaluateResearchBundle(fixture.input);
    const g8 = gate(report, "G8_spatial_topology_and_geo");
    expect(g8.ok).toBe(true);
    expect(g8.skipped).toBe(true);
    expect(g8.detail).toContain("legacy bundle skipped");
  });

  it("fails in strict mode when the bundle omits both fields", async () => {
    const report = await evaluateResearchBundle({
      ...fixture.input,
      requireSpatialAndGeo: true,
    });
    const g8 = gate(report, "G8_spatial_topology_and_geo");
    expect(g8.ok).toBe(false);
    expect(g8.skipped).toBeUndefined();
    expect(g8.detail).toMatch(/spatialTopology missing/);
    expect(g8.detail).toMatch(/geo missing/);
    expect(report.ok).toBe(false);
  });

  it("passes when entryAxis, columnLayout and a Vietnam geo are supplied", async () => {
    const report = await evaluateResearchBundle({
      ...fixture.input,
      spatialTopology: topology,
      geo,
      requireSpatialAndGeo: true,
    });
    const g8 = gate(report, "G8_spatial_topology_and_geo");
    expect(g8.ok).toBe(true);
    expect(g8.skipped).toBeUndefined();
    expect(g8.detail).toContain("21.0359");
    expect(report.ok).toBe(true);
  });

  it("reads spatialTopology and geo from the plan when not given directly", async () => {
    const plan: ResearchPlan = {
      monument: "chua-mot-cot",
      nameVi: "Chùa Một Cột",
      nameEn: "One Pillar Pagoda",
      buildingTypology: "pavilion_on_pillar",
      structuralParts: ["pillar"],
      subQuestions: [],
      searchQueries: [],
      targetParams: [],
      spatialTopology: topology,
      geo,
    };
    const report = await evaluateResearchBundle({
      ...fixture.input,
      plan,
      requireSpatialAndGeo: true,
    });
    expect(gate(report, "G8_spatial_topology_and_geo").ok).toBe(true);
  });

  it("fails when only geo is supplied without spatial topology", async () => {
    const report = await evaluateResearchBundle({ ...fixture.input, geo });
    const g8 = gate(report, "G8_spatial_topology_and_geo");
    expect(g8.ok).toBe(false);
    expect(g8.detail).toMatch(/spatialTopology missing/);
  });

  it("fails when entryAxis or columnLayout is blank", () => {
    const g8 = evaluateG8({
      spatialTopology: { ...topology, entryAxis: "  ", columnLayout: "" },
      geo,
    });
    expect(g8.ok).toBe(false);
    expect(g8.detail).toMatch(/entryAxis is empty/);
    expect(g8.detail).toMatch(/columnLayout is empty/);
  });

  it("rejects a geo outside Vietnam", () => {
    const outside = evaluateG8({
      spatialTopology: topology,
      geo: { lat: 48.8566, lon: 2.3522 },
    });
    expect(outside.ok).toBe(false);
    expect(outside.detail).toMatch(/outside Vietnam bounds/);

    const edge = evaluateG8({
      spatialTopology: topology,
      geo: { lat: VIETNAM_GEO_BOUNDS.maxLat, lon: VIETNAM_GEO_BOUNDS.minLon },
    });
    expect(edge.ok).toBe(true);
  });

  it("fails when geo is missing even with spatial topology", () => {
    const g8: ReturnType<typeof evaluateG8> = evaluateG8({ spatialTopology: topology });
    expect(g8.ok).toBe(false);
    expect(g8.detail).toMatch(/geo missing/);
  });

  it("skips only when neither field is supplied and strict mode is off", () => {
    const input: G8Input = {};
    const g8 = evaluateG8(input);
    expect(g8.ok).toBe(true);
    expect(g8.skipped).toBe(true);
  });
});

describe("report aggregates", () => {
  it("computes criticalSourcedRatio from critical plan params", async () => {
    const plan: ResearchPlan = {
      monument: "chua-mot-cot",
      nameVi: "Chùa Một Cột",
      nameEn: "One Pillar Pagoda",
      buildingTypology: "pagoda",
      structuralParts: ["pillar"],
      subQuestions: [],
      searchQueries: [],
      targetParams: [
        { key: "pillar.diameter", unit: "m", description: "diameter", critical: true },
        { key: "pillar.height", unit: "m", description: "height", critical: true },
        { key: "pillar.blocks", unit: "count", description: "blocks", critical: true },
        { key: "roof.height", unit: "m", description: "optional", critical: false },
      ],
    };
    const claims = fixture.claims.map((claim) =>
      claim.paramKey === "pillar.blocks" ? { ...claim, status: "estimated" as const } : claim,
    );
    const report = await evaluateResearchBundle({ ...fixture.input, claims, plan });
    expect(report.criticalSourcedRatio).toBeCloseTo(2 / 3, 4);
  });

  it("falls back to sourced/total claims when no plan is given", async () => {
    const claims = fixture.claims.map((claim, index) =>
      index < 3 ? { ...claim, status: "estimated" as const } : claim,
    );
    const report = await evaluateResearchBundle({ ...fixture.input, claims });
    expect(report.criticalSourcedRatio).toBeCloseTo(9 / 12, 4);
  });

  it("derives tierMaxUsed from the highest source discoveryTier when not explicit", async () => {
    const sources = fixture.sources.map((source) =>
      source.id === "s3" ? { ...source, discoveryTier: 3 as const } : source,
    );
    const { tierMaxUsed: _explicit, ...rest } = fixture.input;
    const report = await evaluateResearchBundle({ ...rest, sources });
    expect(report.tierMaxUsed).toBe(3);
  });
});
