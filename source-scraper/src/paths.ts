import path from "node:path";
import { fileURLToPath } from "node:url";

export const PROJECT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

export const TIMBER_DATA_DIR = path.resolve(PROJECT_ROOT, "../data");

export type CliOptions = {
  monument: string;
  sample?: number;
  force: boolean;
  help: boolean;
};

function parseSample(value: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`--sample must be a positive integer, got "${value}"`);
  }
  return parsed;
}

export function parseCliArgs(argv: string[] = process.argv.slice(2)): CliOptions {
  const options: CliOptions = {
    monument: "chua-mot-cot",
    force: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg === "--force") {
      options.force = true;
    } else if (arg === "--monument") {
      const value = argv[i + 1];
      if (!value) throw new Error("--monument requires a value");
      options.monument = value;
      i += 1;
    } else if (arg.startsWith("--monument=")) {
      const value = arg.slice("--monument=".length);
      if (!value) throw new Error("--monument requires a value");
      options.monument = value;
    } else if (arg === "--sample") {
      const value = argv[i + 1];
      if (!value) throw new Error("--sample requires a positive integer");
      options.sample = parseSample(value);
      i += 1;
    } else if (arg.startsWith("--sample=")) {
      options.sample = parseSample(arg.slice("--sample=".length));
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

export function isMainModule(metaUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return path.resolve(entry) === fileURLToPath(metaUrl);
  } catch {
    return false;
  }
}

export function sourcesDir(monument: string): string {
  return path.join(PROJECT_ROOT, "SOURCES", monument);
}

export function localDir(monument: string): string {
  return path.join(sourcesDir(monument), "local");
}

export function workDir(monument: string): string {
  return path.join(PROJECT_ROOT, "work", monument);
}

export function rawDir(monument: string): string {
  return path.join(workDir(monument), "raw");
}

export function outDir(monument: string): string {
  return path.join(PROJECT_ROOT, "out", monument);
}

export function chunksPath(monument: string): string {
  return path.join(workDir(monument), "chunks.jsonl");
}

export function extractedPath(monument: string): string {
  return path.join(workDir(monument), "extracted.json");
}

export function crawlReportPath(monument: string): string {
  return path.join(workDir(monument), "crawl-report.json");
}
