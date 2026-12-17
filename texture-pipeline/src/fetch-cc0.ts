import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  creditsPath,
  isMainModule,
  materialsYamlPath,
  parseMonumentArg,
  rawMaterialDir,
} from "./paths";
import { loadMaterialsManifest, type MaterialSpec } from "./schema";

/** Poly Haven public API endpoints (no API key needed, CC0 assets). */
export const POLYHAVEN_FILES_URL = "https://api.polyhaven.com/files";
export const POLYHAVEN_INFO_URL = "https://api.polyhaven.com/info";
export const USER_AGENT = "TimberTexturePipeline/1.0";
export const PREFERRED_RESOLUTION = "1k";

export type PolyHavenFileEntry = { url?: string; size?: number };
export type PolyHavenMapVariants = Record<
  string,
  Record<string, PolyHavenFileEntry>
>;
export type PolyHavenFiles = Record<string, PolyHavenMapVariants>;

export type NormalConvention = "opengl" | "directx";

export type PolyHavenPickedUrls = {
  albedo: string;
  normal: string;
  normalConvention: NormalConvention;
  ao: string | null;
  roughness: string | null;
  arm: string | null;
};

const FORMAT_PREFERENCE = ["png", "jpg", "jpeg", "webp"] as const;

function pickVariant(
  variants: PolyHavenMapVariants | undefined,
  resolution: string,
): string | null {
  if (variants === undefined) return null;
  const res = variants[resolution] ?? variants["2k"] ?? variants["4k"];
  if (res === undefined) return null;
  for (const format of FORMAT_PREFERENCE) {
    const entry = res[format];
    if (entry?.url !== undefined) return entry.url;
  }
  for (const entry of Object.values(res)) {
    if (entry.url !== undefined) return entry.url;
  }
  return null;
}

function firstMap(
  files: PolyHavenFiles,
  keys: string[],
  resolution: string,
): string | null {
  for (const key of keys) {
    const url = pickVariant(files[key], resolution);
    if (url !== null) return url;
  }
  return null;
}

/**
 * Pick the 1k map URLs of one Poly Haven asset, preferring the OpenGL +Y
 * normal map (`nor_gl`) and never silently using a DirectX normal.
 */
export function pickPolyHavenUrls(
  files: PolyHavenFiles,
  resolution: string = PREFERRED_RESOLUTION,
): PolyHavenPickedUrls {
  const albedo = firstMap(files, ["Diffuse", "diffuse", "col", "diff"], resolution);
  if (albedo === null) {
    throw new Error("Poly Haven files JSON has no diffuse/albedo map");
  }
  const norGl = pickVariant(files["nor_gl"], resolution);
  const norDx = pickVariant(files["nor_dx"], resolution);
  if (norGl === null && norDx === null) {
    throw new Error("Poly Haven files JSON has no normal map (nor_gl/nor_dx)");
  }
  return {
    albedo,
    normal: norGl ?? (norDx as string),
    normalConvention: norGl !== null ? "opengl" : "directx",
    ao: firstMap(files, ["AO", "ao"], resolution),
    roughness: firstMap(files, ["Rough", "rough"], resolution),
    arm: firstMap(files, ["arm", "ARM"], resolution),
  };
}

/**
 * True when the asset only ships a combined ARM map for the missing channel:
 * R = AO, G = Roughness, B = Metalness (decoded later by calibrate.ts).
 */
export function shouldDownloadArm(urls: PolyHavenPickedUrls): boolean {
  if (urls.arm === null) return false;
  return urls.ao === null || urls.roughness === null;
}

export type FetchLike = typeof fetch;

async function fetchJson<T>(
  url: string,
  fetchFn: FetchLike,
): Promise<T> {
  const response = await fetchFn(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 200);
    throw new Error(`Poly Haven request failed (HTTP ${response.status}) for ${url}: ${detail}`);
  }
  return (await response.json()) as T;
}

function extensionOf(url: string): string {
  const ext = path.extname(new URL(url).pathname).toLowerCase();
  return ext.length > 1 ? ext : ".png";
}

async function downloadTo(
  url: string,
  destWithoutExt: string,
  fetchFn: FetchLike,
): Promise<string> {
  const dest = `${destWithoutExt}${extensionOf(url)}`;
  if (existsSync(dest)) return dest;
  const response = await fetchFn(url, { headers: { "User-Agent": USER_AGENT } });
  if (!response.ok) {
    throw new Error(`Poly Haven download failed (HTTP ${response.status}): ${url}`);
  }
  mkdirSync(path.dirname(dest), { recursive: true });
  writeFileSync(dest, Buffer.from(await response.arrayBuffer()));
  return dest;
}

