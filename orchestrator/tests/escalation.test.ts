import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCadRepairLoop, type CadGateResult, type CadRepairLoopOptions } from "../src/cad-loop.js";
import {
  classifyEscalation,
  defectFingerprint,
  CadRebuildRequestSchema,
  type CadRebuildPartDefect,
} from "../src/escalation.js";
import {
  runPipeline,
  type RunPipelineOptions,
  type StageExecutor,
  type StageExecutors,
} from "../src/runner.js";
import {
  STAGE_ORDER,
  type LintReportSummary,
  type SpanAttributes,
  type StageName,
  type TraceRecorder,
} from "../src/types.js";

const FIXED_NOW = new Date("2026-12-18T09:00:00.000Z");

function flatRoofDefects(count = 2): CadRebuildPartDefect[] {
  const base: CadRebuildPartDefect[] = [
    {
      partId: "lowerRoof",
      kind: "flat_eave",
      detail: "flat loft() eave: qǐqiào Δz/W = 0.0000 (minimum 0.02)",
      suspectedParameters: ["roof.cornerLift"],
      allowedFiles: ["model-builder/src/parts/lowerRoof.ts"],
    },
    {
      partId: "lowerRoof",
      kind: "zero_roof_sag",
      detail: "straight roof slope (ROOF_SAG = 0): jǔzhé sag ratio = 0.0000",
      suspectedParameters: ["roof.lowerHeight"],
      allowedFiles: ["model-builder/src/parts/lowerRoof.ts"],
    },
  ];
  return base.slice(0, count);
}

describe("classifyEscalation", () => {
  it("routes structural defects to stage3_cad_rebuild with a typed request", () => {
    const defects = flatRoofDefects();
    const decision = classifyEscalation({
      monument: "khue-van-cac",
      triggeredByStage: "silhouette_gate",
      partDefects: defects,
    });
    expect(decision.target).toBe("stage3_cad_rebuild");
    expect(decision.blocked).toBe(false);
    expect(decision.request).not.toBeNull();
    const request = CadRebuildRequestSchema.parse(decision.request);
    expect(request.monument).toBe("khue-van-cac");
    expect(request.triggeredByStage).toBe("silhouette_gate");
    expect(request.preserveMeshyCache).toBe(true);
    expect(request.fingerprint).toBe(defectFingerprint(defects));
    expect(request.partDefects).toHaveLength(2);
  });

  it("orders priority: C1 re-research before CAD rebuild before retexture before detail", () => {
    const baseRecord = {
      partId: "lowerRoof",
      referencePhotoIds: ["photo-1"],
      overallScore: 5,
      category: "roof" as const,
    };
    const record = (
      c1: "pass" | "fail",
      c2: "pass" | "fail",
      c3: "pass" | "fail",
    ) => ({
      ...baseRecord,
      coverageStatus: "needs_cad_rebuild" as const,
      criteria: [
        { criterion: "C1_photo_sufficiency" as const, status: c1, score: 5, evidence: "e" },
        { criterion: "C2_silhouette_fidelity" as const, status: c2, score: 5, evidence: "e" },
        { criterion: "C3_surface_relief_and_patina" as const, status: c3, score: 5, evidence: "e" },
        { criterion: "C4_inscriptions_and_motifs" as const, status: "not_applicable" as const, score: 10, evidence: "e" },
        { criterion: "C5_cad_alignment_and_contacts" as const, status: "pass" as const, score: 8, evidence: "e" },
        { criterion: "C6_budget_and_perf" as const, status: "pass" as const, score: 8, evidence: "e" },
      ],
    });
    expect(
      classifyEscalation({
        monument: "khue-van-cac",
        triggeredByStage: "detail",
        coverageRecords: [record("fail", "fail", "fail")],
      }).target,
    ).toBe("stage0_reresearch");
    expect(
      classifyEscalation({
        monument: "khue-van-cac",
        triggeredByStage: "detail",
        coverageRecords: [record("pass", "fail", "fail")],
      }).target,
    ).toBe("stage3_cad_rebuild");
    expect(
      classifyEscalation({
        monument: "khue-van-cac",
        triggeredByStage: "detail",
        coverageRecords: [record("pass", "pass", "fail")],
      }).target,
    ).toBe("stage5_retexture");
    expect(
      classifyEscalation({
        monument: "khue-van-cac",
        triggeredByStage: "detail",
        coverageRecords: [record("pass", "pass", "pass")],
      }).target,
    ).toBe("stage65_detail");
  });

  it("blocks an identical defect fingerprint (oscillation detector)", () => {
    const defects = flatRoofDefects();
    const fingerprint = defectFingerprint(defects);
    const decision = classifyEscalation(
      { monument: "khue-van-cac", triggeredByStage: "silhouette_gate", partDefects: defects },
      { seenFingerprints: new Set([fingerprint]) },
    );
    expect(decision.blocked).toBe(true);
    expect(decision.request).toBeNull();
    expect(decision.reason).toMatch(/no-op patch halted/);
  });
});

