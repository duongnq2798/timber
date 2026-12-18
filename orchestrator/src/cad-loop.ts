/**
 * Deterministic-first CAD repair loop.
 *
 * Each turn asks the model to patch the CAD source from anchored feedback, then runs the
 * deterministic gate (tsc -> build -> sculta lint). Snapshots guard against regressions:
 * a patch that crashes the build or raises the defect count is reverted at once, the best
 * state seen so far is kept, and when the turn budget runs out the loop restores the best
 * snapshot (the initial one when nothing improved) so a failed run never leaves the model
 * worse than it started.
 */
import { countLintDefects, formatLintFeedback } from "./feedback";
import { DEFAULT_BUDGET, NOOP_TRACER } from "./types";
import type { FeedbackMode, LintReportSummary, TraceRecorder } from "./types";

const RAW_BUILD_OUTPUT_LIMIT = 2000;

export type Awaitable<T> = T | Promise<T>;

export interface CadGateResult {
  ok: boolean;
  report?: LintReportSummary;
  rawOutput?: string;
  error?: string;
}

export interface CadPatchResult {
  description?: string;
  rawOutput?: string;
}

export interface CadRepairLoopOptions<TSnapshot = unknown> {
  runId: string;
  monument: string;
  maxCadTurns?: number;
  feedbackMode?: FeedbackMode;
  tracer?: TraceRecorder;
  buildAndCheck: () => Awaitable<CadGateResult>;
  proposePatch: (feedback: string, turn: number) => Awaitable<CadPatchResult | void>;
  snapshot: () => Awaitable<TSnapshot>;
  restore: (snapshot: TSnapshot) => Awaitable<void>;
}

export interface CadTurnRecord {
  turn: number;
  ok: boolean;
  defectCount: number | null;
  regressed: boolean;
  crashed: boolean;
  restored: boolean;
  patchDescription?: string;
  error?: string;
}

export interface CadRepairLoopResult {
  ok: boolean;
  turns: number;
  stopReason: "passed" | "max_turns_exhausted";
  restoredToBest: boolean;
  initialDefectCount: number | null;
  bestDefectCount: number | null;
  finalReport?: LintReportSummary;
  finalRawOutput?: string;
  history: CadTurnRecord[];
}

interface GateEvaluation {
  gate: CadGateResult;
  ok: boolean;
  defectCount: number | null;
  error?: string;
}

interface BestState<TSnapshot> {
  snapshot: TSnapshot;
  evaluation: GateEvaluation;
  defectCount: number | null;
}

interface LoopState<TSnapshot> {
  best: BestState<TSnapshot>;
  current: GateEvaluation;
  regressionNote?: string;
}

