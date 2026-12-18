/**
 * Tier 1 photo discovery: Wikimedia Commons search filtered by resolution and license,
 * downloaded into the monument's ref-photos directory with SHA-256 proofs.
 */
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PhotoProofSchema, type PhotoAngle, type PhotoProof } from "./types";

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type PhotoDownloader = (url: string) => Promise<Uint8Array>;

export interface WikimediaPhotosOptions {
  outputDir: string;
  minWidthPx: number;
  limit: number;
  fetchImpl?: FetchLike;
  downloadImpl?: PhotoDownloader;
  onWarning?: (message: string) => void;
}

export const WIKIMEDIA_USER_AGENT =
  "TimberHeritageResearch/3.1 (https://github.com/duongnq2798/timber)";

const COMMONS_API_URL = "https://commons.wikimedia.org/w/api.php";
const DEFAULT_THUMB_WIDTH_PX = 1600;
const MAX_PER_QUERY = 50;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const LICENSE_ALLOWLIST_PATTERN = /^(cc0|public domain|pd\b|cc[ -]by(?:[ -]sa)?(?:[ -]\d(?:\.\d)?)?)/i;
const LICENSE_FORBIDDEN_PATTERN = /\b(nc|nd|non-?commercial|no-?deriv)\b/i;

const ANGLE_KEYWORDS: ReadonlyArray<{ angle: PhotoAngle; pattern: RegExp }> = [
  { angle: "roof_detail", pattern: /\b(roof|mái|tile|ngói|eave|ridge|cupola)\b/i },
  {
    angle: "material_closeup",
    pattern: /\b(wood|gỗ|brick|gạch|gach|stone|đá|column|cột|close-?up|carving|chạm)\b/i,
  },
  {
    angle: "front_elevation",
    pattern: /\b(front|facade|façade|elevation|mặt|entrance|chính diện)\b/i,
  },
  { angle: "hero_3_4", pattern: /\b(hero|three|3\/4|angle|perspective)\b/i },
  { angle: "context", pattern: /\b(context|street|surrounding|aerial|panorama|lake|hồ)\b/i },
];

interface Candidate {
  title: string;
  pageId: number;
  url: string;
  width: number;
  height: number;
  mimeType: string;
  license: string;
  author: string;
  description: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

/**
 * Normalize a raw license label before matching.
 *
 * @param raw - License string as returned by Commons extmetadata.
 * @returns Collapsed, trimmed label.
 */
export function normalizeLicense(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/**
 * Check whether a Commons license is in the reuse allowlist.
 *
 * Accepts CC0, CC BY, CC BY-SA and Public domain; rejects NC/ND variants and anything else.
 *
 * @param raw - License label or URL.
 * @returns True when the photo can be archived and reused.
 */
export function isAllowedLicense(raw: string): boolean {
  const license = normalizeLicense(raw);
  if (!license) return false;
  if (LICENSE_FORBIDDEN_PATTERN.test(license)) return false;
  return LICENSE_ALLOWLIST_PATTERN.test(license);
}

/**
 * Classify a photo angle from filename and description keywords.
 *
 * @param filename - Commons file title or filename.
 * @param description - Optional plain-text description.
 * @returns Best matching angle, defaulting to `context`.
 */
export function classifyPhotoAngle(filename: string, description = ""): PhotoAngle {
  const haystack = `${filename} ${description}`.toLowerCase().replace(/[_-]+/g, " ");
  for (const { angle, pattern } of ANGLE_KEYWORDS) {
    if (pattern.test(haystack)) return angle;
  }
  return "context";
}

function slugify(input: string, maxLength = 60): string {
  const slug = input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/g, "");
  return slug || "photo";
}

function stripHtml(input: string): string {
  return input
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function metaValue(extmetadata: Record<string, unknown>, key: string): string {
  const raw = asRecord(extmetadata[key])["value"];
  return typeof raw === "string" ? stripHtml(raw) : "";
}

function buildSearchUrl(query: string, limit: number): string {
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: `${query} filetype:bitmap`,
    gsrnamespace: "6",
    gsrlimit: String(Math.min(Math.max(limit * 2, 10), MAX_PER_QUERY)),
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: String(DEFAULT_THUMB_WIDTH_PX),
    format: "json",
    origin: "*",
  });
  return `${COMMONS_API_URL}?${params.toString()}`;
}

function parseCandidate(page: Record<string, unknown>): Candidate | undefined {
  const info = Array.isArray(page["imageinfo"]) ? asRecord(page["imageinfo"][0]) : undefined;
  if (!info) return undefined;
  const width = typeof info["width"] === "number" ? info["width"] : 0;
  const height = typeof info["height"] === "number" ? info["height"] : 0;
  const mimeType = typeof info["mime"] === "string" ? info["mime"] : "";
  const thumbUrl = typeof info["thumburl"] === "string" ? info["thumburl"] : "";
  const originalUrl = typeof info["url"] === "string" ? info["url"] : "";
  const url = thumbUrl || originalUrl;
  const rawTitle = typeof page["title"] === "string" ? page["title"] : "";
  if (!url || !rawTitle || width <= 0 || height <= 0) return undefined;
  const extmetadata = asRecord(info["extmetadata"]);
  return {
    title: rawTitle.replace(/^File:/i, ""),
    pageId: typeof page["pageid"] === "number" ? page["pageid"] : 0,
    url,
    width,
    height,
    mimeType,
    license: normalizeLicense(metaValue(extmetadata, "LicenseShortName")),
    author: metaValue(extmetadata, "Artist") || "Unknown",
    description: metaValue(extmetadata, "ImageDescription"),
  };
}