export type PolyHavenCredit = {
  id: string;
  assetId: string;
  name: string;
  authors: string;
  license: string;
  url: string;
};

export type FetchResult = {
  id: string;
  files: string[];
  credit: PolyHavenCredit;
};

export type FetchPolyHavenOptions = {
  /** Override the raw cache directory (tests use a temp folder). */
  rawDir?: string;
};

/** Fetch and cache the 1k CC0 maps of one Poly Haven material. */
export async function fetchPolyHavenMaterial(
  monument: string,
  spec: MaterialSpec,
  fetchFn: FetchLike = fetch,
  options: FetchPolyHavenOptions = {},
): Promise<FetchResult> {
  const assetId = spec.source.assetId;
  if (assetId === undefined) {
    throw new Error(`Material ${spec.id} has no Poly Haven assetId`);
  }
  const files = await fetchJson<PolyHavenFiles>(
    `${POLYHAVEN_FILES_URL}/${assetId}`,
    fetchFn,
  );
  const urls = pickPolyHavenUrls(files);
  const dir = options.rawDir ?? rawMaterialDir(monument, spec.id);
  const written: string[] = [];
  written.push(await downloadTo(urls.albedo, path.join(dir, "albedo"), fetchFn));
  written.push(await downloadTo(urls.normal, path.join(dir, "normal"), fetchFn));
  if (urls.ao !== null) {
    written.push(await downloadTo(urls.ao, path.join(dir, "ao"), fetchFn));
  }
  if (urls.roughness !== null) {
    written.push(await downloadTo(urls.roughness, path.join(dir, "roughness"), fetchFn));
  }
  if (shouldDownloadArm(urls)) {
    written.push(await downloadTo(urls.arm as string, path.join(dir, "arm"), fetchFn));
  }
  let info: { name?: string; authors?: Record<string, string> } = {};
  try {
    info = await fetchJson<{ name?: string; authors?: Record<string, string> }>(
      `${POLYHAVEN_INFO_URL}/${assetId}`,
      fetchFn,
    );
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`Poly Haven info lookup failed for ${assetId}: ${reason}`);
  }
  return {
    id: spec.id,
    files: written,
    credit: {
      id: spec.id,
      assetId,
      name: info.name ?? assetId,
      authors: Object.keys(info.authors ?? {}).join(", ") || "Poly Haven",
      license: "CC0",
      url: `https://polyhaven.com/a/${assetId}`,
    },
  };
}

/** Render CREDITS.md content for the fetched CC0 assets. */
export function renderCredits(monument: string, credits: PolyHavenCredit[]): string {
  const lines = [
    `# Texture credits — ${monument}`,
    "",
    "All Poly Haven textures are CC0 (public domain). Downloaded with",
    `User-Agent: ${USER_AGENT}; normal maps prefer the OpenGL +Y (\`nor_gl\`) variant.`,
    "",
    "| Material | Asset | Name | Authors | License | Source |",
    "|---|---|---|---|---|---|",
    ...credits.map(
      (credit) =>
        `| ${credit.id} | ${credit.assetId} | ${credit.name} | ${credit.authors} | ${credit.license} | ${credit.url} |`,
    ),
    "",
  ];
  return lines.join("\n");
}

async function main(): Promise<void> {
  const monument = parseMonumentArg();
  const manifest = loadMaterialsManifest(materialsYamlPath(monument));
  const credits: PolyHavenCredit[] = [];
  for (const spec of manifest.materials) {
    if (spec.source.kind !== "polyhaven") {
      console.log(`skip ${spec.id}: source is ${spec.source.kind}`);
      continue;
    }
    const result = await fetchPolyHavenMaterial(monument, spec);
    credits.push(result.credit);
    console.log(`fetched ${spec.id} (${result.credit.assetId}): ${result.files.length} maps`);
  }
  mkdirSync(path.dirname(creditsPath(monument)), { recursive: true });
  writeFileSync(creditsPath(monument), renderCredits(monument, credits));
  console.log(`credits out/${monument}/CREDITS.md (${credits.length} assets)`);
}

if (isMainModule(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