function lintReport(defects: number): LintReportSummary {
  return {
    monument: "khue-van-cac",
    ok: defects === 0,
    datums: [],
    contactGraph: {
      required: [],
      forbidden: [],
      intersecting: [],
      nearGaps: [],
      connectivity: { connected: true, reached: [], missing: [] },
      ok: true,
    },
    strict: { ok: true, parts: {} },
    dimensions: Array.from({ length: defects }, (_, index) => ({
      name: `dim${index}`,
      expected: 2,
      actual: 1,
      tolerance: 0.01,
      ok: false,
    })),
  };
}

function gateWith(defects: number): CadGateResult {
  return { ok: defects === 0, report: lintReport(defects) };
}

describe("cad-loop rebuild brief and localized patch guard", () => {
  it("prepends the STAGE 6.5 / 3.5 STRUCTURAL REBUILD BRIEF above v3_anchored feedback", async () => {
    const feedbacks: string[] = [];
    const request = CadRebuildRequestSchema.parse({
      escalationId: "esc-1",
      monument: "khue-van-cac",
      triggeredByStage: "silhouette_gate",
      fingerprint: "a".repeat(64),
      partDefects: flatRoofDefects(1),
      immutableDatumNames: ["roof.slopes"],
      preserveMeshyCache: true,
    });
    let version = 0;
    const result = await runCadRepairLoop({
      runId: "run-brief",
      monument: "khue-van-cac",
      maxCadTurns: 2,
      rebuildRequest: request,
      buildAndCheck: async () => gateWith(version === 0 ? 1 : 0),
      proposePatch: async (feedback) => {
        feedbacks.push(feedback);
        version += 1;
        return { description: "raise the eave corner lift" };
      },
      snapshot: async () => version,
      restore: async (snapshot) => {
        version = snapshot;
      },
    });
    expect(result.ok).toBe(true);
    expect(feedbacks).toHaveLength(1);
    const feedback = feedbacks[0] ?? "";
    expect(feedback.startsWith("STAGE 6.5 / 3.5 STRUCTURAL REBUILD BRIEF")).toBe(true);
    expect(feedback).toContain("immutable data (never change these params): roof.slopes");
    expect(feedback).toContain("lowerRoof [flat_eave]");
    expect(feedback.indexOf("STRUCTURAL REBUILD BRIEF")).toBeLessThan(
      feedback.indexOf("dim0"),
    );
  });

  it("rejects and reverts a patch that edits files outside allowedFiles or the hypergraph spec", async () => {
    const request = CadRebuildRequestSchema.parse({
      escalationId: "esc-2",
      monument: "khue-van-cac",
      triggeredByStage: "silhouette_gate",
      fingerprint: "b".repeat(64),
      partDefects: flatRoofDefects(1),
      immutableDatumNames: [],
      preserveMeshyCache: true,
    });
    let version = 0;
    const changedQueue = [
      ["model-builder/src/parts/lowerRoof.ts"],
      ["specs/khue-van-cac.hypergraph.json"],
      ["model-builder/src/parts/lowerRoof.ts"],
    ];
    let call = 0;
    const result = await runCadRepairLoop({
      runId: "run-guard",
      monument: "khue-van-cac",
      maxCadTurns: 4,
      rebuildRequest: request,
      listChangedFiles: async () => changedQueue[Math.min(call, changedQueue.length - 1)] ?? [],
      buildAndCheck: async () => gateWith(version === 0 ? 1 : 0),
      proposePatch: async () => {
        const changed = changedQueue[Math.min(call, changedQueue.length - 1)] ?? [];
        call += 1;
        if (!changed.includes("specs/khue-van-cac.hypergraph.json")) version = 1;
        return { description: "patch" };
      },
      snapshot: async () => version,
      restore: async (snapshot) => {
        version = snapshot;
      },
    });
    expect(result.ok).toBe(true);
    expect(result.turns).toBe(3);
    const rejected = result.history.filter((record) => record.guardRejected === true);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.error).toMatch(/hypergraph\.json/);
    expect(rejected[0]?.restored).toBe(true);
  });
});

