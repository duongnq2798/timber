/**
 * Command-line entry point for the Timber v3.0 orchestrator.
 *
 * Parses flags, loads `orchestrator/.env` without ever logging values, starts Sentry tracing
 * when a DSN is set, runs the pipeline with the `make`-backed stage executors, and exits
 * 0 (passed), 2 (awaiting approval) or 1 (failed/rolled back).
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDefaultExecutors } from "./executors.js";
import { initSentry, loadOrchestratorEnv } from "./instrument.js";
import {
  evaluateComponentCoverage,
  readDetailComponentCoverage,
  readMonumentPartIds,
  type MonumentCoverageReport,
} from "./detail/checklist.js";
import {
  runCoverageReResearchLoop,
  type CoverageReResearchSummary,
} from "./detail/research-loop.js";
import { runDetailStage, type DetailStageReport } from "./detail/runner.js";
import { runPipeline } from "./runner.js";
import { readMonumentNames, researchDirs, runResearchOnly } from "./research/stage0-runner.js";
import { ResearchModeSchema, type ResearchMode } from "./research/types.js";
import type { Stage0ResearchResult } from "./research/pipeline.js";
import { createSentryTracer, verifySentryPipeline } from "./tracing.js";
import { runLiveVlmReview, type LiveVlmReviewResult } from "./vlm-runner.js";
import { verifyPhotos } from "./research/evidence.js";
import { runSilhouetteGate } from "./silhouette/gate.js";
import { STAGE_ORDER, type BudgetConfig, type RunState, type StageName } from "./types.js";

/** Parsed CLI options. */
export interface CliOptions {
  monument?: string;
  fromStage?: StageName;
  toStage?: StageName;
  resume: boolean;
  resumeRunId?: string;
  dryRun: boolean;
  approveMeshy: boolean;
  approveDetail: boolean;
  maxCadTurns?: number;
  maxVlmRounds?: number;
  maxMeshyCredits?: number;
  verifySentry: boolean;
  researchOnly: boolean;
  researchMode: ResearchMode;
  approveDeepResearch: boolean;
  nameVi?: string;
  nameEn?: string;
  help: boolean;
}

const USAGE = [
  "Usage: tsx src/cli.ts run <slug> [options]",
  "       tsx src/cli.ts --monument <slug> [options]",
  "       tsx src/cli.ts detail <monument> [--dry-run] [--model <id>] [--force] [--json]",
  "           [--audit-coverage] [--re-research] [--require-all-accepted]",
  "       tsx src/cli.ts vlm-review <monument> [--dry-run] [--json] [--strict-views] " +
    "[--no-component-audit] [--out <path>]",
  "",
  "  vlm-review runs the live Fireworks Nexus Vision critic (NEXUS_API_KEY / " +
    ".claude/settings.local.json; no Gemini key needed).",
  "",
  "Stages (9): research → init → extract → cad → texture → sculpts → detail → vlm_review → verify",
  "",
  "Options:",
  "  --monument <slug>          Monument to build (required unless --verify-sentry)",
  "  --from <stage>             First stage (research|init|extract|cad|texture|sculpts|detail|vlm_review|verify)",
  "  --to <stage>               Last stage to run (inclusive)",
  "  --resume [runId|latest]    Resume an existing run (skips stages already passed)",
  "  --dry-run                  Report stage plans without mutating or calling paid APIs",
  "  --approve-meshy            HITL Gate 1 approval to spend Meshy credits in the sculpts stage",
  "  --approve-detail           HITL Gate 2 approval to spend Nano Banana 3 calls in the detail stage",
  "  --max-cad-turns <n>        Override budget.maxCadTurns",
  "  --max-vlm-rounds <n>       Override budget.maxVlmRounds",
  "  --max-meshy-credits <n>    Override budget.maxMeshyCredits",
  "  --verify-sentry            Send a sample trace and error to Sentry to verify the pipeline",
  "  --research-only            Run only Stage 0 research (plan, discovery, extract, judge, eval)",
  "  --research-mode <mode>     Research mode: fast|auto|deep (default auto)",
  "  --approve-deep-research    Allow one paid Tier 3 deep-research run",
  "  --name-vi <name>           Vietnamese monument name (default: name.vi in sources.yaml)",
  "  --name-en <name>           English monument name (default: name.en in sources.yaml)",
  "  --help                     Show this help",
  "",
].join("\n");

