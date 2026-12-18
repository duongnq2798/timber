/**
 * Deterministic 9-stage workflow engine for the Timber v3.0 orchestrator.
 *
 * The runner walks `STAGE_ORDER` from `--from` to `--to`, checkpoints every stage into
 * `run-state.json`, skips already-passed stages on resume, enforces the HITL Gate 1
 * dry-run approval before any paid Meshy call, caps stage budget, and rolls the sandbox
 * back when a stage fails.
 */
import path from "node:path";
import { stat } from "node:fs/promises";
import {
  classifyEscalation,
  defectFingerprint,
  type CadRebuildPartDefect,
  type CadRebuildRequest,
  type DefectEscalationTarget,
  type EscalationRecord,
} from "./escalation.js";
import { createSandbox, rollbackSandbox, type Sandbox, type SandboxMode } from "./sandbox.js";
import {
  createInitialRunState,
  createRunId,
  findLatestRun,
  loadRunState,
  saveRunState,
  withStageUpdate,
} from "./state.js";
import {
  NOOP_TRACER,
  STAGE_ORDER,
  createBudget,
  type BudgetConfig,
  type RunMetrics,
  type RunState,
  type StageName,
  type StagesRecord,
  type TraceRecorder,
} from "./types.js";

/** Conservative per-sculpt credit estimate used when an executor gives no figure. */
export const ESTIMATED_MESHY_CREDITS_PER_SCULPT = 30;

/** Conservative per-call Nano Banana 3 estimate used when an executor gives no figure. */
export const ESTIMATED_NANO_BANANA_COST_PER_CALL_USD = 0.1;

/** Dry-run plan reported by the sculpts stage executor. */
export interface MeshyPlanSummary {
  needsMeshy?: boolean;
  toGenerate: number;
  estimatedCredits?: number;
  detail?: string;
}

/** Dry-run plan reported by the detail stage executor. */
export interface DetailPlanSummary {
  needsNanoBanana: boolean;
  plannedCalls: number;
  estimatedCostUsd?: number;
  detail?: string;
}

/** Result a stage executor returns to the runner. */
export interface StageResult {
  status?: "passed" | "skipped" | "failed" | "awaiting_approval";
  summary?: string;
  artifacts?: string[];
  error?: string;
  metrics?: Partial<RunMetrics>;
  meshy?: MeshyPlanSummary;
  detail?: DetailPlanSummary;
  /** Structured base-geometry defects that feed the escalation router. */
  defects?: CadRebuildPartDefect[];
  /** C1 photo insufficiency: the failure needs Stage 0 re-research first. */
  researchGap?: { partId: string; reason: string };
}

/** Everything a stage executor receives. */
export interface StageContext {
  state: RunState;
  monument: string;
  sandbox: Sandbox;
  runsRoot: string;
  options: RunPipelineOptions;
  tracer: TraceRecorder;
  dryRun: boolean;
  /** Active Stage 3 rebuild request while a cad-rebuild escalation runs. */
  rebuildRequest?: CadRebuildRequest;
}

/** One stage implementation; injected in tests and wired to real tools in Wave 2. */
export type StageExecutor = (ctx: StageContext) => Promise<StageResult>;

/** Per-stage executors; every stage the run touches must have one. */
export type StageExecutors = Partial<Record<StageName, StageExecutor>>;

/** Options for {@link runPipeline}. */
export interface RunPipelineOptions {
  monument: string;
  runsRoot: string;
  sourceRoot?: string;
  sandboxMode?: SandboxMode;
  branchName?: string;
  fromStage?: StageName;
  toStage?: StageName;
  resume?: boolean | string;
  dryRun?: boolean;
  approveMeshy?: boolean;
  approveDetail?: boolean;
  budget?: Partial<BudgetConfig>;
  autoRollback?: boolean;
  stageExecutors?: StageExecutors;
  tracer?: TraceRecorder;
  runId?: string;
  now?: () => Date;
}

type StageOutcome =
  | { kind: "result"; result: StageResult }
  | { kind: "awaiting_approval"; summary: string }
  | {
      kind: "failed";
      error: string;
      defects?: CadRebuildPartDefect[];
      researchGap?: { partId: string; reason: string };
    };

interface FailureEvidence {
  stage: StageName;
  error: string;
  defects: CadRebuildPartDefect[];
  researchGap?: { partId: string; reason: string };
}

interface StageRunOutcome {
  state: RunState;
  halt: "continue" | "stop" | "escalate";
  failure?: FailureEvidence;
}

/** Which stage each escalation target rewinds the cursor to. */
const ESCALATION_TARGET_STAGE: Readonly<Record<DefectEscalationTarget, StageName>> = {
  stage0_reresearch: "research",
  stage3_cad_rebuild: "cad",
  stage5_retexture: "texture",
  stage65_detail: "detail",
};

