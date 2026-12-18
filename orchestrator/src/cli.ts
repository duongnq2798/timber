/**
 * Command-line entry point for the Timber v3.0 orchestrator.
 *
 * Parses flags, loads `orchestrator/.env` without ever logging values, runs the
 * pipeline, and exits 0 (passed), 2 (awaiting approval) or 1 (failed/rolled back).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runPipeline, type StageExecutor, type StageExecutors } from "./runner.js";
import {
  NOOP_TRACER,
  STAGE_ORDER,
  type BudgetConfig,
  type RunState,
  type StageName,
  type TraceRecorder,
} from "./types.js";

/** Parsed CLI options. */
export interface CliOptions {
  monument?: string;
  fromStage?: StageName;
  toStage?: StageName;
  resume: boolean;
  resumeRunId?: string;
  dryRun: boolean;
  approveMeshy: boolean;
  maxCadTurns?: number;
  maxVlmRounds?: number;
  maxMeshyCredits?: number;
  verifySentry: boolean;
  help: boolean;
}

const USAGE = [
  "Usage: tsx src/cli.ts --monument <slug> [options]",
  "",
  "Options:",
  "  --monument <slug>          Monument to build (required unless --verify-sentry)",
  "  --from <stage>             First stage (init|extract|cad|texture|sculpts|vlm_review|verify)",
  "  --to <stage>               Last stage to run (inclusive)",
  "  --resume [runId|latest]    Resume an existing run (skips stages already passed)",
  "  --dry-run                  Report stage plans without mutating or calling paid APIs",
  "  --approve-meshy            HITL Gate 1 approval to spend Meshy credits in the sculpts stage",
  "  --max-cad-turns <n>        Override budget.maxCadTurns",
  "  --max-vlm-rounds <n>       Override budget.maxVlmRounds",
  "  --max-meshy-credits <n>    Override budget.maxMeshyCredits",
  "  --verify-sentry            Send a sample trace and error to Sentry to verify the pipeline",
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
    verifySentry: false,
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

/**
 * Load KEY=VALUE pairs from a `.env` file into an environment object.
 *
 * Existing environment variables win. Only key names are returned; values are never
 * logged or exposed.
 *
 * @param filePath - Path to the `.env` file; missing files are a silent no-op.
 * @param env - Target environment object (defaults to `process.env`).
 * @returns The list of keys that were loaded.
 */
export function loadEnvFile(
  filePath: string,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  if (!existsSync(filePath)) return [];
  const loaded: string[] = [];
  for (const rawLine of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) continue;
    const assignment = line.startsWith("export ") ? line.slice(7) : line;
    const equals = assignment.indexOf("=");
    if (equals <= 0) continue;
    const key = assignment.slice(0, equals).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (env[key] !== undefined) continue;
    env[key] = stripQuotes(assignment.slice(equals + 1).trim());
    loaded.push(key);
  }
  return loaded;
}

/**
 * Build the Wave 1 fallback executors.
 *
 * Worker B/C modules are not wired in Wave 1; each stage reports `skipped` with a clear
 * note so no stage claims work it did not do. Wave 2 replaces this with real executors.
 *
 * @returns One fallback executor per stage in `STAGE_ORDER`.
 */
export function createDefaultExecutors(): StageExecutors {
  const executors: StageExecutors = {};
  for (const stage of STAGE_ORDER) {
    const fallback: StageExecutor = async () => ({
      status: "skipped",
      summary: `Wave 1 fallback: "${stage}" executor not wired yet (Wave 2 connects real tools).`,
    });
    executors[stage] = fallback;
  }
  return executors;
}

/**
 * CLI entry point.
 *
 * @param argv - Arguments after the script path.
 * @returns Process exit code: 0 passed, 2 awaiting approval, 1 failed/rolled back.
 */
export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  let options: CliOptions;
  try {
    options = parseCliArgs(argv);
  } catch (error) {
    process.stderr.write(`${errorMessage(error)}\n`);
    return 1;
  }
  if (options.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  const orchestratorDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  loadEnvFile(path.join(orchestratorDir, ".env"));
  if (options.verifySentry) {
    return await runVerifySentry();
  }
  const tracer = await loadTracer();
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
    budget: buildBudget(options),
    stageExecutors: createDefaultExecutors(),
  });
  printSummary(state);
  return exitCodeFor(state.status);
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
      "HITL Gate 1 is awaiting approval. Review the plan, then re-run with --approve-meshy.",
    );
  }
  process.stdout.write(`${lines.join("\n")}\n`);
}

async function loadTracer(): Promise<TraceRecorder> {
  const mod = await importSiblingModule("./tracing.ts");
  if (mod === null || typeof mod.createSentryTracer !== "function") {
    return NOOP_TRACER;
  }
  const tracer = (mod.createSentryTracer as () => TraceRecorder)();
  return tracer ?? NOOP_TRACER;
}

async function runVerifySentry(): Promise<number> {
  const mod = await importSiblingModule("./tracing.ts");
  if (mod === null || typeof mod.verifySentryPipeline !== "function") {
    process.stderr.write(
      "--verify-sentry needs tracing.ts from Worker C (not present in this Wave 1 build).\n",
    );
    return 1;
  }
  const ok = await (mod.verifySentryPipeline as () => Promise<boolean | undefined>)();
  return ok === false ? 1 : 0;
}

async function importSiblingModule(fileName: string): Promise<Record<string, unknown> | null> {
  const url = new URL(fileName, import.meta.url);
  try {
    return (await import(url.href)) as Record<string, unknown>;
  } catch (error) {
    if (isMissingModule(error, url, fileName)) return null;
    throw error;
  }
}

function isMissingModule(error: unknown, url: URL, fileName: string): boolean {
  if (error === null || typeof error !== "object") return false;
  const code = (error as NodeJS.ErrnoException).code;
  const message = error instanceof Error ? error.message : "";
  if (code !== "ERR_MODULE_NOT_FOUND") return false;
  return (
    message.includes(url.href) ||
    message.includes(fileURLToPath(url)) ||
    message.includes(fileName)
  );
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

function stripQuotes(value: string): string {
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    return value.slice(1, -1);
  }
  return value;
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