interface SpyTracer extends TraceRecorder {
  toolSpans: Array<{ toolName: string; input: Record<string, unknown> }>;
  metrics: SpanAttributes[];
  errors: unknown[];
}

function createSpyTracer(): SpyTracer {
  const spy: SpyTracer = {
    toolSpans: [],
    metrics: [],
    errors: [],
    async withRunSpan(_meta, fn) {
      return await fn();
    },
    async withStageSpan(_stage, _attrs, fn) {
      return await fn();
    },
    async withToolSpan(toolName, input, fn) {
      spy.toolSpans.push({ toolName, input });
      return (await fn()).result;
    },
    recordMetrics(attrs) {
      spy.metrics.push(attrs);
    },
    captureError(err) {
      spy.errors.push(err);
    },
    async flush() {
      return true;
    },
  };
  return spy;
}

interface RecordingExecutors {
  executors: StageExecutors;
  calls: StageName[];
}

function makeExecutors(
  overrides: Partial<Record<StageName, StageExecutor>>,
): RecordingExecutors {
  const calls: StageName[] = [];
  const executors: StageExecutors = {};
  for (const stage of STAGE_ORDER) {
    executors[stage] = async (ctx) => {
      calls.push(stage);
      const override = overrides[stage];
      if (override !== undefined) return await override(ctx);
      return { status: "passed", summary: `${stage} ok` };
    };
  }
  return { executors, calls };
}

