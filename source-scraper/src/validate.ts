import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Chunk } from "./clean";
import { loadSourceConfig } from "./crawl";
import {
  loadTargetParams,
  quoteExistsInChunks,
  readChunks,
} from "./extract";
import {
  extractedPath,
  isMainModule,
  outDir,
  parseCliArgs,
} from "./paths";
import {
  loadBaselineBuilding,
  renderProvenanceReport,
} from "./report";
import {
  ChuaMotCotBuildingSchema,
  SourcesSchema,
  createBuildingSchema,
  type Bilingual,
  type EvidenceQuote,
  type Param,
  type Source,
  type TargetParam,
} from "./schema";

export type ValidationError = {
  path: string;
  message: string;
};

export type CandidateBuilding = {
  id: string;
  name: Bilingual;
  params: Record<string, Param>;
};

export type ValidateExtractedInput = {
  monument: { id: string; name: Bilingual };
  targetParams: TargetParam[];
  sources: Source[];
  extractedParams: Record<string, unknown>;
  chunks?: Chunk[];
};

export type ValidateResult = {
  ok: boolean;
  errors: ValidationError[];
  building?: CandidateBuilding;
  sources?: Source[];
};

function mapZodIssues(
  issues: ReadonlyArray<{
    path: ReadonlyArray<PropertyKey>;
    message: string;
  }>,
  prefix: string,
): ValidationError[] {
  return issues.map((issue) => {
    const joined = issue.path.map((part) => String(part)).join(".");
    const fullPath = prefix
      ? joined
        ? `${prefix}.${joined}`
        : prefix
      : joined || "root";
    return { path: fullPath, message: issue.message };
  });
}

export function extractEvidenceQuotes(raw: unknown): EvidenceQuote[] {
  if (typeof raw !== "object" || raw === null) return [];
  const obj = raw as Record<string, unknown>;
  const rawQuotes = Array.isArray(obj.evidenceQuotes)
    ? obj.evidenceQuotes
    : [];
  const quotes: EvidenceQuote[] = [];

  for (const item of rawQuotes) {
    if (typeof item !== "object" || item === null) continue;
    const quoteObj = item as Record<string, unknown>;
    if (
      typeof quoteObj.sourceId === "string" &&
      typeof quoteObj.quote === "string"
    ) {
      quotes.push({
        sourceId: quoteObj.sourceId,
        quote: quoteObj.quote,
      });
    }
  }
  return quotes;
}

function stripParam(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null) return raw;
  const obj = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const field of ["value", "unit", "sourceIds", "status", "note"]) {
    if (field in obj) out[field] = obj[field];
  }
  return out;
}

function buildCandidateBuilding(
  monument: { id: string; name: Bilingual },
  extractedParams: Record<string, unknown>,
): unknown {
  const params: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(extractedParams)) {
    params[key] = stripParam(raw);
  }
  return { id: monument.id, name: monument.name, params };
}

export function checkCrossReferences(input: {
  monumentId: string;
  targetParams: TargetParam[];
  sources: Source[];
  building: CandidateBuilding;
}): ValidationError[] {
  const errors: ValidationError[] = [];
  const sourceIdSet = new Set<string>();

  input.sources.forEach((source, index) => {
    if (sourceIdSet.has(source.id)) {
      errors.push({
        path: `sources[${index}].id`,
        message: `duplicate source id "${source.id}"`,
      });
    }
    sourceIdSet.add(source.id);
  });

  const targetKeys = input.targetParams.map((param) => param.key);
  const targetKeySet = new Set(targetKeys);
  const paramKeys = Object.keys(input.building.params);

  for (const key of targetKeys) {
    if (!Object.prototype.hasOwnProperty.call(input.building.params, key)) {
      errors.push({
        path: `params.${key}`,
        message: "missing target parameter",
      });
    }
  }

  for (const key of paramKeys) {
    if (!targetKeySet.has(key)) {
      errors.push({
        path: `params.${key}`,
        message: "unexpected parameter not declared in target-params.json",
      });
    }
    const param = input.building.params[key];
    if (!param) continue;

    if (!Array.isArray(param.sourceIds) || param.sourceIds.length === 0) {
      errors.push({
        path: `params.${key}.sourceIds`,
        message: "at least one sourceId is required",
      });
    } else {
      param.sourceIds.forEach((sourceId, index) => {
        if (!sourceIdSet.has(sourceId)) {
          errors.push({
            path: `params.${key}.sourceIds[${index}]`,
            message: `unknown sourceId "${sourceId}" (not present in sources.json)`,
          });
        }
      });
    }

    if (param.status === "estimated") {
      if (
        !param.note ||
        !param.note.vi ||
        !param.note.vi.trim() ||
        !param.note.en ||
        !param.note.en.trim()
      ) {
        errors.push({
          path: `params.${key}.note`,
          message:
            "estimated parameters require a non-empty bilingual note { vi, en }",
        });
      }
    }
  }

  return errors;
}

