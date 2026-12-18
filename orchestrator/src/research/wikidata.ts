/**
 * Find a monument's Wikimedia Commons category through Wikidata (P373 or the commonswiki
 * sitelink). A monument category holds only photos of that monument, so it is a better
 * photo source than free-text Commons search, which returns other buildings and is often
 * throttled.
 */
import type { FetchLike } from "./fetch-proof.js";
import { getMediaWikiJson } from "./mediawiki.js";
import { foldForRelevance } from "./relevance.js";

export const WIKIDATA_API_URL = "https://www.wikidata.org/w/api.php";
const SEARCH_LIMIT = 5;

/** Options for {@link findCommonsCategories}. */
export interface CommonsCategoryLookupOptions {
  userAgent: string;
  fetchImpl?: FetchLike;
  retryBaseDelayMs?: number;
  onWarning?: (message: string) => void;
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

async function wikidataGet(
  params: Record<string, string>,
  options: CommonsCategoryLookupOptions,
): Promise<Record<string, unknown>> {
  const url = `${WIKIDATA_API_URL}?${new URLSearchParams({ ...params, format: "json" }).toString()}`;
  return asRecord(
    await getMediaWikiJson(url, {
      userAgent: options.userAgent,
      label: "Wikidata API",
      ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
      ...(options.retryBaseDelayMs === undefined ? {} : { baseDelayMs: options.retryBaseDelayMs }),
    }),
  );
}

async function matchingEntityIds(
  name: string,
  lang: string,
  options: CommonsCategoryLookupOptions,
): Promise<string[]> {
  const data = await wikidataGet(
    { action: "wbsearchentities", search: name, language: lang, limit: String(SEARCH_LIMIT) },
    options,
  );
  const wanted = foldForRelevance(name);
  const hits = Array.isArray(data["search"]) ? data["search"] : [];
  return hits
    .map(asRecord)
    .filter((hit) => {
      const labels = [hit["label"], asRecord(hit["match"])["text"]].filter(
        (label): label is string => typeof label === "string",
      );
      return labels.some((label) => foldForRelevance(label) === wanted);
    })
    .map((hit) => hit["id"])
    .filter((id): id is string => typeof id === "string");
}

function categoriesOf(entity: Record<string, unknown>): string[] {
  const found: string[] = [];
  const p373 = asRecord(entity["claims"])["P373"];
  for (const claim of Array.isArray(p373) ? p373 : []) {
    const value = asRecord(asRecord(asRecord(claim)["mainsnak"])["datavalue"])["value"];
    if (typeof value === "string" && value.trim()) found.push(`Category:${value.trim()}`);
  }
  const sitelink = asRecord(asRecord(entity["sitelinks"])["commonswiki"])["title"];
  if (typeof sitelink === "string" && sitelink.startsWith("Category:")) found.push(sitelink);
  return found;
}

/**
 * Look up the Commons categories of the Wikidata items whose label equals one of the
 * names (accent-insensitive). Lookup errors become warnings and an empty result.
 *
 * @param names - Monument names, e.g. Vietnamese and English.
 * @param options - User-Agent, fetch override, retry delay and warning sink.
 * @returns Unique `Category:` titles, in discovery order.
 */
export async function findCommonsCategories(
  names: readonly string[],
  options: CommonsCategoryLookupOptions,
): Promise<string[]> {
  try {
    const ids = new Set<string>();
    for (const name of names.filter((value) => value.trim())) {
      for (const lang of ["vi", "en"]) {
        for (const id of await matchingEntityIds(name, lang, options)) ids.add(id);
      }
    }
    if (ids.size === 0) return [];
    const data = await wikidataGet(
      { action: "wbgetentities", ids: [...ids].join("|"), props: "claims|sitelinks" },
      options,
    );
    const categories = new Set<string>();
    for (const entity of Object.values(asRecord(data["entities"]))) {
      for (const category of categoriesOf(asRecord(entity))) categories.add(category);
    }
    return [...categories];
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    options.onWarning?.(`Commons category lookup failed: ${message}`);
    return [];
  }
}
