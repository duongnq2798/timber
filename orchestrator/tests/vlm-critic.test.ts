import { describe, expect, it } from "vitest";
import {
  buildVlmCriticPrompt,
  DEFAULT_MAX_VLM_ROUNDS,
  hasBlockingDefects,
  missingRequiredVlmViews,
  parseVlmCritiqueResponse,
  REQUIRED_VLM_VIEWS,
  runVlmCritiqueLoop,
} from "../src/vlm-critic";
import type { VlmCritiqueLoopOptions } from "../src/vlm-critic";
import type {
  SpanAttributes,
  StageName,
  ToolSpanOutcome,
  TraceRecorder,
  VlmCritiqueResult,
} from "../src/types";

const PASSING: VlmCritiqueResult = {
  pass: true,
  score: 9,
  summary: "Renders match the reference in all views.",
  defects: [],
};

const BLOCKED: VlmCritiqueResult = {
  pass: false,
  score: 4,
  summary: "Roof silhouette is wrong and one ornament floats.",
  defects: [
    {
      part: "roofTiles",
      severity: "blocker",
      issue: "roof curve is flat instead of sweeping",
      fix: "raise the eave curve and extend roofTiles overhang",
    },
    {
      part: "ridgeOrnament",
      severity: "major",
      issue: "ornament floats above the ridge",
      fix: "lower ridgeOrnament to touch roofTiles",
    },
  ],
};

const MINOR_ONLY: VlmCritiqueResult = {
  pass: true,
  score: 8,
  summary: "Close match with one polish issue.",
  defects: [
    {
      part: "gate",
      severity: "minor",
      issue: "gate leaf color is slightly too dark",
      fix: "lighten the gate material",
    },
  ],
};

function createRecordingTracer(): TraceRecorder & {
  stageSpans: Array<{ stage: StageName; attrs: SpanAttributes }>;
  toolSpans: Array<{ toolName: string; input: Record<string, unknown> }>;
  metrics: SpanAttributes[];
  errors: Array<{ err: unknown; context?: Record<string, unknown> }>;
} {
  const tracer = {
    stageSpans: [] as Array<{ stage: StageName; attrs: SpanAttributes }>,
    toolSpans: [] as Array<{ toolName: string; input: Record<string, unknown> }>,
    metrics: [] as SpanAttributes[],
    errors: [] as Array<{ err: unknown; context?: Record<string, unknown> }>,
    async withRunSpan<T>(
      _meta: { runId: string; monument: string; mode: string },
      fn: () => Promise<T>,
    ): Promise<T> {
      return fn();
    },
    async withStageSpan<T>(
      stage: StageName,
      attrs: SpanAttributes,
      fn: () => Promise<T>,
    ): Promise<T> {
      tracer.stageSpans.push({ stage, attrs });
      return fn();
    },
    async withToolSpan<T>(
      toolName: string,
      input: Record<string, unknown>,
      fn: () => Promise<ToolSpanOutcome<T>>,
    ): Promise<T> {
      tracer.toolSpans.push({ toolName, input });
      const outcome = await fn();
      return outcome.result;
    },
    recordMetrics(attrs: SpanAttributes): void {
      tracer.metrics.push(attrs);
    },
    captureError(err: unknown, context?: Record<string, unknown>): void {
      tracer.errors.push({ err, context });
    },
    async flush(): Promise<boolean> {
      return true;
    },
  };
  return tracer;
}

interface LoopHarnessOptions {
  responses: Array<string | "throw">;
  maxVlmRounds?: number;
  tracer?: TraceRecorder;
}

function createLoopHarness(options: LoopHarnessOptions) {
  const renders: number[] = [];
  const evaluates: Array<{ prompt: string; round: number }> = [];
  const fixes: Array<{ critique: VlmCritiqueResult; round: number }> = [];
  const loopOptions: VlmCritiqueLoopOptions = {
    runId: "run-1",
    monument: "chua-mot-cot",
    maxVlmRounds: options.maxVlmRounds,
    tracer: options.tracer,
    render: async (round) => {
      renders.push(round);
      return {
        viewLabels: [`front-${round}`, "side", "back", "top"],
        artifacts: [`render-${round}-front.png`],
      };
    },
    evaluate: async (input) => {
      evaluates.push({ prompt: input.prompt, round: input.round });
      const response = options.responses[input.round - 1] ?? JSON.stringify(PASSING);
      if (response === "throw") throw new Error(`evaluate failed in round ${input.round}`);
      return response;
    },
    applyFix: async (critique, round) => {
      fixes.push({ critique, round });
    },
  };
  return { renders, evaluates, fixes, loopOptions };
}