interface PreparedRun {
  state: RunState;
  sandbox: Sandbox;
  resumeMode: boolean;
}

interface NormalizedPlan {
  needsMeshy: boolean;
  toGenerate: number;
  estimatedCredits: number;
  detail?: string;
}

interface NormalizedDetailPlan {
  plannedCalls: number;
  estimatedCostUsd: number;
  detail?: string;
}

/**
 * Run the pipeline from `fromStage` to `toStage` and return the final persisted state.
 *
 * @param options - Monument, runs root, stage range, resume/HITL flags and executors.
 * @returns The final RunState (passed, awaiting_approval, failed or rolled_back).
 * @throws When the stage range is invalid, resume finds no run, or sandbox setup fails.
 */
export async function runPipeline(options: RunPipelineOptions): Promise<RunState> {
  const tracer = options.tracer ?? NOOP_TRACER;
  const now = options.now ?? (() => new Date());
  try {
    const prepared = await prepareRun(options, now);
    return await tracer.withRunSpan(
      {
        runId: prepared.state.runId,
        monument: options.monument,
        mode: options.dryRun === true ? "dry_run" : "pipeline",
      },
      () => executeRun(prepared, options, tracer, now),
    );
  } finally {
    await flushTracer(tracer);
  }
}

async function prepareRun(options: RunPipelineOptions, now: () => Date): Promise<PreparedRun> {
  const runsRoot = path.resolve(options.runsRoot);
  const sourceRoot = path.resolve(options.sourceRoot ?? process.cwd());
  const budgetOverrides = options.budget ?? {};
  const resumeMode = options.resume !== undefined && options.resume !== false;
  if (resumeMode) {
    const loaded = await resolveResumeState(options, runsRoot);
    const sandbox = await ensureSandbox(loaded, sourceRoot, runsRoot, options.sandboxMode);
    const budget = createBudget({ ...loaded.budget, ...budgetOverrides });
    const state: RunState = {
      ...loaded,
      budget,
      status: "running",
      updatedAt: now().toISOString(),
    };
    await saveRunState(state, runsRoot);
    return { state, sandbox, resumeMode };
  }
  const runId = options.runId ?? createRunId(now());
  const sandbox = await createSandbox({
    monument: options.monument,
    runId,
    sourceRoot,
    sandboxRoot: runsRoot,
    mode: options.sandboxMode ?? "copy",
    ...(options.branchName === undefined ? {} : { branchName: options.branchName }),
  });
  const state = createInitialRunState({
    runId,
    monument: options.monument,
    sandboxPath: sandbox.path,
    ...(sandbox.branchName === undefined ? {} : { branchName: sandbox.branchName }),
    budget: budgetOverrides,
    now: now(),
  });
  await saveRunState(state, runsRoot);
  return { state, sandbox, resumeMode };
}

interface EscalationLoopContext {
  runsRoot: string;
  options: RunPipelineOptions;
  tracer: TraceRecorder;
  now: () => Date;
  endIndex: number;
  seenFingerprints: Set<string>;
  rebuildsPerPart: Map<string, number>;
}

interface EscalationRoute {
  done: boolean;
  state: RunState;
  cursor: number;
  snapshot: StagesRecord | null;
}

async function executeRun(
  prepared: PreparedRun,
  options: RunPipelineOptions,
  tracer: TraceRecorder,
  now: () => Date,
): Promise<RunState> {
  const runsRoot = path.resolve(options.runsRoot);
  const { startIndex, endIndex } = resolveStageRange(options);
  const executors = options.stageExecutors ?? {};
  const loop: EscalationLoopContext = {
    runsRoot,
    options,
    tracer,
    now,
    endIndex,
    seenFingerprints: new Set(prepared.state.escalations.map((record) => record.fingerprint)),
    rebuildsPerPart: new Map(),
  };
  let state = prepared.state;
  let cursor = startIndex;
  let steps = 0;
  const maxOuterSteps = STAGE_ORDER.length * (1 + state.budget.maxEscalationsPerRun);
  let preEscalationStages: StagesRecord | null = null;
  let lastDefectCount = 0;
  let rewound = false;

  while (cursor <= endIndex) {
    if (steps >= maxOuterSteps) {
      return await haltForApproval(state, loop);
    }
    steps += 1;
    const stage = STAGE_ORDER[cursor] as StageName;
    if (
      state.stages[stage].status === "passed" &&
      (prepared.resumeMode || rewound)
    ) {
      cursor += 1;
      continue;
    }
    const outcome = await runOneStage(
      stage,
      state,
      prepared.sandbox,
      options,
      runsRoot,
      executors,
      tracer,
      now,
    );
    state = outcome.state;
    if (outcome.halt === "continue") {
      if (stage === "silhouette_gate" && state.activeCadRebuild !== undefined) {
        state = await markEscalationResolved(state, loop);
        preEscalationStages = null;
      }
      cursor += 1;
      continue;
    }
    if (outcome.halt === "stop") return state;
    const failure = outcome.failure;
    if (failure === undefined) return state;
    const defectCount = failure.defects.length;
    if (
      preEscalationStages !== null &&
      state.activeCadRebuild !== undefined &&
      defectCount > lastDefectCount
    ) {
      return await revertEscalation(
        state,
        preEscalationStages,
        failure,
        loop,
      );
    }
    const route = await routeEscalation(state, failure, loop);
    if (route.done) return route.state;
    state = route.state;
    cursor = route.cursor;
    preEscalationStages = route.snapshot;
    lastDefectCount = defectCount;
    rewound = true;
  }
  return await finalizeRun(state, runsRoot, now);
}

