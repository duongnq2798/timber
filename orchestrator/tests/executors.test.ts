import { lstat, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createDefaultExecutors,
  DETAIL_DRY_RUN_TARGET,
  parseDetailPlan,
  parseSculptPlan,
  parseVlmPlan,
  SCULPTS_DRY_RUN_TARGET,
  STAGE_MAKE_TARGETS,
  VLM_REVIEW_DRY_RUN_TARGET,
  type MakeResult,
  type MakeRunner,
} from "../src/executors.js";
import { runPipeline, type RunPipelineOptions } from "../src/runner.js";
import { STAGE_ORDER, type LintReportSummary } from "../src/types.js";

const FIXED_NOW = new Date("2026-12-18T08:00:00.000Z");
const MONUMENT = "chua-mot-cot";

function sculptSummary(total: number, toGenerate: number): string {
  return [
    `Meshy sculpt plan for ${MONUMENT} (dry run; no API calls):`,
    `Summary: ${total} sculpt(s), ${toGenerate} to generate, ${total - toGenerate} to skip.`,
  ].join("\n");
}

function detailSummary(plannedCalls: number, estimatedCostUsd: number): string {
  return [
    `Detail stage ${MONUMENT} (dry-run) -> PASS`,
    `  model=gemini-3-pro-image-preview plannedCalls=${plannedCalls} nanoBananaCalls=0 ` +
      `estimatedCostUsd=$${estimatedCostUsd.toFixed(2)} cacheHits=0 budget=6 calls/$0.60`,
  ].join("\n");
}

function vlmSummary(renders: number, references: number, missingViews: number): string {
  return [
    `VLM review ${MONUMENT} (dry-run) -> PASS`,
    `  model=dry-run renders=${renders} references=${references} ` +
      `missingViews=${missingViews} calls=0`,
  ].join("\n");
}

interface FakeMake {
  run: MakeRunner;
  calls: Array<{ target: string; cwd: string; monument: string }>;
}

function fakeMake(responses: Record<string, Partial<MakeResult>> = {}): FakeMake {
  const calls: FakeMake["calls"] = [];
  const run: MakeRunner = async (target, cwd, monument) => {
    calls.push({ target, cwd, monument });
    const response = responses[target] ?? {};
    return { exitCode: response.exitCode ?? 0, output: response.output ?? `${target} ok` };
  };
  return { run, calls };
}

function failingLintReport(): LintReportSummary {
  return {
    monument: MONUMENT,
    ok: false,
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
    dimensions: [{ name: "pillarHeight", expected: 4, actual: 3, tolerance: 0.01, ok: false }],
  };
}

describe("parseSculptPlan", () => {
  it("reads the generate count and estimates credits", () => {
    expect(parseSculptPlan(sculptSummary(3, 2))).toEqual({
      needsMeshy: true,
      toGenerate: 2,
      estimatedCredits: 60,
      detail: "3 sculpt(s), 2 to generate",
    });
  });

  it("reports no Meshy need when every sculpt exists", () => {
    expect(parseSculptPlan(sculptSummary(3, 0))?.needsMeshy).toBe(false);
  });

  it("returns null when the summary line is missing", () => {
    expect(parseSculptPlan("")).toBeNull();
    expect(parseSculptPlan("Summary: lots of sculpts")).toBeNull();
  });
});

describe("parseDetailPlan", () => {
  it("reads planned calls and estimated cost", () => {
    expect(parseDetailPlan(detailSummary(2, 0.22))).toEqual({
      needsNanoBanana: true,
      plannedCalls: 2,
      estimatedCostUsd: 0.22,
      detail: "2 call(s), estimated $0.22",
    });
  });

  it("reports no Nano Banana need when zero calls are planned", () => {
    const plan = parseDetailPlan(detailSummary(0, 0));
    expect(plan?.needsNanoBanana).toBe(false);
    expect(plan?.plannedCalls).toBe(0);
  });

  it("returns null when the plan line is missing", () => {
    expect(parseDetailPlan("")).toBeNull();
    expect(parseDetailPlan("Detail stage (dry-run) -> PASS")).toBeNull();
  });
});

