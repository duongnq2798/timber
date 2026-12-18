import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createDefaultExecutors,
  loadEnvFile,
  parseCliArgs,
} from "../src/cli.js";
import {
  runPipeline,
  type MeshyPlanSummary,
  type RunPipelineOptions,
  type StageContext,
  type StageExecutor,
  type StageExecutors,
} from "../src/runner.js";
import { loadRunState, runStateFile } from "../src/state.js";
import {
  STAGE_ORDER,
  type RunState,
  type SpanAttributes,
  type StageName,
  type TraceRecorder,
} from "../src/types.js";

const FIXED_NOW = new Date("2026-12-18T08:00:00.000Z");

async function exists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

function recordingExecutors(
  calls: StageName[],
  overrides: Partial<Record<StageName, StageExecutor>> = {},
): StageExecutors {
  const executors: StageExecutors = {};
  for (const stage of STAGE_ORDER) {
    executors[stage] = async (ctx) => {
      calls.push(stage);
      const override = overrides[stage];
      if (override !== undefined) return await override(ctx);
      return { status: "passed", summary: `${stage} ok` };
    };
  }
  return executors;
}

function sculptsExecutor(
  plan: MeshyPlanSummary,
  calls: string[],
  creditsSpent = 0,
): StageExecutor {
  return async (ctx: StageContext) => {
    calls.push(ctx.dryRun ? "dry" : "run");
    if (ctx.dryRun) return { status: "passed", summary: "dry-run plan", meshy: plan };
    return {
      status: "passed",
      summary: "generated sculpts",
      metrics: { meshyCreditsSpent: creditsSpent },
    };
  };
}

interface SpyTracer extends TraceRecorder {
  runSpans: number;
  stageSpans: StageName[];
  metrics: SpanAttributes[];
  errors: unknown[];
  flushes: number;
}

function createSpyTracer(): SpyTracer {
  const spy: SpyTracer = {
    runSpans: 0,
    stageSpans: [],
    metrics: [],
    errors: [],
    flushes: 0,
    async withRunSpan(meta, fn) {
      spy.runSpans += 1;
      void meta;
      return await fn();
    },
    async withStageSpan(stage, attrs, fn) {
      void attrs;
      spy.stageSpans.push(stage);
      return await fn();
    },
    async withToolSpan(_toolName, _input, fn) {
      return (await fn()).result;
    },
    recordMetrics(attrs) {
      spy.metrics.push(attrs);
    },
    captureError(err) {
      spy.errors.push(err);
    },
    async flush() {
      spy.flushes += 1;
      return true;
    },
  };
  return spy;
}