function isAcceptableCandidate(candidate: Candidate, minWidthPx: number): boolean {
  return (
    candidate.width >= minWidthPx &&
    ALLOWED_MIME_TYPES.has(candidate.mimeType) &&
    isAllowedLicense(candidate.license)
  );
}

async function queryCommons(
  query: string,
  limit: number,
  fetchImpl: FetchLike,
): Promise<Candidate[]> {
  const response = await fetchImpl(buildSearchUrl(query, limit), {
    headers: { "User-Agent": WIKIMEDIA_USER_AGENT, Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Wikimedia Commons API request failed: HTTP ${response.status}`);
  }
  const data = asRecord(await response.json());
  const pages = asRecord(asRecord(data["query"])["pages"]);
  const candidates: Candidate[] = [];
  for (const page of Object.values(pages)) {
    const candidate = parseCandidate(asRecord(page));
    if (candidate) candidates.push(candidate);
  }
  return candidates;
}

function extensionFor(mimeType: string): string {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
}

function defaultDownloader(fetchImpl: FetchLike): PhotoDownloader {
  return async (url: string): Promise<Uint8Array> => {
    const response = await fetchImpl(url, {
      headers: { "User-Agent": WIKIMEDIA_USER_AGENT },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} downloading ${url}`);
    }
    return new Uint8Array(await response.arrayBuffer());
  };
}

async function downloadCandidate(
  candidate: Candidate,
  options: WikimediaPhotosOptions,
  downloadImpl: PhotoDownloader,
): Promise<PhotoProof> {
  const bytes = await downloadImpl(candidate.url);
  if (bytes.byteLength === 0) {
    throw new Error(`empty image body for ${candidate.title}`);
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const id = `${slugify(candidate.title)}-${sha256.slice(0, 8)}`;
  const filename = `${id}.${extensionFor(candidate.mimeType)}`;
  const localPath = join(options.outputDir, filename);
  await writeFile(localPath, bytes);
  return PhotoProofSchema.parse({
    id,
    title: candidate.title,
    url: candidate.url,
    localPath,
    angle: classifyPhotoAngle(candidate.title, candidate.description),
    width: candidate.width,
    height: candidate.height,
    mimeType: candidate.mimeType,
    license: candidate.license,
    author: candidate.author,
    sha256,
  });
}

async function collectCandidates(
  queries: string[],
  options: WikimediaPhotosOptions,
  fetchImpl: FetchLike,
  seen: Set<string>,
): Promise<Candidate[]> {
  const accepted: Candidate[] = [];
  for (const query of queries) {
    const trimmed = query.trim();
    if (!trimmed || accepted.length >= options.limit) continue;
    const found = await queryCommons(trimmed, options.limit, fetchImpl);
    for (const candidate of found) {
      if (accepted.length >= options.limit) break;
      const key = candidate.pageId > 0 ? String(candidate.pageId) : candidate.title;
      if (seen.has(key)) continue;
      if (!isAcceptableCandidate(candidate, options.minWidthPx)) continue;
      seen.add(key);
      accepted.push(candidate);
    }
  }
  return accepted;
}

/**
 * Search Wikimedia Commons for monument photos, filter by width and license, download
 * them into `outputDir` and return proof records.
 *
 * @param queries - Bilingual search queries.
 * @param options - Output directory, minimum width, limit and injectable fetch/download.
 * @returns Photo proofs for every downloaded photo, in query order.
 * @throws When a Commons API request fails; per-photo download failures are reported via
 *   `onWarning` and skipped.
 */
export async function fetchWikimediaPhotos(
  queries: string[],
  options: WikimediaPhotosOptions,
): Promise<PhotoProof[]> {
  if (!options.outputDir) throw new Error("fetchWikimediaPhotos: outputDir is required");
  if (!Number.isInteger(options.minWidthPx) || options.minWidthPx <= 0) {
    throw new Error("fetchWikimediaPhotos: minWidthPx must be a positive integer");
  }
  if (!Number.isInteger(options.limit) || options.limit < 0) {
    throw new Error("fetchWikimediaPhotos: limit must be a non-negative integer");
  }
  if (options.limit === 0) return [];
  const fetchImpl = options.fetchImpl ?? fetch;
  const downloadImpl = options.downloadImpl ?? defaultDownloader(fetchImpl);
  const candidates = await collectCandidates(queries, options, fetchImpl, new Set());
  if (candidates.length === 0) return [];
  await mkdir(options.outputDir, { recursive: true });
  const proofs: PhotoProof[] = [];
  for (const candidate of candidates) {
    try {
      proofs.push(await downloadCandidate(candidate, options, downloadImpl));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      options.onWarning?.(`Wikimedia photo skipped (${candidate.title}): ${message}`);
    }
  }
  return proofs;
}
