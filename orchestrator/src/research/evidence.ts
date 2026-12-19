import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { z } from "zod";
import { PhotoManifestSchema, screenStage0Photos } from "./quality-screen.js";

export function digest(bytes: Buffer | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function readEvidence(root: string, monument: string) {
  const dir = join(root, "data/research", monument);
  const manifest = PhotoManifestSchema.parse(
    JSON.parse(readFileSync(join(dir, "photos.json"), "utf8")),
  );
  if (manifest.monument !== monument)
    throw Error("Photo collection belongs to another monument");
  const ids = new Set<string>();
  const hashes = new Set<string>();
  for (const p of manifest.photos) {
    if (!resolve(root, p.localPath).startsWith(resolve(dir, "photos") + sep))
      throw Error("Invalid plate path");
    if (ids.has(p.id) || hashes.has(p.sha256))
      throw Error("Duplicate photo: " + p.id);
    if (digest(readFileSync(join(root, p.localPath))) !== p.sha256)
      throw Error("Photo changed: " + p.id);
    if (!p.author.trim() || !p.license.trim() || !p.title.trim())
      throw Error("Uncredited photo: " + p.id);
    z.string().url().parse(p.url);
    ids.add(p.id);
    hashes.add(p.sha256);
  }
  return manifest.photos;
}

export async function verifyResearch(root: string, monument: string) {
  return verifyPhotos(root, monument, readEvidence(root, monument));
}

export async function verifyPhotos(
  root: string,
  monument: string,
  photos: ReturnType<typeof readEvidence>,
) {
  const report = await screenStage0Photos({ repoRoot: root, monument, photos });
  if (!report.ok)
    throw Error("Re-research required: " + report.warnings.join(", "));
  for (const [i, p] of report.photos.entries()) {
    const original = photos[i]!;
    if (
      p.width !== original.width ||
      p.height !== original.height ||
      Math.min(p.width, p.height) < 640
    )
      throw Error("Use original resolution for " + p.id);
  }
  const sources = new Set(photos.map((p) => p.url));
  if (sources.size < 3) throw Error("Need three independent source images");
  return report;
}