describe("buildVlmCriticPrompt", () => {
  it("names the monument and every view label", () => {
    const prompt = buildVlmCriticPrompt("chua-mot-cot", ["front", "side", "back", "top"]);
    expect(prompt).toContain("chua-mot-cot");
    expect(prompt).toContain("- front");
    expect(prompt).toContain("- side");
    expect(prompt).toContain("- back");
    expect(prompt).toContain("- top");
  });

  it("keeps the critic context clean and demands strict JSON", () => {
    const prompt = buildVlmCriticPrompt("chua-mot-cot", ["front"]);
    expect(prompt).toContain("independent VLM Critic");
    expect(prompt).toContain("did not build the 3D model");
    expect(prompt).toContain("Respond with ONE JSON object");
    expect(prompt).toContain('"severity": "blocker" | "major" | "minor"');
    expect(prompt).toContain('"pass": boolean');
  });

  it("handles an empty view list", () => {
    const prompt = buildVlmCriticPrompt("chua-mot-cot", []);
    expect(prompt).toContain("(no views supplied)");
  });

  it("carries the five-item defect checklist derived from production bugs", () => {
    const prompt = buildVlmCriticPrompt("chua-mot-cot", [...REQUIRED_VLM_VIEWS]);
    expect(prompt).toContain("Doorway / walkway clearance");
    expect(prompt).toContain("Roof gable closure & beam junctions");
    expect(prompt).toContain("Top-down shadow hygiene");
    expect(prompt).toContain("exactly one unclipped physical shadow");
    expect(prompt).toContain("zero ghost shadows");
    expect(prompt).toContain("Heritage PBR fidelity");
    expect(prompt).toContain("Clean museum UI");
    expect(prompt).toContain("no dev badges");
    expect(prompt).toContain("no marketing or AI explainer cards");
    expect(prompt).toContain("Required views: " + REQUIRED_VLM_VIEWS.join(", "));
  });
});

describe("REQUIRED_VLM_VIEWS and missingRequiredVlmViews", () => {
  it("requires the five production views in order", () => {
    expect([...REQUIRED_VLM_VIEWS]).toEqual([
      "hero_3_4",
      "front_doorway",
      "roof_gable_closeup",
      "topdown_shadow",
      "heritage_pbr",
    ]);
  });

  it("reports every view missing when no view was rendered", () => {
    expect(missingRequiredVlmViews([])).toEqual([...REQUIRED_VLM_VIEWS]);
  });

  it("reports only the views that are absent", () => {
    expect(missingRequiredVlmViews(["hero_3_4", "topdown_shadow"])).toEqual([
      "front_doorway",
      "roof_gable_closeup",
      "heritage_pbr",
    ]);
  });

  it("treats labels case- and whitespace-insensitively", () => {
    const labels = [" Hero_3_4 ", "FRONT_DOORWAY", "roof_gable_closeup", "topdown_shadow", "heritage_pbr"];
    expect(missingRequiredVlmViews(labels)).toEqual([]);
  });

  it("ignores extra non-required views", () => {
    expect(missingRequiredVlmViews([...REQUIRED_VLM_VIEWS, "side_extra"])).toEqual([]);
  });
});