async function haltForApproval(
  state: RunState,
  loop: EscalationLoopContext,
): Promise<RunState> {
  const next: RunState = {
    ...state,
    status: "awaiting_approval",
    updatedAt: loop.now().toISOString(),
  };
  await saveRunState(next, loop.runsRoot);
  loop.tracer.recordMetrics({
    "timber.escalations_triggered": next.escalationsTriggered,
    "timber.stage3_rebuilds": next.stage3Rebuilds,
  });
  return next;
}

async function markEscalationResolved(
  state: RunState,
  loop: EscalationLoopContext,
): Promise<RunState> {
  const escalations = [...state.escalations];
  for (let i = escalations.length - 1; i >= 0; i -= 1) {
    const record = escalations[i];
    if (record !== undefined && record.outcome === "routed") {
      escalations[i] = { ...record, outcome: "resolved" };
      break;
    }
  }
  const next: RunState = {
    ...state,
    activeCadRebuild: undefined,
    escalations,
    updatedAt: loop.now().toISOString(),
  };
  await saveRunState(next, loop.runsRoot);
  return next;
}

async function revertEscalation(
  state: RunState,
  snapshot: StagesRecord,
  failure: FailureEvidence,
  loop: EscalationLoopContext,
): Promise<RunState> {
  const fingerprint = defectFingerprint(failure.defects);
  const record: EscalationRecord = {
    escalationId: `esc-revert-${fingerprint.slice(0, 12)}`,
    monument: state.monument,
    target: "stage3_cad_rebuild",
    triggeredByStage: failure.stage,
    fingerprint,
    createdAt: loop.now().toISOString(),
    outcome: "regression_reverted",
    detail:
      `rebuild regressed (${failure.defects.length} defects vs previous); ` +
      "stage snapshot restored before the escalation",
  };
  const next: RunState = {
    ...state,
    activeCadRebuild: undefined,
    stages: snapshot,
    escalations: [...state.escalations, record],
    status: "awaiting_approval",
    updatedAt: loop.now().toISOString(),
  };
  await saveRunState(next, loop.runsRoot);
  loop.tracer.captureError(new Error(`CAD rebuild regressed: ${failure.error}`), {
    "timber.run_id": state.runId,
    "timber.stage": failure.stage,
  });
  return next;
}

function budgetBlock(
  state: RunState,
  decision: { target: DefectEscalationTarget; request: CadRebuildRequest | null },
  rebuildsPerPart: Map<string, number>,
): string | null {
  const budget = state.budget;
  if (state.escalationsTriggered >= budget.maxEscalationsPerRun) {
    return `maxEscalationsPerRun (${budget.maxEscalationsPerRun}) reached`;
  }
  if (decision.target === "stage3_cad_rebuild") {
    if (state.stage3Rebuilds >= budget.maxStage3RebuildsPerRun) {
      return `maxStage3RebuildsPerRun (${budget.maxStage3RebuildsPerRun}) reached`;
    }
    for (const defect of decision.request?.partDefects ?? []) {
      const used = rebuildsPerPart.get(defect.partId) ?? 0;
      if (used >= budget.maxStage3RebuildsPerPart) {
        return `maxStage3RebuildsPerPart (${budget.maxStage3RebuildsPerPart}) reached for part ${defect.partId}`;
      }
    }
  }
  if (
    decision.target === "stage5_retexture" &&
    state.stage5Retextures >= budget.maxStage5RetexturesPerRun
  ) {
    return `maxStage5RetexturesPerRun (${budget.maxStage5RetexturesPerRun}) reached`;
  }
  return null;
}