describe("runner", () => {
  let tmp: string;
  let source: string;
  let runsRoot: string;

  beforeEach(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), "timber-v3-runner-"));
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
      monument: "chua-mot-cot",
      runsRoot,
      sourceRoot: source,
      now: () => FIXED_NOW,
      ...overrides,
    };
  }

  it("runs all stages in order, checkpoints state and finishes as passed", async () => {
    const calls: StageName[] = [];
    const state = await runPipeline(
      baseOptions({
        runId: "run-full",
        stageExecutors: recordingExecutors(calls, {
          cad: async () => ({
            status: "passed",
            summary: "cad built",
            artifacts: ["out/model.glb"],
            metrics: { totalToolCalls: 3, totalInputTokens: 100 },
          }),
        }),
      }),
    );
    expect(calls).toEqual([...STAGE_ORDER]);
    expect(state.status).toBe("passed");
    expect(state.runId).toBe("run-full");
    for (const stage of STAGE_ORDER) {
      expect(state.stages[stage].status).toBe("passed");
      expect(state.stages[stage].attempts).toBe(1);
      expect(state.stages[stage].finishedAt).toBe(FIXED_NOW.toISOString());
    }
    expect(state.stages.cad.artifacts).toEqual(["out/model.glb"]);
    expect(state.metrics.totalToolCalls).toBe(3);
    expect(state.metrics.totalInputTokens).toBe(100);
    const persisted = await loadRunState(runsRoot, "chua-mot-cot", "run-full");
    expect(persisted).toEqual(state);
    expect(await exists(state.sandboxPath)).toBe(true);
  });

  it("runs only fromStage..toStage and leaves the run resumable", async () => {
    const calls: StageName[] = [];
    const state = await runPipeline(
      baseOptions({
        runId: "run-partial",
        fromStage: "cad",
        toStage: "vlm_review",
        stageExecutors: recordingExecutors(calls),
      }),
    );
    expect(calls).toEqual(["cad", "texture", "sculpts", "vlm_review"]);
    expect(state.status).toBe("running");
    expect(state.stages.init.status).toBe("pending");
    expect(state.stages.verify.status).toBe("pending");
    expect(state.stages.cad.status).toBe("passed");
  });

  it("resume latest skips stages already passed", async () => {
    const firstCalls: StageName[] = [];
    const first = await runPipeline(
      baseOptions({
        runId: "run-resume",
        toStage: "cad",
        stageExecutors: recordingExecutors(firstCalls),
      }),
    );
    expect(firstCalls).toEqual(["init", "extract", "cad"]);

    const secondCalls: StageName[] = [];
    const resumed = await runPipeline(
      baseOptions({
        resume: "latest",
        stageExecutors: recordingExecutors(secondCalls),
      }),
    );
    expect(secondCalls).toEqual(["texture", "sculpts", "vlm_review", "verify"]);
    expect(resumed.runId).toBe("run-resume");
    expect(resumed.status).toBe("passed");
    expect(resumed.stages.cad.attempts).toBe(1);
    expect(resumed.stages.texture.attempts).toBe(1);
  });

  it("resume accepts an explicit run id and fails clearly when it is missing", async () => {
    await runPipeline(
      baseOptions({
        runId: "run-explicit",
        toStage: "init",
        stageExecutors: recordingExecutors([]),
      }),
    );
    const calls: StageName[] = [];
    const resumed = await runPipeline(
      baseOptions({
        resume: "run-explicit",
        fromStage: "extract",
        toStage: "extract",
        stageExecutors: recordingExecutors(calls),
      }),
    );
    expect(calls).toEqual(["extract"]);
    expect(resumed.runId).toBe("run-explicit");
    await expect(
      runPipeline(
        baseOptions({
          resume: "missing-run",
          stageExecutors: recordingExecutors([]),
        }),
      ),
    ).rejects.toThrow(/Cannot read run state/);
    await expect(
      runPipeline(
        baseOptions({
          monument: "no-such-monument",
          resume: true,
          stageExecutors: recordingExecutors([]),
        }),
      ),
    ).rejects.toThrow(/No previous run to resume/);
  });

  it("recreates a missing copy sandbox when resuming", async () => {
    const first = await runPipeline(
      baseOptions({
        runId: "run-recreate",
        toStage: "init",
        stageExecutors: recordingExecutors([]),
      }),
    );
    await rm(first.sandboxPath, { recursive: true, force: true });
    const calls: StageName[] = [];
    const resumed = await runPipeline(
      baseOptions({
        resume: "run-recreate",
        fromStage: "extract",
        toStage: "extract",
        stageExecutors: recordingExecutors(calls),
      }),
    );
    expect(calls).toEqual(["extract"]);
    expect(await exists(resumed.sandboxPath)).toBe(true);
    expect(
      await readFile(path.join(resumed.sandboxPath, "model-builder", "model.json"), "utf8"),
    ).toBe("{\"v\":1}\n");
  });

  describe("HITL Gate 1 at sculpts", () => {
    it("stops at awaiting_approval when new sculpts need Meshy without approval", async () => {
      const calls: StageName[] = [];
      const sculptCalls: string[] = [];
      const state = await runPipeline(
        baseOptions({
          runId: "run-hitl",
          fromStage: "sculpts",
          toStage: "sculpts",
          stageExecutors: recordingExecutors(calls, {
            sculpts: sculptsExecutor(
              { needsMeshy: true, toGenerate: 3, estimatedCredits: 60 },
              sculptCalls,
              60,
            ),
          }),
        }),
      );
      expect(sculptCalls).toEqual(["dry"]);
      expect(state.status).toBe("awaiting_approval");
      expect(state.stages.sculpts.status).toBe("awaiting_approval");
      expect(state.stages.sculpts.summary).toContain("3 sculpt(s)");
      expect(state.stages.sculpts.summary).toContain("60 credits");
      expect(state.stages.sculpts.summary).toContain("--approve-meshy");
      expect(state.metrics.meshyCreditsSpent).toBe(0);
      expect(await exists(state.sandboxPath)).toBe(true);
      const persisted = await loadRunState(runsRoot, "chua-mot-cot", "run-hitl");
      expect(persisted.status).toBe("awaiting_approval");
    });

    it("generates after resuming with --approve-meshy and records credits", async () => {
      const sculptCalls: string[] = [];
      const plan = { needsMeshy: true, toGenerate: 2, estimatedCredits: 40 };
      await runPipeline(
        baseOptions({
          runId: "run-approve",
          fromStage: "sculpts",
          toStage: "sculpts",
          stageExecutors: recordingExecutors([], {
            sculpts: sculptsExecutor(plan, sculptCalls, 40),
          }),
        }),
      );
      const resumed = await runPipeline(
        baseOptions({
          resume: "run-approve",
          fromStage: "sculpts",
          toStage: "sculpts",
          approveMeshy: true,
          stageExecutors: recordingExecutors([], {
            sculpts: sculptsExecutor(plan, sculptCalls, 40),
          }),
        }),
      );
      expect(sculptCalls).toEqual(["dry", "dry", "run"]);
      // Only the sculpts stage was requested, so the run stays resumable.
      expect(resumed.status).toBe("running");
      expect(resumed.stages.sculpts.status).toBe("passed");
      expect(resumed.stages.sculpts.attempts).toBe(2);
      expect(resumed.metrics.meshyCreditsSpent).toBe(40);
    });

    it("blocks even with approval when estimated credits exceed the remaining budget", async () => {
      const sculptCalls: string[] = [];
      const state = await runPipeline(
        baseOptions({
          runId: "run-budget-gate",
          fromStage: "sculpts",
          toStage: "sculpts",
          approveMeshy: true,
          budget: { maxMeshyCredits: 50 },
          stageExecutors: recordingExecutors([], {
            sculpts: sculptsExecutor(
              { needsMeshy: true, toGenerate: 3, estimatedCredits: 90 },
              sculptCalls,
              90,
            ),
          }),
        }),
      );
      expect(sculptCalls).toEqual(["dry"]);
      expect(state.status).toBe("awaiting_approval");
      expect(state.stages.sculpts.summary).toMatch(/remaining budget/i);
      expect(state.stages.sculpts.summary).toContain("50 credits");
    });

    it("estimates credits from the sculpt count when the executor gives no figure", async () => {
      const sculptCalls: string[] = [];
      const state = await runPipeline(
        baseOptions({
          runId: "run-estimate",
          fromStage: "sculpts",
          toStage: "sculpts",
          budget: { maxMeshyCredits: 10 },
          stageExecutors: recordingExecutors([], {
            sculpts: sculptsExecutor({ toGenerate: 1 }, sculptCalls),
          }),
        }),
      );
      expect(sculptCalls).toEqual(["dry"]);
      expect(state.status).toBe("awaiting_approval");
      expect(state.stages.sculpts.summary).toContain("~30 credits");
    });

    it("passes without generating when the dry run finds no new sculpts", async () => {
      const sculptCalls: string[] = [];
      const state = await runPipeline(
        baseOptions({
          runId: "run-nothing",
          fromStage: "sculpts",
          toStage: "sculpts",
          stageExecutors: recordingExecutors([], {
            sculpts: sculptsExecutor({ needsMeshy: false, toGenerate: 0 }, sculptCalls),
          }),
        }),
      );
      expect(sculptCalls).toEqual(["dry"]);
      expect(state.status).toBe("running");
      expect(state.stages.sculpts.status).toBe("passed");
    });

    it("with --dry-run and approval, stops after the dry-run plan without generating", async () => {
      const sculptCalls: string[] = [];
      const state = await runPipeline(
        baseOptions({
          runId: "run-dry",
          fromStage: "sculpts",
          toStage: "sculpts",
          dryRun: true,
          approveMeshy: true,
          stageExecutors: recordingExecutors([], {
            sculpts: sculptsExecutor(
              { needsMeshy: true, toGenerate: 2, estimatedCredits: 60 },
              sculptCalls,
              60,
            ),
          }),
        }),
      );
      expect(sculptCalls).toEqual(["dry"]);
      expect(state.status).toBe("running");
      expect(state.stages.sculpts.status).toBe("passed");
      expect(state.stages.sculpts.summary).toMatch(/Dry run/);
      expect(state.metrics.meshyCreditsSpent).toBe(0);
    });
  });

  describe("failure and rollback", () => {
    it("rolls the sandbox back and records rolled_back when a stage throws", async () => {
      const calls: StageName[] = [];
      const tracer = createSpyTracer();
      const state = await runPipeline(
        baseOptions({
          runId: "run-fail",
          stageExecutors: recordingExecutors(calls, {
            cad: async () => {
              throw new Error("sculta lint failed");
            },
          }),
          tracer,
        }),
      );
      expect(calls).toEqual(["init", "extract", "cad"]);
      expect(state.status).toBe("rolled_back");
      expect(state.stages.cad.status).toBe("failed");
      expect(state.stages.cad.error).toBe("sculta lint failed");
      expect(state.stages.texture.status).toBe("pending");
      expect(await exists(state.sandboxPath)).toBe(false);
      expect(await exists(path.join(source, "model-builder", "model.json"))).toBe(true);
      expect(tracer.errors.length).toBeGreaterThan(0);
      const persisted = await loadRunState(runsRoot, "chua-mot-cot", "run-fail");
      expect(persisted.status).toBe("rolled_back");
      expect(await exists(runStateFile(runsRoot, "chua-mot-cot", "run-fail"))).toBe(true);
    });

    it("keeps the sandbox and records failed when autoRollback is off", async () => {
      const state = await runPipeline(
        baseOptions({
          runId: "run-norollback",
          autoRollback: false,
          stageExecutors: recordingExecutors([], {
            init: async () => ({ status: "failed", error: "init broke" }),
          }),
        }),
      );
      expect(state.status).toBe("failed");
      expect(state.stages.init.status).toBe("failed");
      expect(state.stages.init.error).toBe("init broke");
      expect(await exists(state.sandboxPath)).toBe(true);
    });

    it("fails and rolls back when a stage reports more Meshy credits than allowed", async () => {
      const state = await runPipeline(
        baseOptions({
          runId: "run-credit-cap",
          budget: { maxMeshyCredits: 25 },
          stageExecutors: recordingExecutors([], {
            sculpts: async () => ({
              status: "passed",
              metrics: { meshyCreditsSpent: 40 },
            }),
          }),
        }),
      );
      expect(state.status).toBe("rolled_back");
      expect(state.stages.sculpts.status).toBe("failed");
      expect(state.stages.sculpts.error).toMatch(/maxMeshyCredits \(25\)/);
      expect(state.metrics.meshyCreditsSpent).toBe(40);
      expect(await exists(state.sandboxPath)).toBe(false);
    });

    it("fails and rolls back when a stage exceeds maxStageDurationMs", async () => {
      let tick = 0;
      const now = () => new Date(FIXED_NOW.getTime() + tick++ * 1000);
      const state = await runPipeline(
        baseOptions({
          runId: "run-duration",
          budget: { maxStageDurationMs: 500 },
          now,
          stageExecutors: recordingExecutors([]),
        }),
      );
      expect(state.status).toBe("rolled_back");
      expect(state.stages.init.status).toBe("failed");
      expect(state.stages.init.error).toMatch(/maxStageDurationMs/);
    });

    it("fails fast when a stage has no registered executor", async () => {
      const state = await runPipeline(
        baseOptions({
          runId: "run-noexec",
          stageExecutors: { init: async () => ({ status: "passed" }) },
        }),
      );
      expect(state.status).toBe("rolled_back");
      expect(state.stages.extract.status).toBe("failed");
      expect(state.stages.extract.error).toMatch(
        /No stage executor registered for stage "extract"/,
      );
    });

    it("treats an executor that returns awaiting_approval as a clean stop", async () => {
      const state = await runPipeline(
        baseOptions({
          runId: "run-await",
          stageExecutors: recordingExecutors([], {
            vlm_review: async () => ({
              status: "awaiting_approval",
              summary: "needs human review",
            }),
          }),
        }),
      );
      expect(state.status).toBe("awaiting_approval");
      expect(state.stages.vlm_review.summary).toBe("needs human review");
      expect(await exists(state.sandboxPath)).toBe(true);
    });
  });

  it("rejects invalid stage ranges before creating a run", async () => {
    await expect(
      runPipeline(
        baseOptions({
          fromStage: "verify",
          toStage: "cad",
          stageExecutors: recordingExecutors([]),
        }),
      ),
    ).rejects.toThrow(/comes before/);
    await expect(
      runPipeline(
        baseOptions({
          fromStage: "bogus" as StageName,
          stageExecutors: recordingExecutors([]),
        }),
      ),
    ).rejects.toThrow(/Unknown --from stage/);
  });

  it("traces the run, every executed stage and its metrics", async () => {
    const tracer = createSpyTracer();
    await runPipeline(
      baseOptions({
        runId: "run-trace",
        fromStage: "init",
        toStage: "extract",
        tracer,
        stageExecutors: recordingExecutors([]),
      }),
    );
    expect(tracer.runSpans).toBe(1);
    expect(tracer.stageSpans).toEqual(["init", "extract"]);
    expect(tracer.metrics.length).toBe(2);
    expect(tracer.metrics[0]?.["timber.stage"]).toBe("init");
    expect(tracer.flushes).toBe(1);
  });

  it("default fallback executors mark every stage skipped without claiming real work", async () => {
    const state = await runPipeline(
      baseOptions({
        runId: "run-fallback",
        stageExecutors: createDefaultExecutors(),
      }),
    );
    expect(state.status).toBe("passed");
    for (const stage of STAGE_ORDER) {
      expect(state.stages[stage].status).toBe("skipped");
      expect(state.stages[stage].summary).toMatch(/Wave 1 fallback/);
    }
  });
});