describe("fault-injection experiments", () => {
  let tmp: string;
  let source: string;
  let runsRoot: string;

  beforeEach(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), "timber-v5-escalation-"));
    source = path.join(tmp, "source");
    runsRoot = path.join(tmp, "runs");
    await mkdir(path.join(source, "model-builder"), { recursive: true });
    await writeFile(path.join(source, "model-builder", "model.json"), "{\"v\":1}\n");
  });

  afterEach(async () => {
    await rm(tmp, { recursive: true, force: true });
  });

  function baseOptions(overrides: Partial<RunPipelineOptions> = {}): RunPipelineOptions {
    return {
      monument: "khue-van-cac",
      runsRoot,
      sourceRoot: source,
      now: () => FIXED_NOW,
      ...overrides,
    };
  }

  it("Exp 3A: silent-lint flat roof is blocked by D6 with 0 Nano Banana calls, rebuilt in Stage 3 and passed", async () => {
    let flatFixed = false;
    let detailAttempts = 0;
    const tracer = createSpyTracer();
    const { executors, calls } = makeExecutors({
      cad: async (ctx) => {
        if (ctx.rebuildRequest !== undefined) {
          // The rebuild brief reaches the CAD stage and fixes the roof.
          expect(ctx.rebuildRequest.partDefects.map((defect) => defect.kind).sort()).toEqual([
            "flat_eave",
            "zero_roof_sag",
          ]);
          flatFixed = true;
          return { status: "passed", summary: "rebuilt curved eave with jǔzhé sag" };
        }
        return { status: "passed", summary: "cad ok" };
      },
      silhouette_gate: async () => ({ status: "passed", summary: "gate passed" }),
      detail: async () => {
        detailAttempts += 1;
        if (!flatFixed) {
          // Gate D6: base-geometry blocker, no Nano Banana call is made.
          return {
            status: "failed",
            error: "D6_no_base_geometry_blocker: lowerRoof needs a Stage 3 CAD rebuild",
            defects: flatRoofDefects(2),
          };
        }
        return {
          status: "passed",
          summary: "detail passed",
          metrics: { nanoBananaCalls: 0 },
        };
      },
    });

    const state = await runPipeline(
      baseOptions({ runId: "exp-3a", tracer, stageExecutors: executors }),
    );

    expect(state.status).toBe("passed");
    expect(detailAttempts).toBe(2);
    expect(state.metrics.nanoBananaCalls).toBe(0);
    expect(state.escalationsTriggered).toBe(1);
    expect(state.stage3Rebuilds).toBe(1);
    expect(state.escalations).toHaveLength(1);
    const record = state.escalations[0];
    expect(record?.target).toBe("stage3_cad_rebuild");
    expect(record?.outcome).toBe("resolved");
    expect(record?.triggeredByStage).toBe("detail");
    expect(record?.request?.partDefects).toHaveLength(2);
    // cad ran twice: the original pass and the rebuild.
    expect(calls.filter((stage) => stage === "cad")).toHaveLength(2);
    // Escalation spans are traced.
    expect(tracer.toolSpans.map((span) => span.toolName)).toEqual(
      expect.arrayContaining([
        "orchestrator.classify_escalation",
        "orchestrator.route_escalation",
      ]),
    );
  });

  it("Exp 3A-bis: sculpts are preserved across a Stage 3 rebuild (preserveMeshyCache)", async () => {
    let fixed = false;
    const { executors, calls } = makeExecutors({
      silhouette_gate: async () => ({ status: "passed", summary: "gate ok" }),
      cad: async (ctx) => {
        if (ctx.rebuildRequest !== undefined) {
          fixed = true;
          return { status: "passed", summary: "rebuilt" };
        }
        return { status: "passed", summary: "cad ok" };
      },
      detail: async () => {
        if (!fixed) {
          return { status: "failed", error: "D6 blocked", defects: flatRoofDefects(1) };
        }
        return { status: "passed", summary: "detail ok" };
      },
    });
    const state = await runPipeline(
      baseOptions({ runId: "exp-3a-preserve", stageExecutors: executors }),
    );
    expect(state.status).toBe("passed");
    // sculpts ran exactly once: its record was never invalidated by the rebuild.
    expect(calls.filter((stage) => stage === "sculpts")).toHaveLength(1);
    expect(state.stages.sculpts.status).toBe("passed");
    expect(state.stages.sculpts.attempts).toBe(1);
    expect(calls.filter((stage) => stage === "cad")).toHaveLength(2);
  });

  it("Exp 3B: compound 3-layer defect resolves strictly in order stage0_reresearch then stage3_cad_rebuild", async () => {
    let c1Fixed = false;
    let geometryFixed = false;
    let detailCalls = 0;
    let researchCalls = 0;
    const tracer = createSpyTracer();
    const { executors } = makeExecutors({
      research: async () => {
        researchCalls += 1;
        // Only the escalated re-research (2nd pass) closes the C1 gap.
        if (researchCalls > 1) c1Fixed = true;
        return { status: "passed", summary: "re-researched roof photos" };
      },
      cad: async (ctx) => {
        if (ctx.rebuildRequest !== undefined) {
          geometryFixed = true;
          return { status: "passed", summary: "rebuilt roof geometry" };
        }
        return { status: "passed", summary: "cad ok" };
      },
      detail: async () => {
        detailCalls += 1;
        if (!c1Fixed) {
          // Layer 1 (C1) + layer 2 (C2/C5 structural) + layer 3 (C3 texture).
          return {
            status: "failed",
            error: "compound defect: C1 + C2/C5 + C3",
            researchGap: {
              partId: "lowerRoof",
              reason: "no unoccluded close-up of the eave curve",
            },
            defects: flatRoofDefects(2),
          };
        }
        if (!geometryFixed) {
          return {
            status: "failed",
            error: "structural defect remains after re-research",
            defects: flatRoofDefects(2),
          };
        }
        return { status: "passed", summary: "detail passed after rebuild" };
      },
    });

    const state = await runPipeline(
      baseOptions({ runId: "exp-3b", tracer, stageExecutors: executors }),
    );

    expect(state.status).toBe("passed");
    expect(state.escalations.map((record) => record.target)).toEqual([
      "stage0_reresearch",
      "stage3_cad_rebuild",
    ]);
    expect(state.escalations[0]?.triggeredByStage).toBe("detail");
    expect(state.escalationsTriggered).toBe(2);
    expect(state.stage3Rebuilds).toBe(1);
    expect(detailCalls).toBe(3);
    // Research ran twice (initial + re-research) and preceded the CAD rebuild.
    expect(tracer.toolSpans.map((span) => span.toolName)).toEqual(
      expect.arrayContaining([
        "orchestrator.classify_escalation",
        "orchestrator.route_escalation",
      ]),
    );
  });

  it("Exp 3C-1: a regressing rebuild is reverted via the pre-escalation stage snapshot", async () => {
    let gateRuns = 0;
    const { executors, calls } = makeExecutors({
      silhouette_gate: async () => {
        gateRuns += 1;
        if (gateRuns === 1) {
          return { status: "failed", error: "gate failed", defects: flatRoofDefects(1) };
        }
        // The rebuild made things worse: 3 defects instead of 1.
        return {
          status: "failed",
          error: "gate failed worse",
          defects: [
            ...flatRoofDefects(2),
            {
              partId: "upperRoof",
              kind: "asymmetry",
              detail: "bilateral asymmetry: RMSE 0.14 m",
              suspectedParameters: [],
              allowedFiles: [],
            },
          ],
        };
      },
      cad: async () => ({ status: "passed", summary: "cad ok" }),
    });

    const state = await runPipeline(
      baseOptions({ runId: "exp-3c-regress", stageExecutors: executors }),
    );

    expect(state.status).toBe("awaiting_approval");
    const last = state.escalations[state.escalations.length - 1];
    expect(last?.outcome).toBe("regression_reverted");
    // Snapshot restored: cad is back to its pre-escalation passed record and
    // the silhouette_gate record shows the original failure.
    expect(state.stages.cad.status).toBe("passed");
    expect(state.stages.silhouette_gate.status).toBe("failed");
    expect(state.stages.silhouette_gate.error).toBe("gate failed");
    expect(state.activeCadRebuild).toBeUndefined();
    expect(calls.filter((stage) => stage === "cad")).toHaveLength(2);
  });

  it("Exp 3C-2: an identical-fingerprint no-op patch halts as blocked_oscillation awaiting approval", async () => {
    let gateRuns = 0;
    const { executors, calls } = makeExecutors({
      silhouette_gate: async () => {
        gateRuns += 1;
        return { status: "failed", error: "gate failed", defects: flatRoofDefects(2) };
      },
      cad: async () => ({ status: "passed", summary: "cad no-op patch" }),
    });

    const state = await runPipeline(
      baseOptions({ runId: "exp-3c-noop", stageExecutors: executors }),
    );

    expect(state.status).toBe("awaiting_approval");
    expect(gateRuns).toBe(2);
    expect(calls.filter((stage) => stage === "cad")).toHaveLength(2);
    const outcomes = state.escalations.map((record) => record.outcome);
    expect(outcomes).toEqual(["routed", "blocked_oscillation"]);
    const blocked = state.escalations[1];
    expect(blocked?.outcome).toBe("blocked_oscillation");
    expect(blocked?.fingerprint).toBe(defectFingerprint(flatRoofDefects(2)));
    expect(state.escalationsTriggered).toBe(1);
  });

  it("halts as budget_exhausted when the Stage 3 rebuild budget is zero", async () => {
    const { executors } = makeExecutors({
      silhouette_gate: async () => ({
        status: "failed",
        error: "gate failed",
        defects: flatRoofDefects(2),
      }),
    });
    const state = await runPipeline(
      baseOptions({
        runId: "exp-budget",
        budget: { maxStage3RebuildsPerRun: 0 },
        stageExecutors: executors,
      }),
    );
    expect(state.status).toBe("awaiting_approval");
    expect(state.escalations[0]?.outcome).toBe("budget_exhausted");
    expect(state.stage3Rebuilds).toBe(0);
  });
});