/**
 * Parse argv into typed CLI options.
 *
 * @param argv - Arguments after the script path.
 * @returns Parsed options; `monument` is required unless `--verify-sentry` or `--help`.
 * @throws On unknown flags, missing values, invalid stage names or invalid numbers.
 */
export function parseCliArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    resume: false,
    dryRun: false,
    approveMeshy: false,
    approveDetail: false,
    verifySentry: false,
    researchOnly: false,
    researchMode: "auto",
    approveDeepResearch: false,
    help: false,
  };
  let index = 0;
  while (index < argv.length) {
    const token = argv[index] as string;
    const [flag, inlineValue] = splitFlag(token);
    const next = (): string | undefined => {
      if (inlineValue !== undefined) return inlineValue;
      const candidate = argv[index + 1];
      if (candidate === undefined || candidate.startsWith("--")) return undefined;
      index += 1;
      return candidate;
    };
    switch (flag) {
      case "--monument":
        options.monument = requireValue(flag, next());
        break;
      case "--from":
        options.fromStage = requireStage(flag, requireValue(flag, next()));
        break;
      case "--to":
        options.toStage = requireStage(flag, requireValue(flag, next()));
        break;
      case "--resume": {
        options.resume = true;
        const value = next();
        if (value !== undefined) options.resumeRunId = value;
        break;
      }
      case "--dry-run":
        options.dryRun = true;
        break;
      case "--approve-meshy":
        options.approveMeshy = true;
        break;
      case "--approve-detail":
        options.approveDetail = true;
        break;
      case "--max-cad-turns":
        options.maxCadTurns = requireInt(flag, requireValue(flag, next()), 1);
        break;
      case "--max-vlm-rounds":
        options.maxVlmRounds = requireInt(flag, requireValue(flag, next()), 1);
        break;
      case "--max-meshy-credits":
        options.maxMeshyCredits = requireInt(flag, requireValue(flag, next()), 0);
        break;
      case "--verify-sentry":
        options.verifySentry = true;
        break;
      case "--research-only":
        options.researchOnly = true;
        break;
      case "--research-mode":
        options.researchMode = requireResearchMode(flag, requireValue(flag, next()));
        break;
      case "--approve-deep-research":
        options.approveDeepResearch = true;
        break;
      case "--name-vi":
        options.nameVi = requireValue(flag, next());
        break;
      case "--name-en":
        options.nameEn = requireValue(flag, next());
        break;
      case "--help":
      case "-h":
        options.help = true;
        break;
      default:
        throw new Error(
          token.startsWith("-") ? `Unknown option: ${token}` : `Unexpected argument: ${token}`,
        );
    }
    index += 1;
  }
  if (!options.help && !options.verifySentry && options.monument === undefined) {
    throw new Error("Missing required option: --monument <slug>");
  }
  return options;
}

/** Parsed `detail` subcommand options. */
export interface DetailCliOptions {
  monument: string;
  dryRun: boolean;
  force: boolean;
  json: boolean;
  auditCoverage: boolean;
  reResearch: boolean;
  requireAllAccepted: boolean;
  model?: string;
}

const DETAIL_USAGE =
  "Usage: tsx src/cli.ts detail <monument> [--dry-run] [--model <id>] [--force] [--json] " +
  "[--audit-coverage] [--re-research] [--require-all-accepted]";