describe("cli parsing", () => {
  it("parses every supported flag", () => {
    const options = parseCliArgs([
      "--monument",
      "chua-mot-cot",
      "--from",
      "cad",
      "--to=sculpts",
      "--resume",
      "run-42",
      "--dry-run",
      "--approve-meshy",
      "--max-cad-turns",
      "5",
      "--max-vlm-rounds",
      "2",
      "--max-meshy-credits",
      "40",
    ]);
    expect(options).toEqual({
      monument: "chua-mot-cot",
      fromStage: "cad",
      toStage: "sculpts",
      resume: true,
      resumeRunId: "run-42",
      dryRun: true,
      approveMeshy: true,
      maxCadTurns: 5,
      maxVlmRounds: 2,
      maxMeshyCredits: 40,
      verifySentry: false,
      help: false,
    });
  });

  it("treats a bare --resume as latest and accepts --resume=<id>", () => {
    const latest = parseCliArgs(["--monument", "m", "--resume"]);
    expect(latest.resume).toBe(true);
    expect(latest.resumeRunId).toBeUndefined();
    const explicit = parseCliArgs(["--monument", "m", "--resume=run-9"]);
    expect(explicit.resumeRunId).toBe("run-9");
  });

  it("allows --verify-sentry and --help without --monument", () => {
    expect(parseCliArgs(["--verify-sentry"]).verifySentry).toBe(true);
    expect(parseCliArgs(["--help"]).help).toBe(true);
  });

  it("rejects missing monument, unknown flags, bad stages and bad numbers", () => {
    expect(() => parseCliArgs([])).toThrow(/--monument/);
    expect(() => parseCliArgs(["--monument", "m", "--bogus"])).toThrow(/Unknown option/);
    expect(() => parseCliArgs(["--monument", "m", "--from", "nope"])).toThrow(/Invalid stage/);
    expect(() => parseCliArgs(["--monument", "m", "--max-cad-turns", "0"])).toThrow(/>= 1/);
    expect(() => parseCliArgs(["--monument", "m", "--max-vlm-rounds", "abc"])).toThrow(
      /integer/,
    );
    expect(() => parseCliArgs(["--monument"])).toThrow(/requires a value/);
  });

  it("allows zero max meshy credits", () => {
    expect(parseCliArgs(["--monument", "m", "--max-meshy-credits", "0"]).maxMeshyCredits).toBe(0);
  });

  it("loadEnvFile loads keys, keeps existing env and never exposes values", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "timber-v3-env-"));
    try {
      const file = path.join(dir, ".env");
      await writeFile(
        file,
        [
          "# comment",
          "SENTRY_DSN=https://abc@example.invalid/1",
          "export MESHY_API_KEY='msy_test_value'",
          "NEXUS_API_KEY=\"fw_quoted\"",
          "EXISTING=from-file",
          "not a valid line",
        ].join("\n"),
        "utf8",
      );
      const env: NodeJS.ProcessEnv = { EXISTING: "from-env" };
      const keys = loadEnvFile(file, env);
      expect(keys).toEqual(["SENTRY_DSN", "MESHY_API_KEY", "NEXUS_API_KEY"]);
      expect(keys.join(",")).not.toContain("msy_");
      expect(env.SENTRY_DSN).toBe("https://abc@example.invalid/1");
      expect(env.MESHY_API_KEY).toBe("msy_test_value");
      expect(env.NEXUS_API_KEY).toBe("fw_quoted");
      expect(env.EXISTING).toBe("from-env");
      expect(loadEnvFile(path.join(dir, "missing.env"), env)).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("RunState type usage", () => {
  it("exposes a status union usable in assertions", () => {
    const status: RunState["status"] = "awaiting_approval";
    expect(status).toBe("awaiting_approval");
  });
});
