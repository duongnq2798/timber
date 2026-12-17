import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import path from "node:path";
import {
  heritageModelsMonumentDir,
  isMainModule,
  parseMonumentArg,
  PROJECT_ROOT,
  sculptReportPath,
} from "./paths";

/** Default hard cap on every normalized sculpt GLB (500 KB). */
export const SCULPT_MAX_BYTES = 512000;

export type SculptReportFile = {
  monument: string;
  maxOutputBytes: number;
  sculpts: { name: string; outputFile: string; bytes: number }[];
};

export type SyncSculptsOptions = {
  reportPath?: string;
  destDir?: string;
  maxBytes?: number;
};

function loadSculptReport(reportPath: string): SculptReportFile {
  if (!existsSync(reportPath)) {
    throw new Error(
      `missing ${reportPath}; run 'make sculpts' first`,
    );
  }
  const parsed = JSON.parse(readFileSync(reportPath, "utf8")) as Partial<SculptReportFile>;
  if (!Array.isArray(parsed.sculpts) || parsed.sculpts.length === 0) {
    throw new Error(`${reportPath} lists no normalized sculpts; run 'make sculpts' first`);
  }
  return parsed as SculptReportFile;
}

function maxBytesFromEnv(): number {
  const raw = process.env.SCULPT_MAX_BYTES;
  if (raw === undefined || raw === "") return SCULPT_MAX_BYTES;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`SCULPT_MAX_BYTES must be a positive integer, got "${raw}"`);
  }
  return parsed;
}

/**
 * Copy every normalized sculpt listed in sculpt-report.json to the viewer's
 * heritage model directory after checking its size cap.
 */
export function syncMonumentSculpts(
  monument: string,
  options: SyncSculptsOptions = {},
): string[] {
  const reportPath = options.reportPath ?? sculptReportPath(monument);
  const destDir = options.destDir ?? heritageModelsMonumentDir(monument);
  const maxBytes = options.maxBytes ?? maxBytesFromEnv();
  const report = loadSculptReport(reportPath);
  const cap = Math.min(maxBytes, report.maxOutputBytes ?? maxBytes);
  mkdirSync(destDir, { recursive: true });
  const synced: string[] = [];
  for (const entry of report.sculpts) {
    const source = path.resolve(PROJECT_ROOT, entry.outputFile);
    if (!existsSync(source)) {
      throw new Error(`missing ${source}; run 'make sculpts' first`);
    }
    const size = statSync(source).size;
    if (size > cap) {
      throw new Error(
        `${entry.outputFile} is ${size} bytes (> ${cap}); refusing to sync`,
      );
    }
    const target = path.join(destDir, path.basename(entry.outputFile));
    copyFileSync(source, target);
    synced.push(path.basename(entry.outputFile));
  }
  return synced;
}

function main(): void {
  const monument = parseMonumentArg();
  const synced = syncMonumentSculpts(monument);
  console.log(
    `synced ${synced.join(" + ")} -> ${heritageModelsMonumentDir(monument)}`,
  );
}

if (isMainModule(import.meta.url)) {
  try {
    main();
  } catch (error: unknown) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
