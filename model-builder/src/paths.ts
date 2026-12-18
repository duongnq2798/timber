import path from "node:path";
import { fileURLToPath } from "node:url";

/** model-builder/ root, resolved from this module's location. */
export const PROJECT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

/** Shared building data lives in the timber repo root (../data). */
export const DATA_DIR = path.resolve(PROJECT_ROOT, "../data");
export const BUILDING_DATA_PATH = path.join(DATA_DIR, "chua-mot-cot.json");

/** Shared building data file of one monument (data/<monument>.json). */
export function buildingDataPath(monument: string): string {
  return path.join(DATA_DIR, `${monument}.json`);
}

/** Declarative scene specs (hypergraph) live in model-builder/specs. */
export const SPECS_DIR = path.join(PROJECT_ROOT, "specs");

/** Ground-truth photo of Chùa Một Cột, used by the on-demand VLM diff. */
export const REFERENCE_IMAGE_PATH = path.resolve(
  PROJECT_ROOT,
  "../docs/real-chua-mot-cot-reference.jpg",
);

export const WORK_DIR = path.join(PROJECT_ROOT, "work");
export const OUT_DIR = path.join(PROJECT_ROOT, "out");

export function workMonumentDir(monument: string): string {
  return path.join(WORK_DIR, monument);
}

export function outMonumentDir(monument: string): string {
  return path.join(OUT_DIR, monument);
}

export function partsDir(monument: string): string {
  return path.join(outMonumentDir(monument), "parts");
}

export function previewsDir(monument: string): string {
  return path.join(outMonumentDir(monument), "previews");
}

export function blueprintsDir(monument: string): string {
  return path.join(outMonumentDir(monument), "blueprints");
}

export function lintReportPath(monument: string): string {
  return path.join(outMonumentDir(monument), "lint-report.json");
}

/** Path of a monument's scene hypergraph spec. */
export function hypergraphPath(monument: string): string {
  return path.join(SPECS_DIR, `${monument}.hypergraph.json`);
}

/** Path of the on-demand VLM diff report. */
export function vlmDiffReportPath(monument: string): string {
  return path.join(outMonumentDir(monument), "vlm-diff-report.json");
}

/** Path of a generated .sculta script (part name or "assembly"). */
export function scriptPath(monument: string, name: string): string {
  return path.join(workMonumentDir(monument), `${name}.sculta`);
}

/** Directory holding the semantic material export scripts of one monument. */
export function semanticScriptsDir(monument: string): string {
  return path.join(workMonumentDir(monument), "semantic");
}

/** Path of a generated semantic export script for one part. */
export function semanticScriptPath(monument: string, name: string): string {
  return path.join(semanticScriptsDir(monument), `${name}.sculta`);
}

/**
 * Read `--monument <id>`, `--monument=<id>` or a bare positional `<id>` from
 * argv; default chua-mot-cot.
 */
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
    } else if (!arg.startsWith("-")) {
      monument = arg;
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