function invalidateStagesForEscalation(
  state: RunState,
  target: DefectEscalationTarget,
  request: CadRebuildRequest | null,
  endIndex: number,
): StagesRecord {
  const targetStage = ESCALATION_TARGET_STAGE[target];
  const targetIndex = STAGE_ORDER.indexOf(targetStage);
  const preserveSculpts =
    target === "stage3_cad_rebuild" && request?.preserveMeshyCache === true;
  const stages: Record<string, unknown> = { ...state.stages };
  for (let index = targetIndex; index <= endIndex; index += 1) {
    const stage = STAGE_ORDER[index] as StageName;
    if (preserveSculpts && stage === "sculpts") continue;
    const record = state.stages[stage];
    if (record.status === "pending") continue;
    stages[stage] = { ...record, status: "pending", summary: undefined, error: undefined };
  }
  return stages as StagesRecord;
}

async function routeEscalation(
  state: RunState,
  failure: FailureEvidence,
  loop: EscalationLoopContext,
): Promise<EscalationRoute> {
  const source = {
    monument: state.monument,
    triggeredByStage: failure.stage,
    partDefects: failure.defects,
    ...(failure.researchGap === undefined ? {} : { researchGap: failure.researchGap }),
  };
  const decision = await loop.tracer.withToolSpan(
    "orchestrator.classify_escalation",
    { stage: failure.stage, defects: failure.defects.length, run_id: state.runId },
    async () => ({
      result: classifyEscalation(source, { seenFingerprints: loop.seenFingerprints }),
      passed: true,
    }),
  );
  const fingerprint = defectFingerprint(failure.defects);
  const escalationId = decision.request?.escalationId ?? `esc-${fingerprint.slice(0, 12)}`;
  const baseRecord = {
    escalationId,
    monument: state.monument,
    target: decision.target,
    triggeredByStage: failure.stage,
    fingerprint,
    createdAt: loop.now().toISOString(),
  };
  if (decision.blocked) {
    const record: EscalationRecord = {
      ...baseRecord,
      outcome: "blocked_oscillation",
      detail: decision.reason,
    };
    const next: RunState = {
      ...state,
      escalations: [...state.escalations, record],
      status: "awaiting_approval",
      updatedAt: loop.now().toISOString(),
    };
    await saveRunState(next, loop.runsRoot);
    return { done: true, state: next, cursor: 0, snapshot: null };
  }
  const budgetHit = budgetBlock(state, decision, loop.rebuildsPerPart);
  if (budgetHit !== null) {
    const record: EscalationRecord = {
      ...baseRecord,
      outcome: "budget_exhausted",
      detail: budgetHit,
    };
    const next: RunState = {
      ...state,
      escalations: [...state.escalations, record],
      status: "awaiting_approval",
      updatedAt: loop.now().toISOString(),
    };
    await saveRunState(next, loop.runsRoot);
    return { done: true, state: next, cursor: 0, snapshot: null };
  }
  const snapshot = structuredClone(state.stages);
  const routed = await loop.tracer.withToolSpan(
    "orchestrator.route_escalation",
    { target: decision.target, escalationId, run_id: state.runId },
    async () => {
      const stages = invalidateStagesForEscalation(
        state,
        decision.target,
        decision.request,
        loop.endIndex,
      );
      const record: EscalationRecord = {
        ...baseRecord,
        outcome: "routed",
        detail: decision.reason,
        ...(decision.request === null ? {} : { request: decision.request }),
      };
      const next: RunState = {
        ...state,
        stages,
        escalations: [...state.escalations, record],
        escalationsTriggered: state.escalationsTriggered + 1,
        stage3Rebuilds:
          state.stage3Rebuilds + (decision.target === "stage3_cad_rebuild" ? 1 : 0),
        stage5Retextures:
          state.stage5Retextures + (decision.target === "stage5_retexture" ? 1 : 0),
        ...(decision.request === null
          ? {}
          : { activeCadRebuild: decision.request }),
        updatedAt: loop.now().toISOString(),
      };
      return { result: next, passed: true };
    },
  );
  if (decision.target === "stage3_cad_rebuild" && decision.request !== null) {
    for (const defect of decision.request.partDefects) {
      loop.rebuildsPerPart.set(defect.partId, (loop.rebuildsPerPart.get(defect.partId) ?? 0) + 1);
    }
    // The cycle detector only locks after a CAD rebuild attempt: identical
    // defects after a no-op rebuild halt; re-research first is not a loop.
    loop.seenFingerprints.add(fingerprint);
  }
  await saveRunState(routed, loop.runsRoot);
  return {
    done: false,
    state: routed,
    cursor: STAGE_ORDER.indexOf(ESCALATION_TARGET_STAGE[decision.target]),
    snapshot,
  };
}

