import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { normalizeText, stripHtml } from "./clean";
import {
  crawlReportPath,
  isMainModule,
  localDir,
  parseCliArgs,
  rawDir,
  sourcesDir,
  workDir,
} from "./paths";
import {
  MonumentSourcesSchema,
  type Bilingual,
  type Source,
} from "./schema";

export type SourceConfig = {
  monument: { id: string; name: Bilingual };
  sources: Source[];
};

export type CrawlStatus = "ok" | "cached" | "local" | "failed";

export type CrawlEntry = {
  sourceId: string;
  url: string;
  status: CrawlStatus;
  chars: number;
  latencyMs?: number;
  error?: string;
};

export type CrawlReport = {
  monument: string;
  generatedAt: string;
  entries: CrawlEntry[];
  ok: number;
  cached: number;
  local: number;
  failed: number;
};

export type FetchOptions = {
  timeoutMs?: number;
  retries?: number;
  userAgent?: string;
  headers?: Record<string, string>;
  fetchImpl?: typeof fetch;
};

export type CrawlOptions = {
  force?: boolean;
  concurrency?: number;
  timeoutMs?: number;
  retries?: number;
  fetchImpl?: typeof fetch;
};

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_RETRIES = 2;
const DEFAULT_CONCURRENCY = 3;
const DEFAULT_USER_AGENT =
  "TimberSourceScraper/1.0 (+https://github.com/duongnq2798/timber-kb; heritage research bot)";
const LOCAL_CANDIDATES = [".md", ".txt", ".html", ".htm"];

class NonRetryableFetchError extends Error {}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function loadSourceConfig(
  monument: string,
): Promise<SourceConfig> {
  const file = path.join(sourcesDir(monument), "sources.yaml");
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch {
    throw new Error(`Cannot read ${file}`);
  }

  let parsed: unknown;
  try {
    parsed = parseYaml(raw);
  } catch (error) {
    throw new Error(`Invalid YAML in ${file}: ${errorMessage(error)}`);
  }

  const result = MonumentSourcesSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues
      .map(
        (issue) =>
          `${issue.path.map(String).join(".") || "(root)"}: ${issue.message}`,
      )
      .join("; ");
    throw new Error(`Invalid ${file}: ${issues}`);
  }

  return {
    monument: result.data.monument,
    sources: result.data.sources,
  };
}

/**
 * Fetch a URL with a polite User-Agent, per-attempt timeout and exponential
 * backoff retries. 4xx responses other than 429 fail immediately.
 */
export async function fetchWithRetry(
  url: string,
  options: FetchOptions = {},
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retries = options.retries ?? DEFAULT_RETRIES;
  const fetchImpl = options.fetchImpl ?? fetch;
  const headers: Record<string, string> = {
    "User-Agent": options.userAgent ?? DEFAULT_USER_AGENT,
    Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
    "Accept-Language": "vi,en;q=0.8",
    ...options.headers,
  };

  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {
        headers,
        signal: controller.signal,
        redirect: "follow",
      });

      if (response.ok) return response;

      const message = `HTTP ${response.status} ${response.statusText}`;
      if (response.status !== 429 && response.status < 500) {
        throw new NonRetryableFetchError(message);
      }
      lastError = new Error(message);
    } catch (error) {
      if (error instanceof NonRetryableFetchError) throw error;
      lastError = error;
    } finally {
      clearTimeout(timer);
    }

    if (attempt < retries) {
      const delay = 500 * 2 ** attempt;
      console.warn(
        `[crawl] attempt ${attempt + 1} failed for ${url}: ${errorMessage(lastError)}; retrying in ${delay}ms`,
      );
      await sleep(delay);
    }
  }

  throw new Error(
    `Failed to fetch ${url} after ${retries + 1} attempt(s): ${errorMessage(lastError)}`,
  );
}

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.max(1, Math.min(limit, items.length));

  const runners = Array.from({ length: workerCount }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await worker(items[index], index);
    }
  });

  await Promise.all(runners);
  return results;
}

async function readLocalSource(
  monument: string,
  sourceId: string,
): Promise<string | undefined> {
  const dir = localDir(monument);
  for (const extension of LOCAL_CANDIDATES) {
    const file = path.join(dir, `${sourceId}${extension}`);
    try {
      const content = await readFile(file, "utf8");
      if (/\.html?$/i.test(extension)) {
        return stripHtml(content).text;
      }
      return normalizeText(content);
    } catch {
      // Try the next extension.
    }
  }
  return undefined;
}

