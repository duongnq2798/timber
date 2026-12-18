/**
 * Parallel grounded claim extractor for Stage 0 (step 0.5).
 *
 * Reads each source snapshot independently (bounded concurrency), asks the LLM for
 * "Search as Compression" claims with verbatim quotes, verifies every quote against the
 * original snapshot text, downgrades ungrounded claims, detects cross-source contradictions
 * on the same parameter key and returns draft materials and sculpt notes.
 */
import { z } from "zod";
import { scrubString } from "../scrub.js";
import { NOOP_TRACER, type StageName, type TraceRecorder } from "../types.js";
import type { SourceWithText } from "./authority.js";
import { completeJsonWithRetry, parseLlmJson } from "./planner.js";
import {
  ClaimStatusSchema,
  GeoCoordinateSchema,
  SpatialTopologySchema,
  type ClaimStatus,
  type Contradiction,
  type ExtractedClaim,
  type GeoCoordinate,
  type ResearchLlmClient,
  type ResearchPlan,
  type SpatialTopology,
} from "./types.js";

export const DEFAULT_EXTRACTION_CONCURRENCY = 3;
const MAX_SOURCE_TEXT_CHARS = 24_000;
const CONTRADICTION_RELATIVE_TOLERANCE = 0.05;
const CONTRADICTION_ABSOLUTE_TOLERANCE = 0.01;
const RESEARCH_STAGE: StageName = "research";
const AUTHORITY_RANK: Record<string, number> = { A: 0, B: 1, C: 2 };

/** Draft material note extracted from one source. */
export interface MaterialDraft {
  part: string;
  material: string;
  statementVi: string;
  statementEn: string;
  status: ClaimStatus;
  sourceId: string;
  exactQuote?: string;
  rationale?: string;
}

/** Draft sculptural detail extracted from one source. */
export interface SculptDraft {
  name: string;
  part: string;
  descriptionVi: string;
  descriptionEn: string;
  status: ClaimStatus;
  sourceId: string;
  exactQuote?: string;
  rationale?: string;
}

export const MaterialDraftSchema = z.object({
  part: z.string(),
  material: z.string(),
  statementVi: z.string(),
  statementEn: z.string(),
  status: ClaimStatusSchema,
  sourceId: z.string().min(1),
  exactQuote: z.string().optional(),
  rationale: z.string().optional(),
});

export const SculptDraftSchema = z.object({
  name: z.string(),
  part: z.string(),
  descriptionVi: z.string(),
  descriptionEn: z.string(),
  status: ClaimStatusSchema,
  sourceId: z.string().min(1),
  exactQuote: z.string().optional(),
  rationale: z.string().optional(),
});

/** Output of {@link extractClaimsFromSources}. */
export interface ExtractionResult {
  claims: ExtractedClaim[];
  contradictions: Contradiction[];
  materials: MaterialDraft[];
  sculpts: SculptDraft[];
  ungroundedClaimIds: string[];
  failedSourceIds: string[];
  spatialTopology?: SpatialTopology;
  geo?: GeoCoordinate;
}

/** Options for {@link extractClaimsFromSources}. */
export interface ExtractClaimsOptions {
  concurrency?: number;
  tracer?: TraceRecorder;
}

const RawClaimSchema = z.object({
  paramKey: z.string().optional(),
  value: z.number().optional(),
  unit: z.string().optional(),
  statementVi: z.string(),
  statementEn: z.string(),
  status: ClaimStatusSchema.optional(),
  exactQuote: z.string().optional(),
  rationale: z.string().optional(),
});

const RawMaterialSchema = z.object({
  part: z.string(),
  material: z.string(),
  statementVi: z.string(),
  statementEn: z.string(),
  status: ClaimStatusSchema.optional(),
  exactQuote: z.string().optional(),
  rationale: z.string().optional(),
});

const RawSculptSchema = z.object({
  name: z.string(),
  part: z.string(),
  descriptionVi: z.string(),
  descriptionEn: z.string(),
  status: ClaimStatusSchema.optional(),
  exactQuote: z.string().optional(),
  rationale: z.string().optional(),
});