async function runOneStage(
  stage: StageName,
  state: RunState,
  sandbox: Sandbox,
  options: RunPipelineOptions,
  runsRoot: string,
  executors: StageExecutors,
  tracer: TraceRecorder,
  now: () => Date,
): Promise<StageRunOutcome> {
  const started = now();
  const executor = executors[stage];
  if (!executor) {
    const message = `No stage executor registered for stage "${stage}"`;
    const failed = withStageUpdate(
      state,
      stage,
      {
        status: "failed",
        startedAt: started.toISOString(),
        finishedAt: started.toISOString(),
        durationMs: 0,
        error: message,
      },
      started,
    );
    tracer.captureError(new Error(message), {
      "timber.stage": stage,
      "timber.run_id": state.runId,
    });
    const stateAfter = await handleFailure(failed, options, sandbox, runsRoot, tracer, now);
    return { state: stateAfter, halt: "stop" };
  }
  const running = withStageUpdate(
    state,
    stage,
    {
      status: "running",
      startedAt: started.toISOString(),
      finishedAt: undefined,
      durationMs: undefined,
      attempts: state.stages[stage].attempts + 1,
      summary: undefined,
      error: undefined,
    },
    started,
  );
  await saveRunState(running, runsRoot);
  const ctx: StageContext = {
    state: running,
    monument: options.monument,
    sandbox,
    runsRoot,
    options,
    tracer,
    dryRun: options.dryRun === true,
    ...(stage === "cad" && running.activeCadRebuild !== undefined
      ? { rebuildRequest: running.activeCadRebuild }
      : {}),
  };
  const attrs = {
    "timber.monument": options.monument,
    "timber.run_id": state.runId,
    "timber.attempt": running.stages[stage].attempts,
    "timber.dry_run": options.dryRun === true,
  };
  const outcome = await tracer.withStageSpan(stage, attrs, () =>
    executeStage(stage, ctx, executor, running.budget),
  );
  return await applyStageOutcome(
    stage,
    outcome,
    running,
    started,
    options,
    sandbox,
    runsRoot,
    tracer,
    now,
  );
}

async function executeStage(
  stage: StageName,
  ctx: StageContext,
  executor: StageExecutor,
  budget: BudgetConfig,
): Promise<StageOutcome> {
  if (stage === "sculpts") {
    return await runSculptsGate(ctx, executor, budget);
  }
  if (stage === "detail") {
    return await runDetailGate(ctx, executor, budget);
  }
  return await invokeExecutor(executor, ctx);
}

async function invokeExecutor(executor: StageExecutor, ctx: StageContext): Promise<StageOutcome> {
  let result: StageResult;
  try {
    result = await executor(ctx);
  } catch (error) {
    return { kind: "failed", error: errorMessage(error) };
  }
  if (result.status === "failed") {
    return {
      kind: "failed",
      error: result.error ?? "Stage executor reported failure",
      ...(result.defects === undefined || result.defects.length === 0
        ? {}
        : { defects: result.defects }),
      ...(result.researchGap === undefined ? {} : { researchGap: result.researchGap }),
    };
  }
  if (result.status === "awaiting_approval") {
    return { kind: "awaiting_approval", summary: result.summary ?? "Stage is awaiting approval" };
  }
  return { kind: "result", result };
}

async function runSculptsGate(
  ctx: StageContext,
  executor: StageExecutor,
  budget: BudgetConfig,
): Promise<StageOutcome> {
  const preflight = await invokeExecutor(executor, { ...ctx, dryRun: true });
  if (preflight.kind !== "result") return preflight;
  const plan = normalizePlan(preflight.result.meshy);
  if (!plan.needsMeshy || plan.toGenerate <= 0) {
    return {
      kind: "result",
      result: {
        ...preflight.result,
        status: preflight.result.status ?? "passed",
        summary: preflight.result.summary ?? "No new sculpts to generate",
      },
    };
  }
  const remaining = budget.maxMeshyCredits - ctx.state.metrics.meshyCreditsSpent;
  const detailSuffix = plan.detail === undefined ? "" : ` Plan: ${plan.detail}`;
  if (plan.estimatedCredits > remaining) {
    return {
      kind: "awaiting_approval",
      summary:
        `HITL Gate 1: ${plan.toGenerate} sculpt(s) need Meshy generation ` +
        `(~${plan.estimatedCredits} credits), exceeding the remaining budget of ${remaining} ` +
        `of ${budget.maxMeshyCredits} credits. Raise --max-meshy-credits or shrink the plan.` +
        detailSuffix,
    };
  }
  if (ctx.options.approveMeshy !== true) {
    return {
      kind: "awaiting_approval",
      summary:
        `HITL Gate 1: ${plan.toGenerate} sculpt(s) need Meshy generation ` +
        `(~${plan.estimatedCredits} credits; ${remaining} credits remaining). ` +
        `Re-run with --approve-meshy to proceed.` +
        detailSuffix,
    };
  }
  if (ctx.options.dryRun === true) {
    return {
      kind: "result",
      result: {
        status: "passed",
        summary:
          `Dry run: ${plan.toGenerate} sculpt(s) would be generated ` +
          `(~${plan.estimatedCredits} credits).` + detailSuffix,
        artifacts: preflight.result.artifacts,
      },
    };
  }
  return await invokeExecutor(executor, ctx);
}

