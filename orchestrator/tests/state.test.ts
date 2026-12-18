import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createInitialRunState,
  createRunId,
  findLatestRun,
  loadRunState,
  nextPendingStage,
  runStateFile,
  saveRunState,
  withStageUpdate,
} from "../src/state.js";
import { STAGE_ORDER, type RunState } from "../src/types.js";

const FIXED_NOW = new Date("2026-12-18T08:00:00.000Z");

function makeState(overrides: Partial<RunState> = {}): RunState {
  const base = createInitialRunState({
    runId: "run-1",
    monument: "chua-mot-cot",
    sandboxPath: "/tmp/sandbox",
    now: FIXED_NOW,
  });
  return { ...base, ...overrides };
}

describe("state", () => {
  let runsRoot: string;

  beforeEach(async () => {
    runsRoot = await mkdtemp(path.join(os.tmpdir(), "timber-v3-state-"));
  });

  afterEach(async () => {
    await rm(runsRoot, { recursive: true, force: true });
  });

  it("creates an initial run state with every stage pending and default budget", () => {
    const state = makeState();
    expect(state.schemaVersion).toBe(1);
    expect(state.status).toBe("running");
    expect(state.budget.maxCadTurns).toBe(10);
    expect(state.budget.maxVlmRounds).toBe(3);
    expect(state.budget.maxMeshyCredits).toBe(100);
    expect(state.budget.maxNanoBananaCalls).toBe(6);
    expect(state.budget.maxDetailCostUsd).toBe(0.6);
    expect(state.metrics.meshyCreditsSpent).toBe(0);
    expect(state.metrics.nanoBananaCalls).toBe(0);
    expect(state.metrics.detailCostUsd).toBe(0);
    expect(state.detailApproved).toBe(false);
    for (const stage of STAGE_ORDER) {
      expect(state.stages[stage].status).toBe("pending");
      expect(state.stages[stage].attempts).toBe(0);
    }
  });

  it("applies budget overrides and optional branch name", () => {
    const state = createInitialRunState({
      runId: "run-2",
      monument: "chua-mot-cot",
      sandboxPath: "/tmp/sandbox",
      branchName: "orchestrator/chua-mot-cot/run-2",
      budget: { maxCadTurns: 4, maxMeshyCredits: 0 },
      now: FIXED_NOW,
    });
    expect(state.budget.maxCadTurns).toBe(4);
    expect(state.budget.maxMeshyCredits).toBe(0);
    expect(state.budget.maxVlmRounds).toBe(3);
    expect(state.branchName).toBe("orchestrator/chua-mot-cot/run-2");
  });

  it("rejects invalid budget overrides", () => {
    expect(() =>
      createInitialRunState({
        runId: "run-bad",
        monument: "chua-mot-cot",
        sandboxPath: "/tmp/sandbox",
        budget: { maxCadTurns: 0 },
      }),
    ).toThrow();
  });

  it("saves atomically, leaves no temp files and round-trips through loadRunState", async () => {
    const state = makeState();
    const file = await saveRunState(state, runsRoot);
    expect(file).toBe(runStateFile(runsRoot, "chua-mot-cot", "run-1"));
    const dir = path.dirname(file);
    const entries = await readdir(dir);
    expect(entries).toEqual(["run-state.json"]);
    const loaded = await loadRunState(runsRoot, "chua-mot-cot", "run-1");
    expect(loaded).toEqual(state);
    const raw = await readFile(file, "utf8");
    expect(raw.endsWith("\n")).toBe(true);
  });

  it("loads a legacy state without detail fields using defaults", async () => {
    const state = makeState();
    const legacy = {
      ...state,
      metrics: {
        totalInputTokens: 0,
        totalOutputTokens: 0,
        totalToolCalls: 0,
        meshyCreditsSpent: 0,
        vlmRounds: 0,
      },
      budget: {
        maxCadTurns: 10,
        maxVlmRounds: 3,
        maxMeshyCredits: 100,
        maxStageDurationMs: 600000,
      },
      stages: {
        research: state.stages.research,
        init: state.stages.init,
        extract: state.stages.extract,
        cad: state.stages.cad,
        texture: state.stages.texture,
        sculpts: state.stages.sculpts,
        vlm_review: state.stages.vlm_review,
        verify: state.stages.verify,
      },
    };
    delete (legacy as { detailApproved?: boolean }).detailApproved;
    const file = runStateFile(runsRoot, "chua-mot-cot", "run-1");
    await saveRunState(state, runsRoot);
    await writeFile(file, JSON.stringify(legacy), "utf8");
    const loaded = await loadRunState(runsRoot, "chua-mot-cot", "run-1");
    expect(loaded.detailApproved).toBe(false);
    expect(loaded.metrics.nanoBananaCalls).toBe(0);
    expect(loaded.metrics.detailCostUsd).toBe(0);
    expect(loaded.budget.maxNanoBananaCalls).toBe(6);
    expect(loaded.budget.maxDetailCostUsd).toBe(0.6);
    expect(loaded.stages.detail.status).toBe("pending");
  });

  it("refuses to save a state that fails schema validation", async () => {
    const invalid = { ...makeState(), schemaVersion: 2 } as unknown as RunState;
    await expect(saveRunState(invalid, runsRoot)).rejects.toThrow();
  });

  it("loadRunState reports missing, malformed and invalid files with the file path", async () => {
    await expect(loadRunState(runsRoot, "chua-mot-cot", "nope")).rejects.toThrow(
      /Cannot read run state at .*nope.*run-state\.json/,
    );
    const file = runStateFile(runsRoot, "chua-mot-cot", "broken");
    await saveRunState(makeState({ runId: "broken" }), runsRoot);
    await writeFile(file, "{not json", "utf8");
    await expect(loadRunState(runsRoot, "chua-mot-cot", "broken")).rejects.toThrow(
      /not valid JSON/,
    );
    await writeFile(file, JSON.stringify({ schemaVersion: 1, runId: "" }), "utf8");
    await expect(loadRunState(runsRoot, "chua-mot-cot", "broken")).rejects.toThrow(
      /failed validation/,
    );
  });

  it("findLatestRun returns null when the monument has no runs", async () => {
    expect(await findLatestRun(runsRoot, "chua-mot-cot")).toBeNull();
  });

  it("findLatestRun picks the most recently updated run and skips corrupt runs", async () => {
    const older = makeState({
      runId: "run-old",
      updatedAt: "2026-12-18T08:00:00.000Z",
    });
    const newer = makeState({
      runId: "run-new",
      updatedAt: "2026-12-18T09:00:00.000Z",
    });
    await saveRunState(older, runsRoot);
    await saveRunState(newer, runsRoot);
    const corruptDir = path.join(runsRoot, "chua-mot-cot", "run-corrupt");
    await saveRunState(makeState({ runId: "run-corrupt" }), runsRoot);
    await writeFile(path.join(corruptDir, "run-state.json"), "garbage", "utf8");
    const latest = await findLatestRun(runsRoot, "chua-mot-cot");
    expect(latest?.runId).toBe("run-new");
  });

  it("findLatestRun is scoped per monument", async () => {
    await saveRunState(makeState({ runId: "run-a" }), runsRoot);
    expect(await findLatestRun(runsRoot, "other-monument")).toBeNull();
  });

  it("nextPendingStage walks STAGE_ORDER and treats passed/skipped as done", () => {
    let state = makeState();
    expect(nextPendingStage(state)).toBe("research");
    state = withStageUpdate(state, "research", { status: "passed" }, FIXED_NOW);
    expect(nextPendingStage(state)).toBe("init");
    state = withStageUpdate(state, "init", { status: "passed" }, FIXED_NOW);
    expect(nextPendingStage(state)).toBe("extract");
    state = withStageUpdate(state, "extract", { status: "skipped" }, FIXED_NOW);
    expect(nextPendingStage(state)).toBe("cad");
    state = withStageUpdate(state, "cad", { status: "awaiting_approval" }, FIXED_NOW);
    expect(nextPendingStage(state)).toBe("cad");
    for (const stage of STAGE_ORDER) {
      state = withStageUpdate(state, stage, { status: "passed" }, FIXED_NOW);
    }
    expect(nextPendingStage(state)).toBeNull();
  });

  it("withStageUpdate is immutable and bumps updatedAt", () => {
    const state = makeState();
    const later = new Date("2026-12-18T10:00:00.000Z");
    const next = withStageUpdate(
      state,
      "cad",
      { status: "passed", summary: "ok" },
      later,
    );
    expect(state.stages.cad.status).toBe("pending");
    expect(next.stages.cad.status).toBe("passed");
    expect(next.stages.cad.summary).toBe("ok");
    expect(next.updatedAt).toBe(later.toISOString());
    expect(next.stages.init).toBe(state.stages.init);
  });

  it("createRunId is sortable by time and unique", () => {
    const a = createRunId(new Date("2026-12-18T08:00:00.000Z"));
    const b = createRunId(new Date("2026-12-18T08:00:01.000Z"));
    expect(a).toMatch(/^20261218-080000-[0-9a-f]{6}$/);
    expect(b.startsWith("20261218-080001-")).toBe(true);
    expect(a < b).toBe(true);
  });
});
