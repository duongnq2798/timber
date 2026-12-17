import path from "node:path";
import { fileURLToPath } from "node:url";

/** texture-pipeline/ root, resolved from this module's location. */
export const PROJECT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

/** Declarative material manifests and reference crops. */
export const SOURCES_DIR = path.join(PROJECT_ROOT, "SOURCES");

/** Cached CC0 downloads and calibrated working maps. */
export const WORK_DIR = path.join(PROJECT_ROOT, "work");

/** Packed WebP maps, manifest and eval report. */
export const OUT_DIR = path.join(PROJECT_ROOT, "out");

/** Heritage texture output consumed by the viewer (synced only when eval passes). */
export const HERITAGE_TEXTURES_DIR = path.resolve(
  PROJECT_ROOT,
  "../public/textures/heritage",
);

export function materialsYamlPath(monument: string): string {
  return path.join(SOURCES_DIR, monument, "materials.yaml");
}

/** Declarative sculpt spec for one monument (Meshy + normalization source of truth). */
export function sculptsYamlPath(monument: string): string {
  return path.join(SOURCES_DIR, monument, "sculpts.yaml");
}

export function refCropsDir(monument: string): string {
  return path.join(SOURCES_DIR, monument, "ref-crops");
}

export function workMonumentDir(monument: string): string {
  return path.join(WORK_DIR, monument);
}

export function rawMaterialDir(monument: string, id: string): string {
  return path.join(workMonumentDir(monument), "raw", id);
}

export function calibratedMaterialDir(monument: string, id: string): string {
  return path.join(workMonumentDir(monument), "calibrated", id);
}

export function outMonumentDir(monument: string): string {
  return path.join(OUT_DIR, monument);
}

export function mapsDir(monument: string): string {
  return path.join(outMonumentDir(monument), "maps");
}

/** Raw Meshy sculpt downloads (gitignored; local source only). */
export function rawSculptDir(monument: string): string {
  return path.join(SOURCES_DIR, monument, "raw-sculpts");
}

/** Normalized heritage sculpt GLBs produced by normalize-sculpt.ts. */
export function sculptsOutDir(monument: string): string {
  return path.join(outMonumentDir(monument), "sculpts");
}

/** Size, bounds and topology report for the normalized heritage sculpts. */
export function sculptReportPath(monument: string): string {
  return path.join(outMonumentDir(monument), "sculpt-report.json");
}

/** Secret-free receipts of every Meshy API generation run. */
export function meshyReceiptPath(monument: string): string {
  return path.join(workMonumentDir(monument), "meshy-receipts.json");
}

/** Heritage model directory consumed by the viewer. */
export function heritageModelsMonumentDir(monument: string): string {
  return path.resolve(PROJECT_ROOT, "../public/models", monument, "heritage");
}

export function manifestPath(monument: string): string {
  return path.join(outMonumentDir(monument), "manifest.json");
}

export function evalReportPath(monument: string): string {
  return path.join(outMonumentDir(monument), "eval-report.json");
}

export function creditsPath(monument: string): string {
  return path.join(outMonumentDir(monument), "CREDITS.md");
}

export function heritageMonumentDir(monument: string): string {
  return path.join(HERITAGE_TEXTURES_DIR, monument);
}

/** Read `--monument <id>` (or `--monument=<id>`) from argv; default chua-mot-cot. */
export function parseMonumentArg(argv: string[] = process.argv.slice(2)): string {
  let monument = "chua-mot-cot";
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--monument") {
      const value = argv[index + 1];
      if (!value) throw new Error("--monument requires a value");
      monument = value;
      index += 1;
    } else if (arg.startsWith("--monument=")) {
      const value = arg.slice("--monument=".length);
      if (!value) throw new Error("--monument requires a value");
      monument = value;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return monument;
}

/** True when the module at `metaUrl` is the process entry point. */
export function isMainModule(metaUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return path.resolve(entry) === fileURLToPath(metaUrl);
  } catch {
    return false;
  }
}