async function runDetailGate(
  ctx: StageContext,
  executor: StageExecutor,
  budget: BudgetConfig,
): Promise<StageOutcome> {
  const preflight = await invokeExecutor(executor, { ...ctx, dryRun: true });
  if (preflight.kind !== "result") return preflight;
  const plan = normalizeDetailPlan(preflight.result.detail);
  if (plan.plannedCalls <= 0) {
    return {
      kind: "result",
      result: {
        ...preflight.result,
        status: preflight.result.status ?? "passed",
        summary: preflight.result.summary ?? "No Nano Banana 3 calls needed for detail",
      },
    };
  }
  const detailSuffix = plan.detail === undefined ? "" : ` Plan: ${plan.detail}`;
  const remainingCalls = budget.maxNanoBananaCalls - ctx.state.metrics.nanoBananaCalls;
  const remainingCost = budget.maxDetailCostUsd - ctx.state.metrics.detailCostUsd;
  if (plan.plannedCalls > remainingCalls || plan.estimatedCostUsd > remainingCost + 1e-9) {
    return {
      kind: "failed",
      error:
        `Detail stage needs ${plan.plannedCalls} Nano Banana 3 call(s) ` +
        `(~$${plan.estimatedCostUsd.toFixed(2)}), exceeding the remaining budget of ` +
        `${remainingCalls} call(s) / $${remainingCost.toFixed(2)} ` +
        `(maxNanoBananaCalls=${budget.maxNanoBananaCalls}, ` +
        `maxDetailCostUsd=$${budget.maxDetailCostUsd.toFixed(2)}). ` +
        `Raise the budget or shrink the plan.${detailSuffix}`,
    };
  }
  if (ctx.options.dryRun === true) {
    return {
      kind: "result",
      result: {
        status: "passed",
        summary:
          `Dry run: ${plan.plannedCalls} Nano Banana 3 call(s) would be made ` +
          `(~$${plan.estimatedCostUsd.toFixed(2)}).${detailSuffix}`,
        artifacts: preflight.result.artifacts,
      },
    };
  }
  const approved = ctx.options.approveDetail === true || ctx.state.detailApproved === true;
  if (!approved) {
    return {
      kind: "awaiting_approval",
      summary:
        `HITL Gate 2: ${plan.plannedCalls} detail component(s) need Nano Banana 3 generation ` +
        `(~$${plan.estimatedCostUsd.toFixed(2)}; ${remainingCalls} call(s) / ` +
        `$${remainingCost.toFixed(2)} remaining). ` +
        `Re-run with --resume --approve-detail to proceed.${detailSuffix}`,
    };
  }
  return await invokeExecutor(executor, ctx);
}