describe("parseVlmCritiqueResponse", () => {
  it("parses a bare JSON object", () => {
    expect(parseVlmCritiqueResponse(JSON.stringify(BLOCKED))).toEqual(BLOCKED);
  });

  it("parses a JSON object inside a markdown fence", () => {
    const fenced = `Here is my review:\n\`\`\`json\n${JSON.stringify(BLOCKED)}\n\`\`\`\n`;
    expect(parseVlmCritiqueResponse(fenced)).toEqual(BLOCKED);
  });

  it("parses a fenced JSON object without a language tag", () => {
    const fenced = `\`\`\`\n${JSON.stringify(PASSING)}\n\`\`\``;
    expect(parseVlmCritiqueResponse(fenced)).toEqual(PASSING);
  });

  it("parses JSON surrounded by prose", () => {
    const text = `Review done. ${JSON.stringify(MINOR_ONLY)} Thanks.`;
    expect(parseVlmCritiqueResponse(text)).toEqual(MINOR_ONLY);
  });

  it("throws when no JSON object is present", () => {
    expect(() => parseVlmCritiqueResponse("looks fine to me")).toThrow(
      "did not contain a JSON object",
    );
    expect(() => parseVlmCritiqueResponse("   ")).toThrow("did not contain a JSON object");
  });

  it("throws a clear error on malformed JSON", () => {
    expect(() => parseVlmCritiqueResponse('{"pass": true, "score": }')).toThrow(
      "not valid JSON",
    );
  });

  it("throws when the JSON violates the schema", () => {
    const badScore = JSON.stringify({ ...PASSING, score: 11 });
    expect(() => parseVlmCritiqueResponse(badScore)).toThrow(
      "failed VlmCritiqueResultSchema",
    );
    const badSeverity = JSON.stringify({
      ...PASSING,
      defects: [{ part: "gate", severity: "critical", issue: "x", fix: "y" }],
    });
    expect(() => parseVlmCritiqueResponse(badSeverity)).toThrow(
      "failed VlmCritiqueResultSchema",
    );
    expect(() => parseVlmCritiqueResponse('{"pass": true}')).toThrow(
      "failed VlmCritiqueResultSchema",
    );
  });
});

describe("hasBlockingDefects", () => {
  it("is false only when pass is true and no blocker/major defect exists", () => {
    expect(hasBlockingDefects(PASSING)).toBe(false);
    expect(hasBlockingDefects(MINOR_ONLY)).toBe(false);
  });

  it("is true when pass is false even with no defects", () => {
    expect(hasBlockingDefects({ ...PASSING, pass: false })).toBe(true);
  });

  it("is true when a blocker or major defect exists even if pass is true", () => {
    expect(hasBlockingDefects({ ...MINOR_ONLY, defects: [BLOCKED.defects[0]!] })).toBe(true);
    expect(hasBlockingDefects({ ...MINOR_ONLY, defects: [BLOCKED.defects[1]!] })).toBe(true);
  });
});