/**
 * Parse the argv that follows the `detail` subcommand token.
 *
 * @param argv - Arguments after `detail` (the monument slug may come in any position).
 * @returns Parsed detail options.
 * @throws On unknown flags, a missing monument slug or a duplicated slug.
 */
export function parseDetailCliArgs(argv: string[]): DetailCliOptions {
  const options: DetailCliOptions = {
    monument: "",
    dryRun: false,
    force: false,
    json: false,
    auditCoverage: false,
    reResearch: false,
    requireAllAccepted: false,
  };
  let index = 0;
  while (index < argv.length) {
    const token = argv[index] as string;
    if (token === "--dry-run") {
      options.dryRun = true;
    } else if (token === "--force") {
      options.force = true;
    } else if (token === "--json") {
      options.json = true;
    } else if (token === "--audit-coverage") {
      options.auditCoverage = true;
    } else if (token === "--re-research") {
      options.reResearch = true;
    } else if (token === "--require-all-accepted") {
      options.requireAllAccepted = true;
    } else if (token === "--model" || token.startsWith("--model=")) {
      const inline = token.startsWith("--model=") ? token.slice("--model=".length) : undefined;
      const value = inline ?? argv[index + 1];
      if (value === undefined || value === "" || value.startsWith("--")) {
        throw new Error("Option --model requires a value");
      }
      options.model = value;
      if (inline === undefined) index += 1;
    } else if (token.startsWith("-")) {
      throw new Error(`Unknown detail option: ${token}`);
    } else {
      if (options.monument !== "") {
        throw new Error(`Unexpected argument: ${token}`);
      }
      options.monument = token;
    }
    index += 1;
  }
  if (options.monument === "") {
    throw new Error(DETAIL_USAGE);
  }
  return options;
}

/** Parsed `vlm-review` subcommand options. */
export interface VlmReviewCliOptions {
  monument: string;
  dryRun: boolean;
  json: boolean;
  strictViews: boolean;
  componentAudit: boolean;
  outPath?: string;
}

const VLM_REVIEW_USAGE =
  "Usage: tsx src/cli.ts vlm-review <monument> [--dry-run] [--json] [--strict-views] " +
  "[--no-component-audit] [--out <path>]";

/**
 * Parse the argv that follows the `vlm-review` subcommand token.
 *
 * @param argv - Arguments after `vlm-review` (the monument slug may come in any position).
 * @returns Parsed vlm-review options.
 * @throws On unknown flags, a missing monument slug or a duplicated slug.
 */
export function parseVlmReviewCliArgs(argv: string[]): VlmReviewCliOptions {
  const options: VlmReviewCliOptions = {
    monument: "",
    dryRun: false,
    json: false,
    strictViews: false,
    componentAudit: true,
  };
  let index = 0;
  while (index < argv.length) {
    const token = argv[index] as string;
    if (token === "--dry-run") {
      options.dryRun = true;
    } else if (token === "--json") {
      options.json = true;
    } else if (token === "--strict-views") {
      options.strictViews = true;
    } else if (token === "--no-component-audit") {
      options.componentAudit = false;
    } else if (token === "--out" || token.startsWith("--out=")) {
      const inline = token.startsWith("--out=") ? token.slice("--out=".length) : undefined;
      const value = inline ?? argv[index + 1];
      if (value === undefined || value === "" || value.startsWith("--")) {
        throw new Error("Option --out requires a value");
      }
      options.outPath = value;
      if (inline === undefined) index += 1;
    } else if (token.startsWith("-")) {
      throw new Error(`Unknown vlm-review option: ${token}`);
    } else {
      if (options.monument !== "") {
        throw new Error(`Unexpected argument: ${token}`);
      }
      options.monument = token;
    }
    index += 1;
  }
  if (options.monument === "") {
    throw new Error(VLM_REVIEW_USAGE);
  }
  return options;
}

