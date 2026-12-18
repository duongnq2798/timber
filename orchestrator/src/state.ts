/**
 * Durable run-state checkpointing for the Timber v3.0 orchestrator.
 *
 * Every run stores its state at `runs/<monument>/<run-id>/run-state.json` through an
 * atomic temp-file write + rename so a crash never leaves a half-written checkpoint.
 */
import { randomBytes } from "node:crypto";
import type { Dirent } from "node:fs";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  RunStateSchema,
  STAGE_ORDER,
  createBudget,
  createInitialStages,
  type BudgetConfig,
  type RunState,
  type StageName,
  type StageRecord,
} from "./types.js";

/** Patch accepted by {@link withStageUpdate}; the stage name itself never changes. */
export type StageRecordPatch = Partial<Omit<StageRecord, "stage">>;

/** Input for {@link createInitialRunState}. */
export interface CreateRunStateInput {
  runId: string;
  monument: string;
  sandboxPath: string;
  branchName?: string;
  budget?: Partial<BudgetConfig>;
  now?: Date;
}

/**
 * Resolve the directory that holds one run's state file.
 *
 * @param runsRoot - Root runs directory (for example `orchestrator/runs`).
 * @param monument - Monument slug.
 * @param runId - Run identifier.
 * @returns Absolute or relative path to the run directory.
 */
export function runDir(runsRoot: string, monument: string, runId: string): string {
  return path.join(runsRoot, monument, runId);
}

/**
 * Resolve the `run-state.json` path for one run.
 *
 * @param runsRoot - Root runs directory.
 * @param monument - Monument slug.
 * @param runId - Run identifier.
 * @returns Path to the run-state file.
 */
export function runStateFile(runsRoot: string, monument: string, runId: string): string {
  return path.join(runDir(runsRoot, monument, runId), "run-state.json");
}

/**
 * Generate a sortable, collision-resistant run identifier.
 *
 * @param now - Clock value to stamp into the id.
 * @returns An id shaped like `20261218-113600-a1b2c3`.
 */
export function createRunId(now: Date = new Date()): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  const stamp =
    `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
    `-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;
  return `${stamp}-${randomBytes(3).toString("hex")}`;
}

/**
 * Build a validated run state with every stage pending.
 *
 * @param input - Identity, sandbox path and optional budget overrides.
 * @returns A fresh RunState with `status: "running"`.
 */
export function createInitialRunState(input: CreateRunStateInput): RunState {
  const timestamp = (input.now ?? new Date()).toISOString();
  const candidate: RunState = {
    schemaVersion: 1,
    runId: input.runId,
    monument: input.monument,
    sandboxPath: input.sandboxPath,
    ...(input.branchName === undefined ? {} : { branchName: input.branchName }),
    status: "running",
    createdAt: timestamp,
    updatedAt: timestamp,
    budget: createBudget(input.budget),
    stages: createInitialStages(),
    metrics: {
      totalInputTokens: 0,
      totalOutputTokens: 0,
      totalToolCalls: 0,
      meshyCreditsSpent: 0,
      nanoBananaCalls: 0,
      detailCostUsd: 0,
      vlmRounds: 0,
    },
    detailApproved: false,
    escalationsTriggered: 0,
    stage3Rebuilds: 0,
    stage5Retextures: 0,
    escalations: [],
  };
  return RunStateSchema.parse(candidate);
}

/**
 * Validate and atomically persist a run state (write `.tmp`, then rename).
 *
 * @param state - Run state to save; validated against `RunStateSchema` first.
 * @param runsRoot - Root runs directory.
 * @returns The path of the written `run-state.json`.
 * @throws When the state fails schema validation or the write fails.
 */
export async function saveRunState(state: RunState, runsRoot: string): Promise<string> {
  const validated = RunStateSchema.parse(state);
  const file = runStateFile(runsRoot, validated.monument, validated.runId);
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(tmp, `${JSON.stringify(validated, null, 2)}\n`, "utf8");
  await rename(tmp, file);
  return file;
}

/**
 * Load and validate a run state from disk.
 *
 * @param runsRoot - Root runs directory.
 * @param monument - Monument slug.
 * @param runId - Run identifier.
 * @returns The validated RunState.
 * @throws When the file is missing, unreadable, malformed JSON or fails the schema.
 */
export async function loadRunState(
  runsRoot: string,
  monument: string,
  runId: string,
): Promise<RunState> {
  const file = runStateFile(runsRoot, monument, runId);
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Cannot read run state at ${file}: ${reason}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Run state at ${file} is not valid JSON: ${reason}`);
  }
  const result = RunStateSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join(".") || "<root>"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Run state at ${file} failed validation: ${issues}`);
  }
  return result.data;
}

/**
 * Find the most recently updated run state for a monument.
 *
 * Unreadable or invalid run directories are ignored so one corrupt checkpoint does not
 * hide older valid runs.
 *
 * @param runsRoot - Root runs directory.
 * @param monument - Monument slug.
 * @returns The newest valid RunState, or `null` when the monument has no runs.
 */
export async function findLatestRun(
  runsRoot: string,
  monument: string,
): Promise<RunState | null> {
  const monumentDir = path.join(runsRoot, monument);
  const entries = await readdirSafe(monumentDir);
  let latest: RunState | null = null;
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    let state: RunState;
    try {
      state = await loadRunState(runsRoot, monument, entry.name);
    } catch {
      continue;
    }
    if (latest === null || isNewer(state, latest)) {
      latest = state;
    }
  }
  return latest;
}

/**
 * Return the first stage that still needs work, in pipeline order.
 *
 * A stage counts as done when it is `passed` or `skipped`.
 *
 * @param state - Current run state.
 * @returns The next pending/failed/running/awaiting stage, or `null` when all are done.
 */
export function nextPendingStage(state: RunState): StageName | null {
  for (const stage of STAGE_ORDER) {
    const status = state.stages[stage].status;
    if (status !== "passed" && status !== "skipped") {
      return stage;
    }
  }
  return null;
}

/**
 * Return a new run state with one stage record patched immutably.
 *
 * @param state - Current run state.
 * @param stage - Stage whose record changes.
 * @param patch - Fields to merge into the stage record.
 * @param now - Timestamp used for `updatedAt`.
 * @returns A new RunState; the input is not mutated.
 */
export function withStageUpdate(
  state: RunState,
  stage: StageName,
  patch: StageRecordPatch,
  now: Date = new Date(),
): RunState {
  const current = state.stages[stage];
  const nextRecord: StageRecord = { ...current, ...patch, stage };
  return {
    ...state,
    updatedAt: now.toISOString(),
    stages: { ...state.stages, [stage]: nextRecord },
  };
}

function isNewer(candidate: RunState, current: RunState): boolean {
  if (candidate.updatedAt !== current.updatedAt) {
    return candidate.updatedAt > current.updatedAt;
  }
  if (candidate.createdAt !== current.createdAt) {
    return candidate.createdAt > current.createdAt;
  }
  return candidate.runId > current.runId;
}

async function readdirSafe(dir: string): Promise<Dirent[]> {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return [];
    throw error;
  }
}