function looksLikeHtml(raw: string, contentType: string): boolean {
  if (contentType.toLowerCase().includes("text/html")) return true;
  if (/^\s*<(!doctype\s+html|html[\s>])/i.test(raw)) return true;
  return /<body[\s>]/i.test(raw);
}

async function crawlOne(
  monument: string,
  source: Source,
  options: CrawlOptions,
): Promise<CrawlEntry> {
  const rawFile = path.join(rawDir(monument), `${source.id}.md`);

  if (!options.force) {
    try {
      const cached = await readFile(rawFile, "utf8");
      if (cached.trim()) {
        console.log(
          `[crawl] cached ${source.id} (${cached.trim().length} chars)`,
        );
        return {
          sourceId: source.id,
          url: source.url,
          status: "cached",
          chars: cached.trim().length,
        };
      }
    } catch {
      // Not cached yet.
    }
  }

  const localText = await readLocalSource(monument, source.id);
  if (localText !== undefined) {
    const text = localText.trim() || source.title;
    await writeFile(rawFile, `${text}\n`, "utf8");
    console.log(
      `[crawl] local ${source.id} (${text.length} chars) from SOURCES/${monument}/local/`,
    );
    return {
      sourceId: source.id,
      url: source.url,
      status: "local",
      chars: text.length,
    };
  }

  const started = performance.now();
  try {
    const response = await fetchWithRetry(source.url, {
      timeoutMs: options.timeoutMs,
      retries: options.retries,
      fetchImpl: options.fetchImpl,
    });
    const rawBody = await response.text();
    const contentType = response.headers.get("content-type") ?? "";
    const text = looksLikeHtml(rawBody, contentType)
      ? stripHtml(rawBody, source.title).text
      : normalizeText(rawBody);

    const content = text.trim() || source.title;
    await writeFile(rawFile, `${content}\n`, "utf8");
    const latencyMs = Math.round(performance.now() - started);
    console.log(
      `[crawl] ok ${source.id} (${content.length} chars) in ${latencyMs}ms`,
    );
    return {
      sourceId: source.id,
      url: source.url,
      status: "ok",
      chars: content.length,
      latencyMs,
    };
  } catch (error) {
    const latencyMs = Math.round(performance.now() - started);
    const message = errorMessage(error);
    console.warn(`[crawl] FAILED ${source.id}: ${message}`);
    return {
      sourceId: source.id,
      url: source.url,
      status: "failed",
      chars: 0,
      latencyMs,
      error: message,
    };
  }
}

export async function crawlMonument(
  monument: string,
  options: CrawlOptions = {},
): Promise<CrawlReport> {
  const config = await loadSourceConfig(monument);
  await mkdir(rawDir(monument), { recursive: true });
  await mkdir(workDir(monument), { recursive: true });

  const concurrency = options.concurrency ?? DEFAULT_CONCURRENCY;
  const entries = await mapWithConcurrency(
    config.sources,
    concurrency,
    (source) => crawlOne(monument, source, options),
  );

  const report: CrawlReport = {
    monument,
    generatedAt: new Date().toISOString(),
    entries,
    ok: entries.filter((entry) => entry.status === "ok").length,
    cached: entries.filter((entry) => entry.status === "cached").length,
    local: entries.filter((entry) => entry.status === "local").length,
    failed: entries.filter((entry) => entry.status === "failed").length,
  };

  await writeFile(
    crawlReportPath(monument),
    `${JSON.stringify(report, null, 2)}\n`,
    "utf8",
  );

  console.log(
    `[crawl] ${monument}: ${report.ok} fetched, ${report.cached} cached, ${report.local} local, ${report.failed} failed -> work/${monument}/crawl-report.json`,
  );
  return report;
}

async function main(): Promise<void> {
  const options = parseCliArgs();
  if (options.help) {
    console.log(
      "Usage: tsx src/crawl.ts --monument <id> [--force]",
    );
    return;
  }
  await crawlMonument(options.monument, { force: options.force });
}

if (isMainModule(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(
      `[crawl] ERROR: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  });
}