/**
 * Rewrite `run <slug> [options]` into the flag form accepted by {@link parseCliArgs}.
 *
 * @param argv - Raw arguments after the script path.
 * @returns Arguments in `--monument <slug>` form, unchanged when no `run` subcommand is used.
 */
export function normalizeRunArgs(argv: string[]): string[] {
  if (argv[0] !== "run") return argv;
  const rest = argv.slice(1);
  const first = rest[0];
  if (first === undefined || first.startsWith("-")) return rest;
  return ["--monument", first, ...rest.slice(1)];
}

/**
 * CLI entry point.
 *
 * @param argv - Arguments after the script path.
 * @returns Process exit code: 0 passed, 2 awaiting approval, 1 failed/rolled back.
 */
export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  if (argv[0] === "detail") {
    return await runDetailCommand(argv.slice(1));
  }
  if (argv[0] === "vlm-review") {
    return await runVlmReviewCommand(argv.slice(1));
  }
  if (argv[0] === "silhouette") {
    return await runSilhouetteCommand(argv.slice(1));
  }
  let options: CliOptions;
  try {
    options = parseCliArgs(normalizeRunArgs(argv));
  } catch (error) {
    process.stderr.write(`${errorMessage(error)}\n`);
    return 1;
  }
  if (options.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  const orchestratorDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  loadOrchestratorEnv(path.join(orchestratorDir, ".env"));
  if (options.verifySentry) {
    return await runVerifySentry();
  }
  initSentry();
  const tracer = createSentryTracer();
  if (options.researchOnly) {
    return await runResearchCommand(options, path.resolve(orchestratorDir, ".."), tracer);
  }
  const state = await runPipeline({
    monument: options.monument as string,
    runsRoot: path.join(orchestratorDir, "runs"),
    sourceRoot: path.resolve(orchestratorDir, ".."),
    tracer,
    ...(options.fromStage === undefined ? {} : { fromStage: options.fromStage }),
    ...(options.toStage === undefined ? {} : { toStage: options.toStage }),
    resume: options.resume ? (options.resumeRunId ?? "latest") : false,
    dryRun: options.dryRun,
    approveMeshy: options.approveMeshy,
    approveDetail: options.approveDetail,
    budget: buildBudget(options),
    stageExecutors: createDefaultExecutors(),
  });
  printSummary(state);
  return exitCodeFor(state.status);
}

