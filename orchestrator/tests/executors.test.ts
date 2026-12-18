import { lstat, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createDefaultExecutors,
  parseSculptPlan,
  SCULPTS_DRY_RUN_TARGET,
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
      stageExecutors: createDefaultExecutors(make.run),
      ...overrides,
    };
  }

  it("dry run calls only the free sculpts dry-run target and passes", async () => {
    const make = fakeMake({ [SCULPTS_DRY_RUN_TARGET]: { output: sculptSummary(3, 0) } });
    const state = await runPipeline(options(make, { dryRun: true }));
    expect(state.status).toBe("passed");
    expect(make.calls.map((call) => call.target)).toEqual([SCULPTS_DRY_RUN_TARGET]);
    expect(make.calls[0]?.monument).toBe(MONUMENT);
    expect(make.calls[0]?.cwd).toBe(state.sandboxPath);
    expect(state.stages.init.summary).toBe(`Dry run: would run make monument/init MONUMENT=${MONUMENT}`);
    expect(state.stages.sculpts.status).toBe("passed");
    expect(state.stages.vlm_review.status).toBe("skipped");
    expect(state.metrics.meshyCreditsSpent).toBe(0);
  });

  it("links source node_modules into the copy sandbox", async () => {
    const make = fakeMake({ [SCULPTS_DRY_RUN_TARGET]: { output: sculptSummary(1, 0) } });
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
      "verify/all",
    ]);
    for (const stage of STAGE_ORDER) {
      expect(["passed", "skipped"]).toContain(state.stages[stage].status);
    }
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