async function applyStageOutcome(
  stage: StageName,
  outcome: StageOutcome,
  state: RunState,
  started: Date,
  options: RunPipelineOptions,
  sandbox: Sandbox,
  runsRoot: string,
  tracer: TraceRecorder,
  now: () => Date,
): Promise<StageRunOutcome> {
  const finished = now();
  const durationMs = Math.max(0, finished.getTime() - started.getTime());
  const finishedAt = finished.toISOString();
  if (outcome.kind === "failed") {
    tracer.captureError(new Error(outcome.error), {
      "timber.stage": stage,
      "timber.run_id": state.runId,
      "timber.monument": options.monument,
    });
    const failed = withStageUpdate(
      state,
      stage,
      { status: "failed", finishedAt, durationMs, error: outcome.error },
      finished,
    );
    if (outcome.defects !== undefined && outcome.defects.length > 0) {
      // Escalable failure: keep the sandbox in place so the routed stage can
      // rebuild in it instead of rolling the run back.
      await saveRunState(failed, runsRoot);
      return {
        state: failed,
        halt: "escalate",
        failure: {
          stage,
          error: outcome.error,
          defects: outcome.defects,
          ...(outcome.researchGap === undefined ? {} : { researchGap: outcome.researchGap }),
        },
      };
    }
    const stateAfter = await handleFailure(failed, options, sandbox, runsRoot, tracer, now);
    return { state: stateAfter, halt: "stop" };
  }
  if (outcome.kind === "awaiting_approval") {
    const awaiting = withStageUpdate(
      state,
      stage,
      { status: "awaiting_approval", finishedAt, durationMs, summary: outcome.summary },
      finished,
    );
    const next: RunState = { ...awaiting, status: "awaiting_approval", updatedAt: finishedAt };
    await saveRunState(next, runsRoot);
    return { state: next, halt: "stop" };
  }
  const result = outcome.result;
  const metrics = mergeMetrics(state.metrics, result.metrics);
  const violation = checkStageBudget(durationMs, metrics, state.budget);
  if (violation !== null) {
    const failed = withStageUpdate(
      state,
      stage,
      { status: "failed", finishedAt, durationMs, error: violation },
      finished,
    );
    const withMetrics: RunState = { ...failed, metrics };
    return {
      state: await handleFailure(withMetrics, options, sandbox, runsRoot, tracer, now),
      halt: "stop",
    };
  }
  const updated = withStageUpdate(
    state,
    stage,
    {
      status: result.status ?? "passed",
      finishedAt,
      durationMs,
      summary: result.summary,
      artifacts: result.artifacts,
      error: undefined,
    },
    finished,
  );
  const next: RunState = {
    ...updated,
    metrics,
    ...(stage === "detail" && options.approveDetail === true ? { detailApproved: true } : {}),
  };
  await saveRunState(next, runsRoot);
  tracer.recordMetrics({
    "timber.stage": stage,
    "timber.monument": options.monument,
    "timber.duration_ms": durationMs,
    "timber.meshy_credits_spent": metrics.meshyCreditsSpent,
    "timber.nano_banana_calls": metrics.nanoBananaCalls,
    "timber.detail_cost_usd": metrics.detailCostUsd,
    "timber.vlm_rounds": metrics.vlmRounds,
  });
  return { state: next, halt: "continue" };
}

async function handleFailure(
  state: RunState,
  options: RunPipelineOptions,
  sandbox: Sandbox,
  runsRoot: string,
  tracer: TraceRecorder,
  now: () => Date,
): Promise<RunState> {
  let status: RunState["status"] = "failed";
  if (options.autoRollback !== false) {
    try {
      await rollbackSandbox(sandbox.path, {
        mode: sandbox.mode,
        sourceRoot: sandbox.sourceRoot,
        ...(sandbox.branchName === undefined ? {} : { branchName: sandbox.branchName }),
      });
      status = "rolled_back";
    } catch (error) {
      tracer.captureError(error, {
        "timber.phase": "rollback",
        "timber.sandbox_path": sandbox.path,
      });
      status = "failed";
    }
  }
  const next: RunState = { ...state, status, updatedAt: now().toISOString() };
  await saveRunState(next, runsRoot);
  return next;
}

async function finalizeRun(
  state: RunState,
  runsRoot: string,
  now: () => Date,
): Promise<RunState> {
  const allDone = STAGE_ORDER.every((stage) => {
    const status = state.stages[stage].status;
    return status === "passed" || status === "skipped";
  });
  const next: RunState = allDone
    ? { ...state, status: "passed", updatedAt: now().toISOString() }
    : state;
  await saveRunState(next, runsRoot);
  return next;
}

async function resolveResumeState(
  options: RunPipelineOptions,
  runsRoot: string,
): Promise<RunState> {
  if (options.resume === true || options.resume === "latest") {
    const latest = await findLatestRun(runsRoot, options.monument);
    if (latest === null) {
      throw new Error(
        `No previous run to resume for monument "${options.monument}" under ${runsRoot}`,
      );
    }
    return latest;
  }
  return await loadRunState(runsRoot, options.monument, String(options.resume));
}

async function ensureSandbox(
  state: RunState,
  sourceRoot: string,
  runsRoot: string,
  modeOverride: SandboxMode | undefined,
): Promise<Sandbox> {
  const mode = modeOverride ?? (state.branchName === undefined ? "copy" : "worktree");
  const exists = await pathExists(state.sandboxPath);
  if (exists) {
    return {
      path: state.sandboxPath,
      mode,
      sourceRoot,
      monument: state.monument,
      runId: state.runId,
      ...(state.branchName === undefined ? {} : { branchName: state.branchName }),
    };
  }
  const expected = path.resolve(runsRoot, state.monument, state.runId, "sandbox");
  if (path.resolve(state.sandboxPath) !== expected) {
    throw new Error(
      `Sandbox path missing and cannot be recreated automatically: ${state.sandboxPath}`,
    );
  }
  return await createSandbox({
    monument: state.monument,
    runId: state.runId,
    sourceRoot,
    sandboxRoot: runsRoot,
    mode,
    ...(state.branchName === undefined ? {} : { branchName: state.branchName }),
    reuseBranch: mode === "worktree",
  });
}