export function checkEvidence(input: {
  building: CandidateBuilding;
  extractedParams: Record<string, unknown>;
  sources: Source[];
  chunks?: Chunk[];
}): ValidationError[] {
  const errors: ValidationError[] = [];
  const sourceIds = new Set(input.sources.map((source) => source.id));

  for (const [key, param] of Object.entries(input.building.params)) {
    if (!param || param.status !== "sourced") continue;

    const quotes = extractEvidenceQuotes(input.extractedParams[key]);
    if (quotes.length === 0) {
      errors.push({
        path: `params.${key}.evidenceQuotes`,
        message: "sourced parameters require at least one evidence quote",
      });
      continue;
    }

    let grounded = false;
    let numericGrounded = false;
    quotes.forEach((quote, index) => {
      if (!sourceIds.has(quote.sourceId)) {
        errors.push({
          path: `params.${key}.evidenceQuotes[${index}].sourceId`,
          message: `unknown sourceId "${quote.sourceId}"`,
        });
        return;
      }
      if (
        input.chunks &&
        !quoteExistsInChunks(quote.quote, quote.sourceId, input.chunks)
      ) {
        errors.push({
          path: `params.${key}.evidenceQuotes[${index}].quote`,
          message: `evidence quote was not found verbatim in chunks.jsonl for sourceId "${quote.sourceId}"`,
        });
        return;
      }
      if (!param.sourceIds.includes(quote.sourceId)) {
        errors.push({
          path: `params.${key}.sourceIds`,
          message: `evidence quote sourceId "${quote.sourceId}" is not listed in sourceIds`,
        });
        return;
      }
      grounded = true;
      if (/\d/.test(quote.quote)) numericGrounded = true;
    });

    if (!grounded) {
      errors.push({
        path: `params.${key}.sourceIds`,
        message:
          "sourced parameter needs at least one grounded evidence quote from one of its sourceIds",
      });
    } else if (!numericGrounded) {
      errors.push({
        path: `params.${key}.evidenceQuotes`,
        message:
          "sourced parameter needs at least one grounded evidence quote containing a numeric value",
      });
    }
  }

  return errors;
}

export function validateExtracted(
  input: ValidateExtractedInput,
): ValidateResult {
  const errors: ValidationError[] = [];

  const sourceResult = SourcesSchema.safeParse(input.sources);
  if (!sourceResult.success) {
    errors.push(...mapZodIssues(sourceResult.error.issues, "sources"));
  }

  const candidate = buildCandidateBuilding(
    input.monument,
    input.extractedParams,
  );
  const buildingSchema =
    input.monument.id === "chua-mot-cot"
      ? ChuaMotCotBuildingSchema
      : createBuildingSchema(
          input.targetParams.map((param) => param.key),
          input.monument.id,
        );
  const buildingResult = buildingSchema.safeParse(candidate);
  if (!buildingResult.success) {
    errors.push(...mapZodIssues(buildingResult.error.issues, ""));
  }

  const candidateBuilding = candidate as CandidateBuilding;
  errors.push(
    ...checkCrossReferences({
      monumentId: input.monument.id,
      targetParams: input.targetParams,
      sources: input.sources,
      building: candidateBuilding,
    }),
  );
  errors.push(
    ...checkEvidence({
      building: candidateBuilding,
      extractedParams: input.extractedParams,
      sources: input.sources,
      chunks: input.chunks,
    }),
  );

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const building = buildingResult.success
    ? (buildingResult.data as CandidateBuilding)
    : candidateBuilding;
  return { ok: true, errors: [], building, sources: input.sources };
}

function readExtractedParams(raw: unknown): Record<string, unknown> {
  if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if (
      typeof obj.params === "object" &&
      obj.params !== null &&
      !Array.isArray(obj.params)
    ) {
      return obj.params as Record<string, unknown>;
    }
  }
  return {};
}

export async function validateMonument(
  monument: string,
): Promise<ValidateResult> {
  const config = await loadSourceConfig(monument);
  const targetParams = await loadTargetParams(monument);
  const rawExtracted: unknown = JSON.parse(
    await readFile(extractedPath(monument), "utf8"),
  );
  const extractedParams = readExtractedParams(rawExtracted);

  let chunks: Chunk[] | undefined;
  try {
    chunks = await readChunks(monument);
  } catch {
    console.warn(
      `[validate] warning: work/${monument}/chunks.jsonl not found; cannot verify quotes verbatim`,
    );
  }

  const result = validateExtracted({
    monument: config.monument,
    targetParams,
    sources: config.sources,
    extractedParams,
    chunks,
  });

  if (!result.ok || !result.building) {
    console.error(
      `[validate] FAILED with ${result.errors.length} error(s):`,
    );
    for (const error of result.errors) {
      console.error(`  - ${error.path}: ${error.message}`);
    }
    return result;
  }

  const dir = outDir(monument);
  await mkdir(dir, { recursive: true });
  const sources = result.sources ?? config.sources;
  await writeFile(
    path.join(dir, "sources.json"),
    `${JSON.stringify(sources, null, 2)}\n`,
    "utf8",
  );
  await writeFile(
    path.join(dir, `${monument}.json`),
    `${JSON.stringify(result.building, null, 2)}\n`,
    "utf8",
  );

  const baseline = await loadBaselineBuilding(monument);
  const report = renderProvenanceReport({
    monument: config.monument,
    sources,
    building: result.building,
    baseline,
  });
  await writeFile(
    path.join(dir, "provenance-report.md"),
    `${report}\n`,
    "utf8",
  );

  console.log(
    `[validate] OK: wrote out/${monument}/${monument}.json, out/${monument}/sources.json, out/${monument}/provenance-report.md`,
  );
  return result;
}

async function main(): Promise<void> {
  const options = parseCliArgs();
  if (options.help) {
    console.log("Usage: tsx src/validate.ts --monument <id>");
    return;
  }
  const result = await validateMonument(options.monument);
  if (!result.ok) process.exitCode = 1;
}

if (isMainModule(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(
      `[validate] ERROR: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  });
}
