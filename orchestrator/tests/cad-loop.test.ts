import { describe, expect, it } from "vitest";
import { runCadRepairLoop } from "../src/cad-loop";
import type { CadGateResult, CadRepairLoopOptions } from "../src/cad-loop";
import type {
  FeedbackMode,
  LintReportSummary,
  SpanAttributes,
  StageName,
  ToolSpanOutcome,
  TraceRecorder,
} from "../src/types";

function reportWithDefects(count: number): LintReportSummary {
  const dimensions = Array.from({ length: count }, (_, index) => ({
    name: `dim${index}`,
    expected: 2,
    actual: 1,
    tolerance: 0.01,
    ok: false,
  }));
  return {
    monument: "chua-mot-cot",
    ok: count === 0,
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
    dimensions,
  };
}

function gateWith(defects: number): CadGateResult {
  return { ok: defects === 0, report: reportWithDefects(defects) };
}

interface RecordingTracer extends TraceRecorder {
  stageSpans: Array<{ stage: StageName; attrs: SpanAttributes }>;
  toolSpans: Array<{ toolName: string; input: Record<string, unknown> }>;
  metrics: SpanAttributes[];
  errors: Array<{ err: unknown; context?: Record<string, unknown> }>;
}

function createRecordingTracer(): RecordingTracer {
  const tracer: RecordingTracer = {
    stageSpans: [],
    toolSpans: [],
    metrics: [],
    errors: [],
    async withRunSpan(_meta, fn) {
      return fn();
    },
    async withStageSpan(stage, attrs, fn) {
      tracer.stageSpans.push({ stage, attrs });
      return fn();
    },
    async withToolSpan(toolName, input, fn) {
      tracer.toolSpans.push({ toolName, input });
      const outcome: ToolSpanOutcome<unknown> = await fn();
      return outcome.result as never;
    },
    recordMetrics(attrs) {
      tracer.metrics.push(attrs);
    },
    captureError(err, context) {
      tracer.errors.push({ err, context });
    },
    async flush() {
      return true;
    },
  };
  return tracer;
}

interface HarnessOptions {
  initialVersion?: number;
  results: Record<number, CadGateResult | "throw">;
  patchVersions: number[];
  maxCadTurns: number;
  feedbackMode?: FeedbackMode;
  tracer?: TraceRecorder;
  failPatchTurns?: number[];
}

function createHarness(options: HarnessOptions) {
  const state = { version: options.initialVersion ?? 0 };
  const restores: number[] = [];
  const feedbacks: string[] = [];
  const patches: number[] = [];
  const failPatchTurns = new Set(options.failPatchTurns ?? []);
  const loopOptions: CadRepairLoopOptions<{ version: number }> = {
    runId: "run-1",
    monument: "chua-mot-cot",
    maxCadTurns: options.maxCadTurns,
    feedbackMode: options.feedbackMode,
    tracer: options.tracer,
    buildAndCheck: async () => {
      const entry = options.results[state.version];
      if (entry === undefined || entry === "throw") {
        throw new Error(`build crashed at v${state.version}`);
      }
      return entry;
    },
    proposePatch: async (feedback, turn) => {
      feedbacks.push(feedback);
      patches.push(turn);
      if (failPatchTurns.has(turn)) throw new Error(`patch ${turn} blew up`);
      state.version = options.patchVersions[turn - 1] ?? state.version;
      return { description: `patch ${turn}` };
    },
    snapshot: async () => ({ ...state }),
    restore: async (snap) => {
      state.version = snap.version;
      restores.push(snap.version);
    },
  };
  return { state, restores, feedbacks, patches, loopOptions };
}