const RawExtractionSchema = z.object({
  claims: z.array(z.unknown()).default([]),
  materials: z.array(z.unknown()).default([]),
  sculpts: z.array(z.unknown()).default([]),
  spatialTopology: z.unknown().optional(),
  geo: z.unknown().optional(),
});

interface RawExtraction {
  claims: z.infer<typeof RawClaimSchema>[];
  materials: z.infer<typeof RawMaterialSchema>[];
  sculpts: z.infer<typeof RawSculptSchema>[];
  spatialTopology?: SpatialTopology;
  geo?: GeoCoordinate;
}

const QUOTE_PUNCTUATION = /[.,;:!?"'“”‘’«»„`´()[\]{}\-–—_…/\\|]+/gu;

/**
 * Normalize text for quote comparison: Unicode NFC, lowercase, light punctuation removed,
 * whitespace collapsed.
 *
 * @param text - Raw text.
 * @returns Normalized comparison string.
 */
function normalizeForQuote(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(QUOTE_PUNCTUATION, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

/**
 * Check whether a quoted passage actually appears in a source snapshot.
 *
 * Comparison ignores Unicode normalization form, letter case, light punctuation and
 * whitespace differences. Empty quotes never match.
 *
 * @param quote - Quote claimed by the LLM.
 * @param sourceText - Original snapshot text.
 * @returns `true` when the normalized quote is a substring of the normalized source.
 */
export function verifyQuoteInText(quote: string, sourceText: string): boolean {
  const normalizedQuote = normalizeForQuote(quote);
  if (normalizedQuote.length === 0) return false;
  return normalizeForQuote(sourceText).includes(normalizedQuote);
}

function ungroundedRationale(rationale: string | undefined): string {
  const note = "UNGROUNDED: exactQuote not found in source snapshot";
  return rationale && rationale.trim().length > 0 ? `${rationale.trim()} | ${note}` : note;
}

interface Grounded<T> {
  item: T;
  ungrounded: boolean;
}

function groundClaim(
  raw: z.infer<typeof RawClaimSchema>,
  sourceText: string,
): Grounded<z.infer<typeof RawClaimSchema>> {
  const quote = raw.exactQuote?.trim() ?? "";
  const status: ClaimStatus = raw.status ?? (quote.length > 0 ? "sourced" : "unknown");
  if (status === "sourced") {
    if (quote.length > 0 && verifyQuoteInText(quote, sourceText)) {
      return { item: { ...raw, status, exactQuote: quote }, ungrounded: false };
    }
    return {
      item: { ...raw, status: "estimated", rationale: ungroundedRationale(raw.rationale) },
      ungrounded: true,
    };
  }
  if (quote.length > 0 && !verifyQuoteInText(quote, sourceText)) {
    return {
      item: {
        ...raw,
        status,
        exactQuote: undefined,
        rationale: ungroundedRationale(raw.rationale),
      },
      ungrounded: true,
    };
  }
  return {
    item: { ...raw, status, exactQuote: quote.length > 0 ? quote : undefined },
    ungrounded: false,
  };
}

function groundDraft<T extends { status?: ClaimStatus; exactQuote?: string; rationale?: string }>(
  raw: T,
  sourceText: string,
): Grounded<T> {
  const quote = raw.exactQuote?.trim() ?? "";
  const status: ClaimStatus = raw.status ?? (quote.length > 0 ? "sourced" : "unknown");
  if (status === "sourced" && quote.length > 0 && verifyQuoteInText(quote, sourceText)) {
    return { item: { ...raw, status, exactQuote: quote }, ungrounded: false };
  }
  const grounded =
    status !== "sourced" && (quote.length === 0 || verifyQuoteInText(quote, sourceText));
  if (grounded) {
    return {
      item: { ...raw, status, exactQuote: quote.length > 0 ? quote : undefined },
      ungrounded: false,
    };
  }
  return {
    item: {
      ...raw,
      status: status === "sourced" ? "estimated" : status,
      exactQuote: undefined,
      rationale: ungroundedRationale(raw.rationale),
    },
    ungrounded: true,
  };
}

const EXTRACTOR_SYSTEM_PROMPT = [
  "You extract grounded architectural facts from one heritage source snapshot.",
  "Reply with a single JSON object only: " +
    "{ claims: [], materials: [], sculpts: [], spatialTopology?, geo? }.",
  "Each claim: { paramKey?, value?, unit?, statementVi, statementEn, status, exactQuote, " +
    "rationale? }.",
  "status is 'sourced' only when exactQuote is copied verbatim from the snapshot; " +
  "otherwise 'estimated', 'disputed' or 'unknown'.",
  "Use the provided target parameter keys when they fit; keep statements short and " +
    "bilingual (vi + en).",
  "Each material: { part, material, statementVi, statementEn, status, exactQuote }.",
  "Each sculpt: { name, part, descriptionVi, descriptionEn, status, exactQuote }.",
  "When the snapshot states it, add spatialTopology: " +
    "{ entryAxis, columnLayout, clearanceNotes, gableClosure? } describing which side " +
    "the entrance faces, how columns sit on the plan, which zones stay clear for the " +
    "stairs and doorway, and how the roof gable closes.",
  "When the snapshot gives the location, add geo: { lat, lon } in WGS-84 decimal degrees.",
  "Omit spatialTopology or geo when the snapshot does not state them; never guess.",
].join("\n");

function buildExtractorPrompt(plan: ResearchPlan, entry: SourceWithText): string {
  const params = plan.targetParams
    .map((param) => `${param.key} (${param.unit}, ${param.critical ? "critical" : "optional"})`)
    .join("; ");
  const text = entry.text.slice(0, MAX_SOURCE_TEXT_CHARS);
  return [
    `Monument: ${plan.nameVi} (${plan.nameEn}), typology: ${plan.buildingTypology}.`,
    `Structural parts: ${plan.structuralParts.join(", ")}.`,
    `Target parameter keys: ${params}.`,
    `Source id: ${entry.source.id}. Title: ${entry.source.title}.`,
    "Extract every dimension, material, historical note and sculptural detail " +
      "this snapshot states.",
    "Also capture spatialTopology (entryAxis, columnLayout, clearanceNotes, gableClosure) " +
      "and the WGS-84 geo coordinates (lat, lon) if this snapshot states them.",
    "--- SNAPSHOT START ---",
    text,
    "--- SNAPSHOT END ---",
  ].join("\n");
}

function parseRawExtraction(text: string): RawExtraction {
  const parsed = RawExtractionSchema.parse(parseLlmJson(text));
  const claims: RawExtraction["claims"] = [];
  for (const item of parsed.claims) {
    const result = RawClaimSchema.safeParse(item);
    if (result.success) claims.push(result.data);
  }
  const materials: RawExtraction["materials"] = [];
  for (const item of parsed.materials) {
    const result = RawMaterialSchema.safeParse(item);
    if (result.success) materials.push(result.data);
  }
  const sculpts: RawExtraction["sculpts"] = [];
  for (const item of parsed.sculpts) {
    const result = RawSculptSchema.safeParse(item);
    if (result.success) sculpts.push(result.data);
  }
  const spatialTopology = SpatialTopologySchema.safeParse(parsed.spatialTopology);
  const geo = GeoCoordinateSchema.safeParse(parsed.geo);
  return {
    claims,
    materials,
    sculpts,
    ...(spatialTopology.success ? { spatialTopology: spatialTopology.data } : {}),
    ...(geo.success ? { geo: geo.data } : {}),
  };
}

interface SourceExtraction {
  sourceId: string;
  failed: boolean;
  claims: Array<Grounded<z.infer<typeof RawClaimSchema>>>;
  materials: Array<Grounded<z.infer<typeof RawMaterialSchema>>>;
  sculpts: Array<Grounded<z.infer<typeof RawSculptSchema>>>;
  spatialTopology?: SpatialTopology;
  geo?: GeoCoordinate;
}

async function extractOneSource(
  plan: ResearchPlan,
  entry: SourceWithText,
  llmClient: ResearchLlmClient,
  tracer: TraceRecorder,
): Promise<SourceExtraction> {
  const empty: SourceExtraction = {
    sourceId: entry.source.id,
    failed: true,
    claims: [],
    materials: [],
    sculpts: [],
  };
  try {
    const raw = await tracer.withStageSpan(
      RESEARCH_STAGE,
      { step: "0.5", sourceId: entry.source.id },
      () =>
        completeJsonWithRetry(
          llmClient,
          {
            system: EXTRACTOR_SYSTEM_PROMPT,
            messages: [{ role: "user", content: buildExtractorPrompt(plan, entry) }],
            temperature: 0,
          },
          parseRawExtraction,
        ),
    );
    return {
      sourceId: entry.source.id,
      failed: false,
      claims: raw.claims.map((claim) => groundClaim(claim, entry.text)),
      materials: raw.materials.map((material) => groundDraft(material, entry.text)),
      sculpts: raw.sculpts.map((sculpt) => groundDraft(sculpt, entry.text)),
      ...(raw.spatialTopology !== undefined ? { spatialTopology: raw.spatialTopology } : {}),
      ...(raw.geo !== undefined
        ? { geo: { ...raw.geo, sourceId: raw.geo.sourceId ?? entry.source.id } }
        : {}),
    };
  } catch (error) {
    tracer.captureError(error, {
      step: "0.5",
      sourceId: entry.source.id,
      detail: scrubString(error instanceof Error ? error.message : String(error)),
    });
    return empty;
  }
}

async function mapWithConcurrency<T, R>(
  items: ReadonlyArray<T>,
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let nextIndex = 0;
  const size = Math.max(1, Math.min(Math.floor(limit), items.length));
  const runners = Array.from({ length: size }, async () => {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(items[current] as T);
    }
  });
  await Promise.all(runners);
  return results;
}

function claimId(index: number): string {
  return `F${String(index + 1).padStart(2, "0")}`;
}

function valuesConflict(a: number, b: number): boolean {
  const diff = Math.abs(a - b);
  if (diff <= CONTRADICTION_ABSOLUTE_TOLERANCE) return false;
  const scale = Math.max(Math.abs(a), Math.abs(b));
  return scale === 0 ? false : diff / scale > CONTRADICTION_RELATIVE_TOLERANCE;
}

function pickPreferredClaim(
  claims: ReadonlyArray<ExtractedClaim>,
  authorityById: ReadonlyMap<string, string>,
): ExtractedClaim {
  return claims.reduce((best, current) => {
    const bestRank = AUTHORITY_RANK[authorityById.get(best.sourceId ?? "") ?? "C"] ?? 2;
    const currentRank = AUTHORITY_RANK[authorityById.get(current.sourceId ?? "") ?? "C"] ?? 2;
    return currentRank < bestRank ? current : best;
  });
}

function formatClaimValue(claim: ExtractedClaim): string {
  const value = claim.value ?? "";
  return claim.unit ? `${value} ${claim.unit}` : String(value);
}

function detectContradictions(
  claims: ReadonlyArray<ExtractedClaim>,
  sources: ReadonlyArray<SourceWithText>,
): Contradiction[] {
  const authorityById = new Map<string, string>(
    sources.map((entry) => [entry.source.id, entry.source.authorityTier]),
  );
  const byParam = new Map<string, ExtractedClaim[]>();
  for (const claim of claims) {
    if (claim.paramKey === undefined || claim.value === undefined) continue;
    const group = byParam.get(claim.paramKey) ?? [];
    group.push(claim);
    byParam.set(claim.paramKey, group);
  }
  const contradictions: Contradiction[] = [];
  for (const [paramKey, group] of byParam) {
    const conflicting = group.some((a) =>
      group.some(
        (b) =>
          a !== b &&
          a.sourceId !== b.sourceId &&
          a.value !== undefined &&
          b.value !== undefined &&
          valuesConflict(a.value, b.value),
      ),
    );
    if (!conflicting) continue;
    const preferred = pickPreferredClaim(group, authorityById);
    contradictions.push({
      topic: paramKey,
      paramKey,
      claims: group.map((claim) => ({
        sourceId: claim.sourceId ?? "unknown",
        value: formatClaimValue(claim),
        quote: claim.exactQuote ?? claim.statementEn,
      })),
      resolution:
        `Prefer ${preferred.sourceId ?? "unknown"} (Tier ` +
        `${authorityById.get(preferred.sourceId ?? "") ?? "C"}) ` +
        `value ${formatClaimValue(preferred)}; ` +
        "confirm against the primary source before modelling.",
      resolved: false,
    });
  }
  return contradictions;
}

/**
 * Extract grounded claims, contradictions and draft materials/sculpts from all sources.
 *
 * Sources are processed in parallel up to `opts.concurrency` (default 3). Every `sourced`
 * claim whose `exactQuote` is missing or not found in its own snapshot is downgraded to
 * `estimated` and listed in `ungroundedClaimIds`. A failing source is reported through the
 * tracer and skipped so the remaining sources still contribute. Claims are numbered
 * `F01`, `F02`, ... in source order.
 *
 * @param plan - Validated research plan.
 * @param sourcesWithText - Sources paired with their clean snapshot text.
 * @param llmClient - LLM boundary (Fireworks Nexus in production, mock in tests).
 * @param opts - Optional concurrency limit and trace recorder.
 * @returns Grounded claims, contradictions, material/sculpt drafts and diagnostics.
 */
export async function extractClaimsFromSources(
  plan: ResearchPlan,
  sourcesWithText: ReadonlyArray<SourceWithText>,
  llmClient: ResearchLlmClient,
  opts: ExtractClaimsOptions = {},
): Promise<ExtractionResult> {
  const tracer = opts.tracer ?? NOOP_TRACER;
  const concurrency = opts.concurrency ?? DEFAULT_EXTRACTION_CONCURRENCY;
  const perSource = await mapWithConcurrency(sourcesWithText, concurrency, (entry) =>
    extractOneSource(plan, entry, llmClient, tracer),
  );

  const claims: ExtractedClaim[] = [];
  const materials: MaterialDraft[] = [];
  const sculpts: SculptDraft[] = [];
  const ungroundedClaimIds: string[] = [];
  const failedSourceIds: string[] = [];
  let spatialTopology: SpatialTopology | undefined;
  let geo: GeoCoordinate | undefined;

  for (const extraction of perSource) {
    if (extraction.failed) failedSourceIds.push(extraction.sourceId);
    spatialTopology ??= extraction.spatialTopology;
    geo ??= extraction.geo;
    for (const grounded of extraction.claims) {
      const id = claimId(claims.length);
      const raw = grounded.item;
      claims.push({
        id,
        ...(raw.paramKey !== undefined ? { paramKey: raw.paramKey } : {}),
        ...(raw.value !== undefined ? { value: raw.value } : {}),
        ...(raw.unit !== undefined ? { unit: raw.unit } : {}),
        statementVi: raw.statementVi,
        statementEn: raw.statementEn,
        status: raw.status ?? "unknown",
        sourceId: extraction.sourceId,
        ...(raw.exactQuote !== undefined ? { exactQuote: raw.exactQuote } : {}),
        ...(raw.rationale !== undefined ? { rationale: raw.rationale } : {}),
      });
      if (grounded.ungrounded) ungroundedClaimIds.push(id);
    }
    for (const grounded of extraction.materials) {
      materials.push({
        ...grounded.item,
        status: grounded.item.status ?? "unknown",
        sourceId: extraction.sourceId,
      });
    }
    for (const grounded of extraction.sculpts) {
      sculpts.push({
        ...grounded.item,
        status: grounded.item.status ?? "unknown",
        sourceId: extraction.sourceId,
      });
    }
  }

  return {
    claims,
    contradictions: detectContradictions(claims, sourcesWithText),
    materials,
    sculpts,
    ungroundedClaimIds,
    failedSourceIds,
    ...(spatialTopology !== undefined ? { spatialTopology } : {}),
    ...(geo !== undefined ? { geo } : {}),
  };
}