async function runSilhouetteCommand(argvAfterSilhouette: string[]): Promise<number> {
  const monument = argvAfterSilhouette.find((arg) => !arg.startsWith("-"));
  if (monument === undefined) {
    process.stderr.write(
      "Usage: cli.ts silhouette <monument> [--dry-run] [--overlay-dir <dir>] [--json]\n",
    );
    return 1;
  }
  if (argvAfterSilhouette.includes("--dry-run")) {
    process.stdout.write(`Dry run: would run the Stage 3.5 silhouette gate for ${monument} ($0)\n`);
    return 0;
  }
  const overlayIndex = argvAfterSilhouette.indexOf("--overlay-dir");
  const overlayDir = overlayIndex >= 0 ? argvAfterSilhouette[overlayIndex + 1] : undefined;
  const orchestratorDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const repoRoot = path.resolve(orchestratorDir, "..");
  try {
    const report = await runSilhouetteGate({
      monument,
      repoRoot,
      ...(overlayDir === undefined ? {} : { overlayDir }),
    });
    if (argvAfterSilhouette.includes("--json")) {
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Silhouette gate ${report.verdict} for ${monument}: ${report.geometryAudits.length} ` +
          `audit(s), ${report.defects.length} defect(s), ${report.durationMs} ms, $${report.costUsd}\n`,
      );
    }
    return report.verdict === "pass" ? 0 : 1;
  } catch (error) {
    process.stderr.write(`Silhouette gate failed: ${errorMessage(error)}\n`);
    return 1;
  }
}

async function runResearchCommand(
  options: CliOptions,
  repoRoot: string,
  tracer: ReturnType<typeof createSentryTracer>,
): Promise<number> {
  try {
    const names = await resolveMonumentNames(options, repoRoot);
    const result = await runResearchOnly({
      monument: options.monument as string,
      ...names,
      mode: options.researchMode,
      approveDeepResearch: options.approveDeepResearch,
      repoRoot,
      tracer,
    });
    printResearchSummary(result, repoRoot);
    if (result.bundle.eval?.ok !== true) return 1;
    await verifyPhotos(repoRoot, options.monument as string, result.bundle.photos);
    return 0;
  } catch (error) {
    tracer.captureError(error, { monument: options.monument, stage: "research" });
    process.stderr.write(`Research failed: ${errorMessage(error)}\n`);
    return 1;
  } finally {
    await tracer.flush(5000);
  }
}

async function runDetailCommand(argvAfterDetail: string[]): Promise<number> {
  let options: DetailCliOptions;
  try {
    options = parseDetailCliArgs(argvAfterDetail);
  } catch (error) {
    process.stderr.write(`${errorMessage(error)}\n`);
    return 1;
  }
  const orchestratorDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  loadOrchestratorEnv(path.join(orchestratorDir, ".env"));
  initSentry();
  const tracer = createSentryTracer();
  try {
    if (options.auditCoverage || options.reResearch) {
      return await runCoverageAuditCommand(options, orchestratorDir, tracer);
    }
    const repoRoot = path.resolve(orchestratorDir, "..");
    const report = await runDetailStage({
      monument: options.monument,
      repoRoot,
      dryRun: options.dryRun,
      force: options.force,
      ...(options.model === undefined ? {} : { model: options.model }),
      tracer,
    });
    const coverage = options.requireAllAccepted
      ? evaluateMonumentCoverage(repoRoot, options.monument, true)
      : undefined;
    if (options.json) {
      const payload = coverage === undefined ? report : { ...report, coverage };
      process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    } else {
      printDetailReport(report);
      if (coverage !== undefined) printCoverageReport(coverage);
    }
    const coverageFailed = coverage !== undefined && (!coverage.ok || !coverage.allPartsAccepted);
    return report.ok && !coverageFailed ? 0 : 1;
  } catch (error) {
    tracer.captureError(error, { monument: options.monument, stage: "component_detail" });
    process.stderr.write(`Detail stage failed: ${errorMessage(error)}\n`);
    return 1;
  } finally {
    await tracer.flush(5000);
  }
}

function evaluateMonumentCoverage(
  repoRoot: string,
  monument: string,
  requireAllAccepted: boolean,
): MonumentCoverageReport {
  const expectedPartIds = readMonumentPartIds(repoRoot, monument);
  const records = readDetailComponentCoverage(repoRoot, monument);
  return evaluateComponentCoverage(monument, expectedPartIds, records, { requireAllAccepted });
}

async function runCoverageAuditCommand(
  options: DetailCliOptions,
  orchestratorDir: string,
  tracer: ReturnType<typeof createSentryTracer>,
): Promise<number> {
  const repoRoot = path.resolve(orchestratorDir, "..");
  try {
    const coverage = evaluateMonumentCoverage(
      repoRoot,
      options.monument,
      options.requireAllAccepted,
    );
    const reResearch = options.reResearch
      ? await runCoverageReResearchLoop(coverage, { repoRoot, dryRun: options.dryRun, tracer })
      : undefined;
    if (options.json) {
      const payload = reResearch === undefined ? coverage : { ...coverage, reResearch };
      process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    } else {
      printCoverageReport(coverage, reResearch);
    }
    const requirementFailed = options.requireAllAccepted && !coverage.allPartsAccepted;
    return coverage.ok && !requirementFailed ? 0 : 1;
  } catch (error) {
    tracer.captureError(error, { monument: options.monument, stage: "component_detail" });
    process.stderr.write(`Coverage audit failed: ${errorMessage(error)}\n`);
    return 1;
  } finally {
    await tracer.flush(5000);
  }
}

function printCoverageReport(
  coverage: MonumentCoverageReport,
  reResearch?: CoverageReResearchSummary,
): void {
  const lines = [
    `Component coverage ${coverage.monument}: ${coverage.auditedParts}/${coverage.totalParts} parts ` +
      `(${(coverage.coverageRatio * 100).toFixed(1)}%) -> ${coverage.ok ? "PASS" : "FAIL"}`,
  ];
  for (const record of coverage.records) {
    const gap = record.researchGap === undefined ? "" : `  gap=${record.researchGap.reason}`;
    lines.push(
      `  ${record.partId.padEnd(14)} ${record.coverageStatus.padEnd(16)} ` +
        `score=${record.overallScore.toFixed(1)}${gap}`,
    );
  }
  for (const gate of coverage.gates) {
    lines.push(`  ${gate.passed ? "PASS" : "FAIL"} ${gate.id}: ${gate.detail}`);
  }
  if (coverage.researchGaps.length > 0) {
    lines.push(`  researchGaps (${coverage.researchGaps.length}):`);
    for (const gap of coverage.researchGaps) {
      lines.push(`    - ${gap.partId}: ${gap.reason}`);
      lines.push(`      vi: ${gap.queriesVi.join(" | ")}`);
      lines.push(`      en: ${gap.queriesEn.join(" | ")}`);
    }
  }
  if (reResearch !== undefined) {
    const mode = reResearch.dryRun ? "dry-run" : "live";
    lines.push(
      `Re-research (${mode}): ${reResearch.gapsProcessed} gap(s), ` +
        `acquired=${reResearch.acquiredPhotos.length} cost=$${reResearch.costUsd.toFixed(2)}`,
    );
    for (const result of reResearch.results) {
      lines.push(
        `  ${result.partId}: ${result.resolved ? "resolved" : "unresolved"} ` +
          `rounds=${result.roundsUsed} queries=${result.queriesTried.length} ` +
          `acquired=${result.acquiredPhotos.length}`,
      );
    }
  }
  process.stdout.write(`${lines.join("\n")}\n`);
}

function printDetailReport(report: DetailStageReport): void {
  const mode = report.dryRun ? "dry-run" : "live";
  const lines = [
    `Detail stage ${report.monument} (${mode}) -> ${report.ok ? "PASS" : "FAIL"}`,
    `  model=${report.model} plannedCalls=${report.plannedCalls} ` +
      `nanoBananaCalls=${report.nanoBananaCalls} estimatedCostUsd=$${report.estimatedCostUsd.toFixed(2)} ` +
      `cacheHits=${report.cacheHits} budget=${report.budget.maxNanoBananaCalls} calls/$${report.budget.maxDetailCostUsd.toFixed(2)}`,
  ];
  for (const item of report.items) {
    const cost = item.estimatedCostUsd > 0 ? ` ($${item.estimatedCostUsd.toFixed(2)})` : "";
    lines.push(`  ${item.id} [${item.tier}] ${item.status}${cost} - ${item.note}`);
  }
  for (const gate of report.gates) {
    lines.push(`  ${gate.passed ? "PASS" : "FAIL"} ${gate.id}: ${gate.detail}`);
  }
  process.stdout.write(`${lines.join("\n")}\n`);
}

async function runVlmReviewCommand(argvAfterCommand: string[]): Promise<number> {
  let options: VlmReviewCliOptions;
  try {
    options = parseVlmReviewCliArgs(argvAfterCommand);
  } catch (error) {
    process.stderr.write(`${errorMessage(error)}\n`);
    return 1;
  }
  const orchestratorDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  loadOrchestratorEnv(path.join(orchestratorDir, ".env"));
  initSentry();
  const tracer = createSentryTracer();
  try {
    const result = await runLiveVlmReview({
      monument: options.monument,
      baseDir: path.resolve(orchestratorDir, ".."),
      dryRun: options.dryRun,
      strictViews: options.strictViews,
      includeComponentAudit: options.componentAudit,
      ...(options.outPath === undefined ? {} : { outPath: options.outPath }),
      tracer,
    });
    if (options.json) {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      printVlmReviewReport(result);
    }
    return result.passed ? 0 : 1;
  } catch (error) {
    tracer.captureError(error, { monument: options.monument, stage: "vlm_review" });
    process.stderr.write(`VLM review failed: ${errorMessage(error)}\n`);
    return 1;
  } finally {
    await tracer.flush(5000);
  }
}

function printVlmReviewReport(result: LiveVlmReviewResult): void {
  const mode = result.dryRun ? "dry-run" : "live";
  const lines = [
    `VLM review ${result.monument} (${mode}) -> ${result.passed ? "PASS" : "FAIL"}`,
    `  model=${result.model} renders=${result.renders.length} ` +
      `references=${result.references.length} missingViews=${result.missingViews.length} ` +
      `calls=${result.calls}`,
  ];
  if (result.views.length > 0) lines.push(`  views: ${result.views.join(", ")}`);
  if (result.missingViews.length > 0) {
    lines.push(`  missing views: ${result.missingViews.join(", ")}`);
  }
  for (const render of result.renders) lines.push(`  render: ${render}`);
  for (const reference of result.references) lines.push(`  reference: ${reference}`);
  if (result.critique !== undefined) {
    lines.push(`  score=${result.critique.score.toFixed(1)} pass=${result.critique.pass}`);
    lines.push(`  summary: ${result.critique.summary}`);
    for (const defect of result.critique.defects) {
      lines.push(`  [${defect.severity}] ${defect.part}: ${defect.issue} (fix: ${defect.fix})`);
    }
  }
  for (const finding of result.componentFindings) {
    lines.push(`  [${finding.status}] ${finding.component}: ${finding.note}`);
  }
  for (const warning of result.warnings) lines.push(`  warning: ${warning}`);
  if (result.reportPath !== undefined) lines.push(`  report: ${result.reportPath}`);
  process.stdout.write(`${lines.join("\n")}\n`);
}

async function resolveMonumentNames(
  options: CliOptions,
  repoRoot: string,
): Promise<{ nameVi: string; nameEn: string }> {
  const slug = options.monument as string;
  const fromYaml =
    options.nameVi === undefined || options.nameEn === undefined
      ? await readMonumentNames(researchDirs(repoRoot, slug).sourcesYaml)
      : {};
  const nameVi = options.nameVi ?? fromYaml.vi;
  const nameEn = options.nameEn ?? fromYaml.en;
  if (nameVi === undefined || nameEn === undefined) {
    throw new Error(
      `No monument names for "${slug}": pass --name-vi and --name-en, or set monument.name ` +
        `in source-scraper/SOURCES/${slug}/sources.yaml`,
    );
  }
  return { nameVi, nameEn };
}

function printResearchSummary(result: Stage0ResearchResult, repoRoot: string): void {
  const { bundle } = result;
  const report = bundle.eval;
  const lines = [
    `Research ${bundle.runId} (${bundle.monument}, ${bundle.mode}) -> ${report?.ok ? "PASS" : "FAIL"}`,
    `  sources=${bundle.sources.length} photos=${bundle.photos.length} claims=${bundle.claims.length}`,
  ];
  if (report) {
    lines.push(
      `  citationPrecision=${report.citationPrecision} raceScore=${report.raceScore}`,
      ...report.gates.map(
        (gate) => `  ${gate.ok ? "PASS" : "FAIL"} ${gate.gate}${gate.skipped ? " (skipped)" : ""}: ${gate.detail}`,
      ),
    );
  }
  for (const artifact of Object.values(result.artifacts)) {
    lines.push(`  wrote ${path.relative(repoRoot, artifact)}`);
  }
  process.stdout.write(`${lines.join("\n")}\n`);
}

function buildBudget(options: CliOptions): Partial<BudgetConfig> {
  const budget: Partial<BudgetConfig> = {};
  if (options.maxCadTurns !== undefined) budget.maxCadTurns = options.maxCadTurns;
  if (options.maxVlmRounds !== undefined) budget.maxVlmRounds = options.maxVlmRounds;
  if (options.maxMeshyCredits !== undefined) budget.maxMeshyCredits = options.maxMeshyCredits;
  return budget;
}

function exitCodeFor(status: RunState["status"]): number {
  if (status === "passed") return 0;
  if (status === "awaiting_approval") return 2;
  return 1;
}

function printSummary(state: RunState): void {
  const lines = [
    `Run ${state.runId} (${state.monument}) -> ${state.status}`,
    `State: runs/${state.monument}/${state.runId}/run-state.json`,
  ];
  for (const stage of STAGE_ORDER) {
    const record = state.stages[stage];
    const summary = record.summary === undefined ? "" : ` - ${record.summary}`;
    const error = record.error === undefined ? "" : ` [error: ${record.error}]`;
    lines.push(`  ${stage}: ${record.status}${summary}${error}`);
  }
  if (state.status === "awaiting_approval") {
    lines.push(
      state.stages.detail.status === "awaiting_approval"
        ? "HITL Gate 2 is awaiting approval. Review the plan, then re-run with --resume --approve-detail."
        : "HITL Gate 1 is awaiting approval. Review the plan, then re-run with --approve-meshy.",
    );
  }
  process.stdout.write(`${lines.join("\n")}\n`);
}

async function runVerifySentry(): Promise<number> {
  const result = await verifySentryPipeline();
  if (!result.enabled) {
    process.stderr.write(
      "--verify-sentry needs SENTRY_DSN (set it in orchestrator/.env or the environment).\n",
    );
    return 1;
  }
  if (result.eventId === undefined) {
    process.stderr.write(`Sentry verification sent no error event (runId=${result.runId}).\n`);
    return 1;
  }
  process.stdout.write(
    `Sentry verification sent: eventId=${result.eventId} runId=${result.runId}\n`,
  );
  return 0;
}

function splitFlag(token: string): [string, string | undefined] {
  const equals = token.indexOf("=");
  if (!token.startsWith("--") || equals === -1) return [token, undefined];
  return [token.slice(0, equals), token.slice(equals + 1)];
}

function requireValue(flag: string, value: string | undefined): string {
  if (value === undefined || value === "") {
    throw new Error(`Option ${flag} requires a value`);
  }
  return value;
}

function requireStage(flag: string, value: string): StageName {
  if (!(STAGE_ORDER as readonly string[]).includes(value)) {
    throw new Error(
      `Invalid stage for ${flag}: "${value}". Valid stages: ${STAGE_ORDER.join(", ")}`,
    );
  }
  return value as StageName;
}

function requireResearchMode(flag: string, value: string): ResearchMode {
  const parsed = ResearchModeSchema.safeParse(value);
  if (!parsed.success) {
    throw new Error(`Invalid value for ${flag}: "${value}". Valid modes: fast, auto, deep`);
  }
  return parsed.data;
}

function requireInt(flag: string, value: string, minimum: number): number {
  if (!/^\d+$/.test(value)) {
    throw new Error(`Option ${flag} expects an integer, got "${value}"`);
  }
  const parsed = Number.parseInt(value, 10);
  if (parsed < minimum) {
    throw new Error(`Option ${flag} must be >= ${minimum}, got ${parsed}`);
  }
  return parsed;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isMainModule(metaUrl: string): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return path.resolve(entry) === fileURLToPath(metaUrl);
  } catch {
    return false;
  }
}

if (isMainModule(import.meta.url)) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      process.stderr.write(`${errorMessage(error)}\n`);
      process.exitCode = 1;
    });
}