describe("runCadRepairLoop", () => {
  it("returns immediately when the initial gate passes", async () => {
    const harness = createHarness({
      results: { 0: gateWith(0) },
      patchVersions: [],
      maxCadTurns: 5,
    });
    const result = await runCadRepairLoop(harness.loopOptions);
    expect(result.ok).toBe(true);
    expect(result.turns).toBe(0);
    expect(result.stopReason).toBe("passed");
    expect(result.restoredToBest).toBe(false);
    expect(result.initialDefectCount).toBe(0);
    expect(harness.patches).toEqual([]);
    expect(harness.restores).toEqual([]);
  });

  it("passes on the first patch and feeds anchored feedback to the proposer", async () => {
    const harness = createHarness({
      results: { 0: gateWith(3), 1: gateWith(0) },
      patchVersions: [1],
      maxCadTurns: 5,
    });
    const result = await runCadRepairLoop(harness.loopOptions);
    expect(result.ok).toBe(true);
    expect(result.turns).toBe(1);
    expect(result.initialDefectCount).toBe(3);
    expect(result.bestDefectCount).toBe(0);
    expect(result.history).toHaveLength(1);
    expect(result.history[0]?.ok).toBe(true);
    expect(result.history[0]?.patchDescription).toBe("patch 1");
    expect(harness.restores).toEqual([]);
    expect(harness.feedbacks[0]).toContain("v3_anchored");
    expect(harness.feedbacks[0]).toContain(
      "Datum chain, bottom to top (ok = matches target):",
    );
  });

  it("honours a non-default feedback mode", async () => {
    const harness = createHarness({
      results: { 0: gateWith(2), 1: gateWith(0) },
      patchVersions: [1],
      maxCadTurns: 3,
      feedbackMode: "v2_compact",
    });
    await runCadRepairLoop(harness.loopOptions);
    expect(harness.feedbacks[0]).toContain("lint FAIL (2 defects)");
    expect(harness.feedbacks[0]).not.toContain("v3_anchored");
  });

  it("reverts a regressing patch immediately and warns the next turn", async () => {
    const harness = createHarness({
      results: { 0: gateWith(3), 1: gateWith(5), 2: gateWith(0) },
      patchVersions: [1, 2],
      maxCadTurns: 5,
    });
    const result = await runCadRepairLoop(harness.loopOptions);
    expect(result.ok).toBe(true);
    expect(result.turns).toBe(2);
    expect(harness.restores).toEqual([0]);
    expect(result.history[0]?.regressed).toBe(true);
    expect(result.history[0]?.restored).toBe(true);
    expect(result.history[0]?.defectCount).toBe(5);
    expect(harness.feedbacks[1]).toContain("REGRESSION NOTICE:");
    expect(harness.feedbacks[1]).toContain("5 defects vs best 3 defects");
  });

  it("treats a build crash as a regression and reverts it", async () => {
    const harness = createHarness({
      results: { 0: gateWith(2), 1: "throw", 2: gateWith(0) },
      patchVersions: [1, 2],
      maxCadTurns: 4,
    });
    const result = await runCadRepairLoop(harness.loopOptions);
    expect(result.ok).toBe(true);
    expect(result.turns).toBe(2);
    expect(harness.restores).toEqual([0]);
    expect(result.history[0]?.crashed).toBe(true);
    expect(result.history[0]?.regressed).toBe(true);
    expect(harness.feedbacks[1]).toContain("build crashed");
  });

  it("treats a gate failure without a lint report as a crash", async () => {
    const harness = createHarness({
      results: {
        0: gateWith(2),
        1: { ok: false, error: "tsc failed: type error in parts.ts" },
        2: gateWith(0),
      },
      patchVersions: [1, 2],
      maxCadTurns: 4,
    });
    const result = await runCadRepairLoop(harness.loopOptions);
    expect(result.ok).toBe(true);
    expect(result.history[0]?.crashed).toBe(true);
    expect(harness.restores).toEqual([0]);
    expect(harness.feedbacks[1]).toContain("tsc failed: type error in parts.ts");
  });

  it("restores the best snapshot when maxCadTurns runs out", async () => {
    const harness = createHarness({
      results: {
        0: gateWith(4),
        1: gateWith(2),
        2: gateWith(3),
        3: gateWith(2),
      },
      patchVersions: [1, 2, 3],
      maxCadTurns: 3,
    });
    const result = await runCadRepairLoop(harness.loopOptions);
    expect(result.ok).toBe(false);
    expect(result.stopReason).toBe("max_turns_exhausted");
    expect(result.turns).toBe(3);
    expect(result.restoredToBest).toBe(true);
    expect(result.initialDefectCount).toBe(4);
    expect(result.bestDefectCount).toBe(2);
    // Turn 2 regressed from 2 to 3 and was reverted; the final restore puts v1 back.
    expect(harness.restores).toEqual([1, 1]);
    expect(harness.state.version).toBe(1);
    expect(result.finalReport?.dimensions).toHaveLength(2);
  });

  it("restores the initial snapshot when no patch improves on the start", async () => {
    const harness = createHarness({
      results: { 0: gateWith(4), 1: gateWith(6), 2: gateWith(5) },
      patchVersions: [1, 2],
      maxCadTurns: 2,
    });
    const result = await runCadRepairLoop(harness.loopOptions);
    expect(result.ok).toBe(false);
    expect(result.restoredToBest).toBe(true);
    expect(result.bestDefectCount).toBe(4);
    // Each regression reverts to the pre-patch state, then the final restore returns v0.
    expect(harness.restores).toEqual([0, 0, 0]);
    expect(harness.state.version).toBe(0);
  });

  it("continues after a patch proposer that throws", async () => {
    const harness = createHarness({
      results: { 0: gateWith(3), 1: gateWith(0) },
      patchVersions: [0, 1],
      maxCadTurns: 4,
      failPatchTurns: [1],
    });
    const result = await runCadRepairLoop(harness.loopOptions);
    expect(result.ok).toBe(true);
    expect(result.turns).toBe(2);
    expect(result.history[0]?.crashed).toBe(true);
    expect(result.history[0]?.error).toContain("patch 1 blew up");
    expect(harness.restores).toEqual([0]);
    expect(harness.feedbacks[1]).toContain("patch failed (patch 1 blew up)");
  });

  it("makes no patch and restores the initial snapshot when maxCadTurns is 0", async () => {
    const harness = createHarness({
      results: { 0: gateWith(3) },
      patchVersions: [],
      maxCadTurns: 0,
    });
    const result = await runCadRepairLoop(harness.loopOptions);
    expect(result.ok).toBe(false);
    expect(result.turns).toBe(0);
    expect(result.stopReason).toBe("max_turns_exhausted");
    expect(harness.patches).toEqual([]);
    expect(harness.restores).toEqual([0]);
  });

  it("records stage, tool spans, metrics and errors through the tracer", async () => {
    const tracer = createRecordingTracer();
    const harness = createHarness({
      results: { 0: gateWith(3), 1: "throw", 2: gateWith(0) },
      patchVersions: [1, 2],
      maxCadTurns: 4,
      tracer,
    });
    const result = await runCadRepairLoop(harness.loopOptions);
    expect(result.ok).toBe(true);
    expect(tracer.stageSpans[0]).toEqual({
      stage: "cad",
      attrs: { "cad.max_turns": 4, "cad.feedback_mode": "v3_anchored" },
    });
    const tools = tracer.toolSpans.map((span) => span.toolName);
    expect(tools).toContain("cad.build_and_check");
    expect(tools).toContain("cad.propose_patch");
    expect(tools).toContain("cad.restore_snapshot");
    expect(tracer.errors).toHaveLength(1);
    expect(tracer.metrics.at(-1)).toEqual({
      "cad.turns": 2,
      "cad.passed": true,
      "cad.restored": false,
    });
  });
});