interface TurnStep<TSnapshot> {
  record: CadTurnRecord;
  current: GateEvaluation;
  best?: { snapshot: TSnapshot; evaluation: GateEvaluation };
  regressionNote?: string;
  passed: boolean;
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function evaluateGate(
  tracer: TraceRecorder,
  buildAndCheck: () => Awaitable<CadGateResult>,
  turn: number,
): Promise<GateEvaluation> {
  try {
    const gate = await tracer.withToolSpan("cad.build_and_check", { turn }, async () => {
      const result = await buildAndCheck();
      return { result, passed: result.ok, outputText: result.error ?? result.rawOutput };
    });
    if (gate.ok) return { gate, ok: true, defectCount: 0 };
    if (!gate.report) {
      return {
        gate,
        ok: false,
        defectCount: null,
        error: gate.error ?? "build failed before lint produced a report",
      };
    }
    return { gate, ok: false, defectCount: countLintDefects(gate.report), error: gate.error };
  } catch (err) {
    tracer.captureError(err, { operation: "cad.build_and_check", turn });
    const error = messageOf(err);
    return { gate: { ok: false, error }, ok: false, defectCount: null, error };
  }
}

function buildTurnFeedback(
  gate: CadGateResult,
  mode: FeedbackMode,
  regressionNote?: string,
): string {
  const parts: string[] = [];
  if (regressionNote) parts.push(`REGRESSION NOTICE: ${regressionNote}`);
  if (gate.report) {
    parts.push(formatLintFeedback(gate.report, mode, gate.rawOutput));
    return parts.join("\n\n");
  }
  const raw = gate.rawOutput ? gate.rawOutput.slice(0, RAW_BUILD_OUTPUT_LIMIT) : "";
  parts.push(
    [
      `CAD gate failed before lint produced a report (tsc/build error): ` +
        `${gate.error ?? "unknown error"}`,
      "Fix the compile/build error first; the model cannot be linted until it builds.",
      raw ? `Raw build output:\n${raw}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return parts.join("\n\n");
}

async function applyPatch<TSnapshot>(
  tracer: TraceRecorder,
  options: CadRepairLoopOptions<TSnapshot>,
  feedback: string,
  turn: number,
): Promise<{ description?: string; error?: string }> {
  try {
    const outcome = await tracer.withToolSpan("cad.propose_patch", { turn }, async () => {
      const result = await options.proposePatch(feedback, turn);
      return { result: result ?? {}, passed: true };
    });
    return { description: outcome.description };
  } catch (err) {
    tracer.captureError(err, { operation: "cad.propose_patch", turn });
    return { error: messageOf(err) };
  }
}

async function restoreSnapshot<TSnapshot>(
  tracer: TraceRecorder,
  options: CadRepairLoopOptions<TSnapshot>,
  snapshot: TSnapshot,
  turn: number,
): Promise<void> {
  try {
    await tracer.withToolSpan("cad.restore_snapshot", { turn }, async () => {
      await options.restore(snapshot);
      return { result: true, passed: true };
    });
  } catch (err) {
    tracer.captureError(err, { operation: "cad.restore_snapshot", turn });
    throw new Error(`Failed to restore CAD snapshot at turn ${turn}: ${messageOf(err)}`);
  }
}

function compareToBest(
  current: number | null,
  best: number | null,
): "improved" | "equal" | "regressed" {
  if (current === null) return best === null ? "equal" : "regressed";
  if (best === null) return "improved";
  if (current < best) return "improved";
  if (current > best) return "regressed";
  return "equal";
}

function regressionMessage(turn: number, best: number | null, evaluation: GateEvaluation): string {
  const bestLabel = best === null ? "unbuildable" : `${best} defects`;
  const nowLabel =
    evaluation.defectCount === null
      ? `build crashed (${evaluation.error ?? "unknown error"})`
      : `${evaluation.defectCount} defects`;
  return (
    `Turn ${turn} regressed: ${nowLabel} vs best ${bestLabel}. The patch was reverted; ` +
    "make a different change and do not repeat the same edit."
  );
}

async function runTurn<TSnapshot>(
  options: CadRepairLoopOptions<TSnapshot>,
  tracer: TraceRecorder,
  mode: FeedbackMode,
  turn: number,
  state: LoopState<TSnapshot>,
): Promise<TurnStep<TSnapshot>> {
  const feedback = buildTurnFeedback(state.current.gate, mode, state.regressionNote);
  const prePatch = await options.snapshot();
  const patch = await applyPatch(tracer, options, feedback, turn);
  if (patch.error) {
    await restoreSnapshot(tracer, options, prePatch, turn);
    return {
      record: {
        turn,
        ok: false,
        defectCount: null,
        regressed: false,
        crashed: true,
        restored: true,
        patchDescription: patch.description,
        error: patch.error,
      },
      current: state.current,
      regressionNote: `Turn ${turn} patch failed (${patch.error}) and was reverted.`,
      passed: false,
    };
  }
  const evaluation = await evaluateGate(tracer, options.buildAndCheck, turn);
  const record: CadTurnRecord = {
    turn,
    ok: evaluation.ok,
    defectCount: evaluation.defectCount,
    regressed: false,
    crashed: evaluation.defectCount === null,
    restored: false,
    patchDescription: patch.description,
    error: evaluation.error,
  };
  if (evaluation.ok) return { record, current: evaluation, passed: true };
  const comparison = compareToBest(evaluation.defectCount, state.best.defectCount);
  if (comparison === "regressed") {
    await restoreSnapshot(tracer, options, prePatch, turn);
    return {
      record: { ...record, regressed: true, restored: true },
      current: state.best.evaluation,
      regressionNote: regressionMessage(turn, state.best.defectCount, evaluation),
      passed: false,
    };
  }
  const best =
    comparison === "improved"
      ? { snapshot: await options.snapshot(), evaluation }
      : undefined;
  return { record, current: evaluation, best, passed: false };
}

function passedResult(
  turns: number,
  initialDefectCount: number | null,
  evaluation: GateEvaluation,
  history: CadTurnRecord[],
): CadRepairLoopResult {
  return {
    ok: true,
    turns,
    stopReason: "passed",
    restoredToBest: false,
    initialDefectCount,
    bestDefectCount: 0,
    finalReport: evaluation.gate.report,
    finalRawOutput: evaluation.gate.rawOutput,
    history,
  };
}

async function runLoopBody<TSnapshot>(
  options: CadRepairLoopOptions<TSnapshot>,
  tracer: TraceRecorder,
  mode: FeedbackMode,
  maxTurns: number,
): Promise<CadRepairLoopResult> {
  const initialSnapshot = await options.snapshot();
  const initial = await evaluateGate(tracer, options.buildAndCheck, 0);
  if (initial.ok) {
    tracer.recordMetrics({ "cad.turns": 0, "cad.passed": true, "cad.restored": false });
    return passedResult(0, 0, initial, []);
  }
  const state: LoopState<TSnapshot> = {
    best: { snapshot: initialSnapshot, evaluation: initial, defectCount: initial.defectCount },
    current: initial,
  };
  const history: CadTurnRecord[] = [];
  for (let turn = 1; turn <= maxTurns; turn += 1) {
    const step = await runTurn(options, tracer, mode, turn, state);
    history.push(step.record);
    state.current = step.current;
    state.regressionNote = step.regressionNote;
    if (step.best) {
      state.best = {
        snapshot: step.best.snapshot,
        evaluation: step.best.evaluation,
        defectCount: step.best.evaluation.defectCount,
      };
    }
    if (step.passed) {
      tracer.recordMetrics({ "cad.turns": turn, "cad.passed": true, "cad.restored": false });
      return passedResult(turn, initial.defectCount, step.current, history);
    }
  }
  await restoreSnapshot(tracer, options, state.best.snapshot, maxTurns);
  tracer.recordMetrics({
    "cad.turns": history.length,
    "cad.passed": false,
    "cad.restored": true,
    "cad.best_defects": state.best.defectCount ?? -1,
  });
  return {
    ok: false,
    turns: history.length,
    stopReason: "max_turns_exhausted",
    restoredToBest: true,
    initialDefectCount: initial.defectCount,
    bestDefectCount: state.best.defectCount,
    finalReport: state.best.evaluation.gate.report,
    finalRawOutput: state.best.evaluation.gate.rawOutput,
    history,
  };
}

/**
 * Run the bounded deterministic-first CAD repair loop.
 *
 * @param options - Loop wiring: deterministic gate, patch proposer, snapshot/restore and
 *   optional tracer (defaults to NOOP_TRACER) and feedback mode (defaults to v3_anchored).
 * @returns The loop result; on failure the workspace has been restored to the best state.
 */
export async function runCadRepairLoop<TSnapshot = unknown>(
  options: CadRepairLoopOptions<TSnapshot>,
): Promise<CadRepairLoopResult> {
  const tracer = options.tracer ?? NOOP_TRACER;
  const mode = options.feedbackMode ?? "v3_anchored";
  const maxTurns = Math.max(
    0,
    Math.floor(options.maxCadTurns ?? DEFAULT_BUDGET.maxCadTurns),
  );
  return tracer.withStageSpan(
    "cad",
    { "cad.max_turns": maxTurns, "cad.feedback_mode": mode },
    () => runLoopBody(options, tracer, mode, maxTurns),
  );
}