function resolveStageRange(options: RunPipelineOptions): {
  startIndex: number;
  endIndex: number;
} {
  const startIndex =
    options.fromStage === undefined ? 0 : STAGE_ORDER.indexOf(options.fromStage);
  const endIndex =
    options.toStage === undefined
      ? STAGE_ORDER.length - 1
      : STAGE_ORDER.indexOf(options.toStage);
  const valid = STAGE_ORDER.join(", ");
  if (startIndex < 0) {
    throw new Error(`Unknown --from stage "${String(options.fromStage)}". Valid stages: ${valid}`);
  }
  if (endIndex < 0) {
    throw new Error(`Unknown --to stage "${String(options.toStage)}". Valid stages: ${valid}`);
  }
  if (endIndex < startIndex) {
    throw new Error(
      `--to stage "${String(options.toStage)}" comes before ` +
        `--from stage "${String(options.fromStage)}"`,
    );
  }
  return { startIndex, endIndex };
}

function normalizePlan(meshy: MeshyPlanSummary | undefined): NormalizedPlan {
  if (meshy === undefined) return { needsMeshy: false, toGenerate: 0, estimatedCredits: 0 };
  const toGenerate = Math.max(0, Math.floor(meshy.toGenerate));
  const needsMeshy = meshy.needsMeshy ?? toGenerate > 0;
  const estimatedCredits =
    meshy.estimatedCredits ?? toGenerate * ESTIMATED_MESHY_CREDITS_PER_SCULPT;
  return {
    needsMeshy,
    toGenerate,
    estimatedCredits,
    ...(meshy.detail === undefined ? {} : { detail: meshy.detail }),
  };
}

function normalizeDetailPlan(detail: DetailPlanSummary | undefined): NormalizedDetailPlan {
  if (detail === undefined) return { plannedCalls: 0, estimatedCostUsd: 0 };
  const plannedCalls = Math.max(0, Math.floor(detail.plannedCalls));
  const estimatedCostUsd =
    detail.estimatedCostUsd ?? plannedCalls * ESTIMATED_NANO_BANANA_COST_PER_CALL_USD;
  return {
    plannedCalls,
    estimatedCostUsd,
    ...(detail.detail === undefined ? {} : { detail: detail.detail }),
  };
}

function mergeMetrics(current: RunMetrics, delta: Partial<RunMetrics> | undefined): RunMetrics {
  if (delta === undefined) return current;
  return {
    totalInputTokens: current.totalInputTokens + (delta.totalInputTokens ?? 0),
    totalOutputTokens: current.totalOutputTokens + (delta.totalOutputTokens ?? 0),
    totalToolCalls: current.totalToolCalls + (delta.totalToolCalls ?? 0),
    meshyCreditsSpent: current.meshyCreditsSpent + (delta.meshyCreditsSpent ?? 0),
    nanoBananaCalls: current.nanoBananaCalls + (delta.nanoBananaCalls ?? 0),
    detailCostUsd: current.detailCostUsd + (delta.detailCostUsd ?? 0),
    vlmRounds: current.vlmRounds + (delta.vlmRounds ?? 0),
  };
}

function checkStageBudget(
  durationMs: number,
  metrics: RunMetrics,
  budget: BudgetConfig,
): string | null {
  if (durationMs > budget.maxStageDurationMs) {
    return (
      `Stage duration ${durationMs} ms exceeded maxStageDurationMs ` +
      `(${budget.maxStageDurationMs} ms)`
    );
  }
  if (metrics.meshyCreditsSpent > budget.maxMeshyCredits) {
    return (
      `Meshy credits spent (${metrics.meshyCreditsSpent}) exceeded ` +
      `maxMeshyCredits (${budget.maxMeshyCredits})`
    );
  }
  if (metrics.nanoBananaCalls > budget.maxNanoBananaCalls) {
    return (
      `Nano Banana 3 calls spent (${metrics.nanoBananaCalls}) exceeded ` +
      `maxNanoBananaCalls (${budget.maxNanoBananaCalls})`
    );
  }
  if (metrics.detailCostUsd > budget.maxDetailCostUsd) {
    return (
      `Detail cost spent ($${metrics.detailCostUsd.toFixed(2)}) exceeded ` +
      `maxDetailCostUsd ($${budget.maxDetailCostUsd.toFixed(2)})`
    );
  }
  return null;
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await stat(target);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

async function flushTracer(tracer: TraceRecorder): Promise<void> {
  try {
    await tracer.flush(5000);
  } catch {
    // Flush must never mask the run outcome.
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