describe("parseVlmPlan", () => {
  it("reads render, reference and missing view counts", () => {
    expect(parseVlmPlan(vlmSummary(4, 3, 1))).toEqual({
      renders: 4,
      references: 3,
      missingViews: 1,
      detail: "4 render(s), 3 reference(s), 1 missing view(s)",
    });
  });

  it("returns null when the plan line is missing", () => {
    expect(parseVlmPlan("")).toBeNull();
    expect(parseVlmPlan("VLM review (dry-run) -> PASS")).toBeNull();
  });
});

describe("STAGE_MAKE_TARGETS", () => {
  it("maps all nine stages, including vlm_review, to real make targets", () => {
    expect(Object.keys(STAGE_MAKE_TARGETS).sort()).toEqual([...STAGE_ORDER].sort());
    expect(STAGE_MAKE_TARGETS.vlm_review).toBe("monument/vlm-review");
  });
});

describe("default executors in the pipeline", () => {
  let tmp: string;
  let source: string;
  let runsRoot: string;

  beforeEach(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), "timber-v3-executors-"));
    source = path.join(tmp, "source");
    runsRoot = path.join(tmp, "runs");
    await mkdir(path.join(source, "texture-pipeline", "node_modules"), { recursive: true });
    await mkdir(path.join(source, "model-builder"), { recursive: true });
    await writeFile(path.join(source, "Makefile"), "all:\n");
  });

  afterEach(async () => {
    await rm(tmp, { recursive: true, force: true });
  });

  function options(make: FakeMake, overrides: Partial<RunPipelineOptions> = {}) {
    return {
      monument: MONUMENT,
      runsRoot,
      sourceRoot: source,
      now: () => FIXED_NOW,
      runId: "run-1",
      stageExecutors: {
        ...createDefaultExecutors(make.run),
        // Fake make emits no GLBs. Exercise the real failure path separately below.
        silhouette_gate: async () => ({status: "passed" as const, summary: "fixture"}),
      },
      ...overrides,
    };
  }

  it("stops before texture when the CAD export is missing", async () => {
    const make = fakeMake({});
    const state = await runPipeline(options(make, {
      stageExecutors: createDefaultExecutors(make.run),
      fromStage: "silhouette_gate",
      toStage: "silhouette_gate",
    }));
    expect(state.stages.silhouette_gate.status).toBe("failed");
    expect(state.stages.silhouette_gate.error).toContain("No exported CAD");
  });

  async function writeDetailManifest(): Promise<void> {
    const dir = path.join(source, "data", "monuments");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${MONUMENT}.detail.json`), "{}\n");
  }

  it("dry run calls only the free sculpts and VLM dry-run targets and passes", async () => {
    const make = fakeMake({
      [SCULPTS_DRY_RUN_TARGET]: { output: sculptSummary(3, 0) },
      [VLM_REVIEW_DRY_RUN_TARGET]: { output: vlmSummary(4, 3, 1) },
    });
    const state = await runPipeline(options(make, { dryRun: true }));
    expect(state.status).toBe("passed");
    expect(make.calls.map((call) => call.target)).toEqual([
      SCULPTS_DRY_RUN_TARGET,
      VLM_REVIEW_DRY_RUN_TARGET,
    ]);
    expect(make.calls[0]?.monument).toBe(MONUMENT);
    expect(make.calls[0]?.cwd).toBe(state.sandboxPath);
    expect(state.stages.init.summary).toBe(`Dry run: would run make monument/init MONUMENT=${MONUMENT}`);
    expect(state.stages.sculpts.status).toBe("passed");
    expect(state.stages.detail.status).toBe("skipped");
    expect(state.stages.detail.summary).toBe(
      `No detail manifest for ${MONUMENT}; skipping Stage 6.5`,
    );
    expect(state.stages.vlm_review.status).toBe("passed");
    expect(state.stages.vlm_review.summary).toBe(
      "VLM dry-run: 4 render(s), 3 reference(s), 1 missing view(s), 0 API calls",
    );
    expect(state.metrics.meshyCreditsSpent).toBe(0);
    expect(state.metrics.vlmRounds).toBe(0);
  });

  it("passes detail at $0 when the dry-run plans zero paid calls", async () => {
    await writeDetailManifest();
    const make = fakeMake({
      [DETAIL_DRY_RUN_TARGET]: { output: detailSummary(0, 0) },
    });
    const state = await runPipeline(
      options(make, { fromStage: "detail", toStage: "detail" }),
    );
    expect(state.stages.detail.status).toBe("passed");
    expect(state.stages.detail.summary).toContain("0 call(s)");
    expect(make.calls.map((call) => call.target)).toEqual([DETAIL_DRY_RUN_TARGET]);
    expect(state.metrics.nanoBananaCalls).toBe(0);
    expect(state.metrics.detailCostUsd).toBe(0);
  });

  it("passes detail in dry-run without calling the paid target", async () => {
    await writeDetailManifest();
    const make = fakeMake({
      [DETAIL_DRY_RUN_TARGET]: { output: detailSummary(2, 0.22) },
    });
    const state = await runPipeline(
      options(make, { fromStage: "detail", toStage: "detail", dryRun: true }),
    );
    expect(state.stages.detail.status).toBe("passed");
    expect(state.stages.detail.summary).toMatch(/Dry run: 2 Nano Banana 3 call\(s\)/);
    expect(make.calls.map((call) => call.target)).toEqual([DETAIL_DRY_RUN_TARGET]);
    expect(state.metrics.nanoBananaCalls).toBe(0);
  });

  it("runs monument/detail after approval and records calls and cost", async () => {
    await writeDetailManifest();
    const make = fakeMake({
      [DETAIL_DRY_RUN_TARGET]: { output: detailSummary(2, 0.22) },
    });
    const state = await runPipeline(
      options(make, {
        fromStage: "detail",
        toStage: "detail",
        approveDetail: true,
      }),
    );
    expect(state.stages.detail.status).toBe("passed");
    expect(make.calls.map((call) => call.target)).toEqual([
      DETAIL_DRY_RUN_TARGET,
      DETAIL_DRY_RUN_TARGET,
      "monument/detail",
    ]);
    expect(state.metrics.nanoBananaCalls).toBe(2);
    expect(state.metrics.detailCostUsd).toBeCloseTo(0.22);
  });

  it("fails the detail stage when the dry-run prints no plan line", async () => {
    await writeDetailManifest();
    const make = fakeMake({
      [DETAIL_DRY_RUN_TARGET]: { output: "nothing useful" },
    });
    const state = await runPipeline(
      options(make, { fromStage: "detail", toStage: "detail" }),
    );
    expect(state.stages.detail.status).toBe("failed");
    expect(state.stages.detail.error).toMatch(/no "plannedCalls=" line/);
  });

  it("links source node_modules into the copy sandbox", async () => {
    const make = fakeMake({
      [SCULPTS_DRY_RUN_TARGET]: { output: sculptSummary(1, 0) },
      [VLM_REVIEW_DRY_RUN_TARGET]: { output: vlmSummary(4, 3, 1) },
    });
    const state = await runPipeline(options(make, { dryRun: true }));
    const link = path.join(state.sandboxPath, "texture-pipeline", "node_modules");
    expect((await lstat(link)).isSymbolicLink()).toBe(true);
  });

  it("runs every make target in order on a full run", async () => {
    const make = fakeMake({ [SCULPTS_DRY_RUN_TARGET]: { output: sculptSummary(3, 0) } });
    const state = await runPipeline(options(make));
    expect(state.status).toBe("passed");
    expect(make.calls.map((call) => call.target)).toEqual([
      "monument/research",
      "monument/init",
      "data/collect",
      "model/build",
      "texture/build",
      SCULPTS_DRY_RUN_TARGET,
      "monument/component-scan",
      "monument/vlm-review",
      "monument/review",
      "verify/all",
    ]);
    for (const stage of STAGE_ORDER) {
      expect(["passed", "skipped"]).toContain(state.stages[stage].status);
    }
    expect(state.stages.vlm_review.status).toBe("passed");
    expect(state.metrics.vlmRounds).toBe(1);
  });

  it("stops before overview approval if the component scan fails", async () => {
    const make = fakeMake({ "monument/component-scan": { exitCode: 1, output: "roofFinials: needs_cad_rebuild" } });
    const state = await runPipeline(options(make, { fromStage: "vlm_review", toStage: "verify", autoRollback: false }));
    expect(state.stages.vlm_review.status).toBe("failed");
    expect(state.stages.vlm_review.error).toContain("roofFinials");
    expect(make.calls.map((c) => c.target)).toEqual(["monument/component-scan"]);
  });

  it("fails the vlm_review stage when the live review exits non-zero", async () => {
    const make = fakeMake({
      "monument/vlm-review": {
        exitCode: 1,
        output: "VLM review chua-mot-cot (live) -> FAIL\n  [major] roof: gable open",
      },
    });
    const state = await runPipeline(
      options(make, { fromStage: "vlm_review", toStage: "vlm_review", autoRollback: false }),
    );
    expect(state.status).toBe("failed");
    expect(state.stages.vlm_review.status).toBe("failed");
    expect(state.stages.vlm_review.error).toMatch(/make monument\/vlm-review failed \(exit 1\)/);
    expect(state.stages.vlm_review.error).toContain("gable open");
    expect(state.metrics.vlmRounds).toBe(0);
  });

  it("fails the vlm_review dry run when no renders= plan line is printed", async () => {
    const make = fakeMake({
      [SCULPTS_DRY_RUN_TARGET]: { output: sculptSummary(3, 0) },
      [VLM_REVIEW_DRY_RUN_TARGET]: { output: "nothing useful" },
    });
    const state = await runPipeline(
      options(make, {
        fromStage: "vlm_review",
        toStage: "vlm_review",
        dryRun: true,
        autoRollback: false,
      }),
    );
    expect(state.status).toBe("failed");
    expect(state.stages.vlm_review.status).toBe("failed");
    expect(state.stages.vlm_review.error).toMatch(/no "renders=" line/);
  });

  it("stops at HITL Gate 1 without spending credits when sculpts are missing", async () => {
    const make = fakeMake({ [SCULPTS_DRY_RUN_TARGET]: { output: sculptSummary(3, 1) } });
    const state = await runPipeline(options(make, { fromStage: "sculpts", toStage: "sculpts" }));
    expect(state.status).toBe("awaiting_approval");
    expect(make.calls.map((call) => call.target)).not.toContain("sculpts/generate");
  });

  it("generates sculpts after approval and records the estimated credits", async () => {
    const make = fakeMake({ [SCULPTS_DRY_RUN_TARGET]: { output: sculptSummary(3, 1) } });
    const state = await runPipeline(
      options(make, { fromStage: "sculpts", toStage: "sculpts", approveMeshy: true }),
    );
    expect(state.stages.sculpts.status).toBe("passed");
    expect(make.calls.map((call) => call.target)).toContain("sculpts/generate");
    expect(state.metrics.meshyCreditsSpent).toBe(30);
  });

  it("fails the sculpts stage when the dry-run prints no summary", async () => {
    const make = fakeMake({ [SCULPTS_DRY_RUN_TARGET]: { output: "nothing useful" } });
    const state = await runPipeline(options(make, { fromStage: "sculpts", toStage: "sculpts" }));
    expect(state.stages.sculpts.status).toBe("failed");
    expect(state.stages.sculpts.error).toMatch(/no "Summary:" line/);
  });

  it("fails a stage with the make exit code and scrubbed output", async () => {
    const make = fakeMake({
      "data/collect": { exitCode: 2, output: "NEXUS_API_KEY=fw_secretvalue1234567890 rejected" },
    });
    const state = await runPipeline(options(make, { toStage: "extract", autoRollback: false }));
    expect(state.status).toBe("failed");
    expect(state.stages.extract.error).toMatch(/make data\/collect failed \(exit 2\)/);
    expect(state.stages.extract.error).not.toContain("fw_secretvalue1234567890");
  });

  it("returns anchored lint feedback when the CAD build fails", async () => {
    const reportDir = path.join(source, "model-builder", "out", MONUMENT);
    await mkdir(reportDir, { recursive: true });
    await writeFile(path.join(reportDir, "lint-report.json"), JSON.stringify(failingLintReport()));
    const make = fakeMake({ "model/build": { exitCode: 1, output: "lint failed" } });
    const state = await runPipeline(
      options(make, { fromStage: "cad", toStage: "cad", autoRollback: false }),
    );
    expect(state.stages.cad.status).toBe("failed");
    expect(state.stages.cad.error).toContain("pillarHeight");
  });

  it("falls back to raw output when the lint report is not valid JSON", async () => {
    const reportDir = path.join(source, "model-builder", "out", MONUMENT);
    await mkdir(reportDir, { recursive: true });
    await writeFile(path.join(reportDir, "lint-report.json"), "{not json");
    const make = fakeMake({ "model/build": { exitCode: 1, output: "tsc error TS2322" } });
    const state = await runPipeline(
      options(make, { fromStage: "cad", toStage: "cad", autoRollback: false }),
    );
    expect(state.stages.cad.error).toContain("tsc error TS2322");
  });
});