describe("runVlmCritiqueLoop", () => {
  it("passes in one round without applying a fix", async () => {
    const harness = createLoopHarness({ responses: [JSON.stringify(PASSING)] });
    const result = await runVlmCritiqueLoop(harness.loopOptions);
    expect(result.passed).toBe(true);
    expect(result.rounds).toBe(1);
    expect(result.stopReason).toBe("passed");
    expect(result.critique).toEqual(PASSING);
    expect(harness.renders).toEqual([1]);
    expect(harness.evaluates).toHaveLength(1);
    expect(harness.fixes).toEqual([]);
  });

  it("stops early once only minor defects remain", async () => {
    const harness = createLoopHarness({ responses: [JSON.stringify(MINOR_ONLY)] });
    const result = await runVlmCritiqueLoop(harness.loopOptions);
    expect(result.passed).toBe(true);
    expect(result.rounds).toBe(1);
    expect(harness.fixes).toEqual([]);
  });

  it("applies fixes and stops early when a later round has no blocking defect", async () => {
    const harness = createLoopHarness({
      responses: [JSON.stringify(BLOCKED), JSON.stringify(PASSING)],
      maxVlmRounds: 5,
    });
    const result = await runVlmCritiqueLoop(harness.loopOptions);
    expect(result.passed).toBe(true);
    expect(result.rounds).toBe(2);
    expect(result.stopReason).toBe("passed");
    expect(harness.renders).toEqual([1, 2]);
    expect(harnessFixRounds(harness)).toEqual([1]);
    expect(harness.fixes[0]?.critique).toEqual(BLOCKED);
  });

  it("caps at DEFAULT_MAX_VLM_ROUNDS (3) and skips applyFix on the last round", async () => {
    const blocked = JSON.stringify(BLOCKED);
    const harness = createLoopHarness({ responses: [blocked, blocked, blocked, blocked] });
    const result = await runVlmCritiqueLoop(harness.loopOptions);
    expect(DEFAULT_MAX_VLM_ROUNDS).toBe(3);
    expect(result.passed).toBe(false);
    expect(result.rounds).toBe(3);
    expect(result.stopReason).toBe("max_rounds");
    expect(result.critique).toEqual(BLOCKED);
    expect(harness.renders).toEqual([1, 2, 3]);
    expect(harness.evaluates).toHaveLength(3);
    expect(harnessFixRounds(harness)).toEqual([1, 2]);
    expect(result.history).toHaveLength(3);
    expect(result.history[2]?.fixApplied).toBe(false);
    expect(result.history[2]?.blockingDefects).toBe(2);
  });

  it("respects a custom maxVlmRounds", async () => {
    const blocked = JSON.stringify(BLOCKED);
    const harness = createLoopHarness({ responses: [blocked, blocked], maxVlmRounds: 2 });
    const result = await runVlmCritiqueLoop(harness.loopOptions);
    expect(result.passed).toBe(false);
    expect(result.rounds).toBe(2);
    expect(harness.renders).toEqual([1, 2]);
    expect(harnessFixRounds(harness)).toEqual([1]);
  });

  it("makes no rounds when maxVlmRounds is 0", async () => {
    const harness = createLoopHarness({ responses: [], maxVlmRounds: 0 });
    const result = await runVlmCritiqueLoop(harness.loopOptions);
    expect(result.passed).toBe(false);
    expect(result.rounds).toBe(0);
    expect(result.stopReason).toBe("no_rounds");
    expect(harness.renders).toEqual([]);
  });

  it("recovers from a malformed response on a later round", async () => {
    const tracer = createRecordingTracer();
    const harness = createLoopHarness({
      responses: ["not json at all", JSON.stringify(PASSING)],
      tracer,
    });
    const result = await runVlmCritiqueLoop(harness.loopOptions);
    expect(result.passed).toBe(true);
    expect(result.rounds).toBe(2);
    expect(result.history[0]?.error).toContain("did not contain a JSON object");
    expect(result.history[0]?.fixApplied).toBe(false);
    expect(tracer.errors).toHaveLength(1);
  });

  it("captures an evaluate failure and keeps the loop bounded", async () => {
    const tracer = createRecordingTracer();
    const harness = createLoopHarness({ responses: ["throw", "throw", "throw"], tracer });
    const result = await runVlmCritiqueLoop(harness.loopOptions);
    expect(result.passed).toBe(false);
    expect(result.rounds).toBe(3);
    expect(result.history.every((record) => record.error?.includes("evaluate failed"))).toBe(
      true,
    );
    expect(harness.renders).toEqual([1, 2, 3]);
    expect(tracer.errors).toHaveLength(3);
  });

  it("sends the clean-context prompt built from the rendered view labels", async () => {
    const harness = createLoopHarness({ responses: [JSON.stringify(PASSING)] });
    await runVlmCritiqueLoop(harness.loopOptions);
    const expected = buildVlmCriticPrompt("chua-mot-cot", ["front-1", "side", "back", "top"]);
    expect(harness.evaluates[0]?.prompt).toBe(expected);
  });

  it("records stage, tool spans and metrics through the tracer", async () => {
    const tracer = createRecordingTracer();
    const harness = createLoopHarness({
      responses: [JSON.stringify(BLOCKED), JSON.stringify(PASSING)],
      tracer,
    });
    await runVlmCritiqueLoop(harness.loopOptions);
    expect(tracer.stageSpans[0]?.stage).toBe("vlm_review");
    const tools = tracer.toolSpans.map((span) => span.toolName);
    expect(tools).toEqual([
      "vlm.render",
      "vlm.evaluate",
      "vlm.apply_fix",
      "vlm.render",
      "vlm.evaluate",
    ]);
    expect(tracer.metrics.at(-1)).toEqual({
      "vlm.rounds": 2,
      "vlm.passed": true,
      "vlm.score": 9,
    });
  });
});

function harnessFixRounds(harness: {
  fixes: Array<{ critique: VlmCritiqueResult; round: number }>;
}): number[] {
  return harness.fixes.map((fix) => fix.round);
}
