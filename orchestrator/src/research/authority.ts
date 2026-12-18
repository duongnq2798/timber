/**
 * Heritage source authority classifier and near-duplicate filter (Stage 0, step 0.4).
 *
 * Classifies a source URL into Tier A (official/heritage/academic), Tier B (encyclopedia and
 * mainstream press) or Tier C (travel/SEO blogs and anything unknown), then flags copy-paste
 * duplicates with 5-word shingle Jaccard similarity, keeping the higher-authority copy.
 */
import type { FetchedSourceProof, SourceAuthorityTier } from "./types.js";

/** A fetched source proof paired with the clean text snapshot used for dedup and extraction. */
export interface SourceWithText {
  source: FetchedSourceProof;
  text: string;
}

const TIER_A_DOMAINS: ReadonlyArray<string> = [
  "chinhphu.vn",
  "unesco.org",
  "tapchikientruc.com.vn",
  "vanmieu.gov.vn",
  "hoangthanhthanglong.vn",
  "dsvh.gov.vn",
  "researchgate.net",
  "academia.edu",
  "jstor.org",
];

const TIER_B_DOMAINS: ReadonlyArray<string> = [
  "wikipedia.org",
  "wikimedia.org",
  "vietnamplus.vn",
  "vnexpress.net",
  "nhandan.vn",
  "tuoitre.vn",
  "thanhnien.vn",
  "britannica.com",
  "vov.vn",
];

const TIER_C_DOMAINS: ReadonlyArray<string> = [
  "vinwonders.com",
  "mia.vn",
  "klook.com",
  "traveloka.com",
  "vntrip.vn",
];

const SHINGLE_SIZE = 5;
const DEFAULT_DUP_THRESHOLD = 0.8;
const AUTHORITY_RANK: Record<SourceAuthorityTier, number> = { A: 0, B: 1, C: 2 };

/**
 * Extract the lowercase hostname of a URL, or an empty string when it cannot be parsed.
 *
 * @param url - Source URL.
 * @returns Lowercase hostname without leading `www.`.
 */
function hostnameOf(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return url.trim().toLowerCase().replace(/^https?:\/\//, "").split(/[/?#]/)[0] ?? "";
  }
}

function matchesDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function isTierADomain(host: string): boolean {
  if (host === "gov.vn" || host.endsWith(".gov.vn")) return true;
  if (host.endsWith(".edu.vn")) return true;
  if (host.startsWith("baotang") && host.endsWith(".vn")) return true;
  return TIER_A_DOMAINS.some((domain) => matchesDomain(host, domain));
}

function isTierBDomain(host: string): boolean {
  return TIER_B_DOMAINS.some((domain) => matchesDomain(host, domain));
}

function isTierCDomain(host: string): boolean {
  if (host.startsWith("tripadvisor.")) return true;
  return TIER_C_DOMAINS.some((domain) => matchesDomain(host, domain));
}

/**
 * Classify a source URL into a heritage authority tier.
 *
 * Tier A: government/heritage portals, UNESCO, architecture journals, universities, museums
 * and academic repositories. Tier B: Wikipedia/Wikimedia and mainstream press. Tier C: travel
 * and SEO sites, plus every domain not listed above.
 *
 * @param url - Source URL.
 * @returns `"A"`, `"B"` or `"C"`.
 */
export function classifySourceAuthority(url: string): SourceAuthorityTier {
  const host = hostnameOf(url);
  if (host.length === 0) return "C";
  if (isTierADomain(host)) return "A";
  if (isTierBDomain(host)) return "B";
  if (isTierCDomain(host)) return "C";
  return "C";
}

/**
 * Normalize text into lowercase tokens for shingling.
 *
 * @param text - Raw snapshot text.
 * @returns Whitespace-separated lowercase tokens.
 */
function tokenize(text: string): string[] {
  return text
    .normalize("NFC")
    .toLowerCase()
    .split(/\s+/u)
    .filter((token) => token.length > 0);
}

/**
 * Build the set of word n-gram shingles for a text.
 *
 * Texts shorter than the shingle size produce an empty set, so very short snapshots are
 * never flagged as duplicates.
 *
 * @param tokens - Pre-tokenized lowercase words.
 * @param size - Shingle width in words.
 * @returns Set of shingle strings.
 */
function shinglesOf(tokens: ReadonlyArray<string>, size = SHINGLE_SIZE): Set<string> {
  if (tokens.length < size) return new Set<string>();
  const set = new Set<string>();
  for (let i = 0; i + size <= tokens.length; i += 1) {
    set.add(tokens.slice(i, i + size).join(" "));
  }
  return set;
}

/**
 * Compute Jaccard similarity between two shingle sets.
 *
 * @param a - First shingle set.
 * @param b - Second shingle set.
 * @returns Intersection over union in `[0, 1]`; `0` when both sets are empty.
 */
function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let intersection = 0;
  for (const item of small) {
    if (large.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

interface IndexedSource {
  entry: SourceWithText;
  shingles: Set<string>;
  rank: number;
  index: number;
}

function tierRank(tier: SourceAuthorityTier): number {
  return AUTHORITY_RANK[tier];
}

function preferCandidate(candidate: IndexedSource, kept: IndexedSource): boolean {
  if (candidate.rank !== kept.rank) return candidate.rank < kept.rank;
  const candidateLength = candidate.entry.text.trim().length;
  const keptLength = kept.entry.text.trim().length;
  if (candidateLength !== keptLength) return candidateLength > keptLength;
  return candidate.index < kept.index;
}

function markDuplicate(entry: SourceWithText, duplicateOf: string): SourceWithText {
  return { ...entry, source: { ...entry.source, duplicateOf } };
}

/**
 * Flag near-duplicate sources using word 5-gram shingle Jaccard similarity.
 *
 * A source whose text has Jaccard similarity `>= threshold` with an already kept source is
 * marked with `source.duplicateOf = <kept id>`. The copy with the higher authority tier
 * (A > B > C) is kept; ties go to the longer snapshot, then the earlier input. The input
 * array and its objects are never mutated.
 *
 * @param sourcesWithText - Fetched sources paired with clean snapshot text.
 * @param threshold - Similarity threshold in `(0, 1]`; defaults to `0.80`.
 * @returns A new array with every input source, duplicates marked via `duplicateOf`.
 */
export function deduplicateSources(
  sourcesWithText: ReadonlyArray<SourceWithText>,
  threshold = DEFAULT_DUP_THRESHOLD,
): SourceWithText[] {
  const kept: IndexedSource[] = [];
  const result: SourceWithText[] = new Array<SourceWithText>(sourcesWithText.length);

  sourcesWithText.forEach((entry, index) => {
    const candidate: IndexedSource = {
      entry,
      shingles: shinglesOf(tokenize(entry.text)),
      rank: tierRank(entry.source.authorityTier),
      index,
    };
    const matchIndex = kept.findIndex(
      (existing) => jaccard(candidate.shingles, existing.shingles) >= threshold,
    );
    if (matchIndex === -1) {
      kept.push(candidate);
      result[index] = entry;
      return;
    }
    const existing = kept[matchIndex] as IndexedSource;
    if (preferCandidate(candidate, existing)) {
      result[existing.index] = markDuplicate(existing.entry, entry.source.id);
      kept[matchIndex] = candidate;
      result[index] = entry;
    } else {
      result[index] = markDuplicate(entry, existing.entry.source.id);
    }
  });

  return result;
}
