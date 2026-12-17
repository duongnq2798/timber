import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  creditsPath,
  evalReportPath,
  heritageMonumentDir,
  isMainModule,
  manifestPath,
  mapsDir,
  parseMonumentArg,
} from "./paths";
import { EvalReportSchema, TextureManifestSchema } from "./schema";

export type SyncResult = {
  monument: string;
  destination: string;
  files: string[];
};

/**
 * Copy the packed WebP maps and manifest into public/textures/heritage/<monument>
 * only when eval-report.json exists and reports ok: true.
 */
export function syncHeritageTextures(monument: string): SyncResult {
  const reportFile = evalReportPath(monument);
  if (!existsSync(reportFile)) {
    throw new Error(
      `Missing ${reportFile}; run "make eval" and fix every gate before syncing`,
    );
  }
  const report = EvalReportSchema.parse(
    JSON.parse(readFileSync(reportFile, "utf8")),
  );
  if (!report.ok) {
    throw new Error(
      `eval-report.json for ${monument} is not ok; refusing to sync heritage textures`,
    );
  }
  const manifestFile = manifestPath(monument);
  if (!existsSync(manifestFile)) {
    throw new Error(`Missing ${manifestFile}; run "make pack" first`);
  }
  const manifest = TextureManifestSchema.parse(
    JSON.parse(readFileSync(manifestFile, "utf8")),
  );
  const sourceDir = mapsDir(monument);
  const destination = heritageMonumentDir(monument);
  mkdirSync(destination, { recursive: true });
  const files: string[] = [];
  for (const name of readdirSync(sourceDir)) {
    if (!name.endsWith(".webp")) continue;
    copyFileSync(path.join(sourceDir, name), path.join(destination, name));
    files.push(name);
  }
  for (const entry of manifest.materials) {
    for (const mapName of Object.values(entry.maps)) {
      if (!files.includes(mapName)) {
        throw new Error(`manifest.json references missing map ${mapName}`);
      }
    }
  }
  copyFileSync(manifestFile, path.join(destination, "manifest.json"));
  files.push("manifest.json");
  const credits = creditsPath(monument);
  if (existsSync(credits)) {
    copyFileSync(credits, path.join(destination, "CREDITS.md"));
    files.push("CREDITS.md");
  }
  return { monument, destination, files };
}

function main(): void {
  const monument = parseMonumentArg();
  const result = syncHeritageTextures(monument);
  console.log(
    `synced ${result.files.length} files to ${result.destination}`,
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
