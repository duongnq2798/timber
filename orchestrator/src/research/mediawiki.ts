/**
 * MediaWiki API GET with retry for throttling.
 *
 * Wikipedia and Wikimedia Commons throttle busy clients two ways: an HTTP 429/503, or an
 * HTTP 200 whose JSON carries `error` ("Search is currently too busy", maxlag,
 * ratelimited). Live Stage 0 runs hit both; without a retry the Commons photo search
 * silently returned zero photos.
 */
import type { FetchLike } from "./fetch-proof.js";

export const MEDIAWIKI_MAX_ATTEMPTS = 4;
export const MEDIAWIKI_BASE_DELAY_MS = 1500;
const MAX_RETRY_AFTER_MS = 30_000;
export const MEDIAWIKI_TIMEOUT_MS = 30_000;
const RETRYABLE_STATUS = new Set([429, 502, 503, 504]);
const RETRYABLE_ERROR_PATTERN = /too busy|maxlag|ratelimit|toomanyrequests|try again later/iu;

/** Options for {@link getMediaWikiJson}. */
export interface MediaWikiGetOptions {
  userAgent: string;
  fetchImpl?: FetchLike;
  maxAttempts?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  label?: string;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function apiError(data: unknown): { code: string; info: string } | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const error = (data as Record<string, unknown>)["error"];
  if (typeof error !== "object" || error === null) return undefined;
  const record = error as Record<string, unknown>;
  return {
    code: typeof record["code"] === "string" ? record["code"] : "unknown",
    info: typeof record["info"] === "string" ? record["info"] : "",
  };
}

function retryAfterMs(response: Response): number | undefined {
  const header = response.headers.get("retry-after");
  if (header === null) return undefined;
  const seconds = Number(header);
  return Number.isFinite(seconds) ? Math.min(seconds * 1000, MAX_RETRY_AFTER_MS) : undefined;
}

/**
 * GET a MediaWiki API URL and return its JSON, retrying throttled responses, network
 * errors, timeouts and non-JSON bodies with exponential backoff (honouring
 * `Retry-After`, never below the base delay).
 *
 * @param url - Full API URL.
 * @param options - User-Agent, fetch override, attempts, delay and sleep override.
 * @returns Parsed JSON without an `error` member.
 * @throws When the status is not retryable, the JSON has a non-retryable `error`, or every
 *   attempt was throttled.
 */
export async function getMediaWikiJson(url: string, options: MediaWikiGetOptions): Promise<unknown> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const maxAttempts = options.maxAttempts ?? MEDIAWIKI_MAX_ATTEMPTS;
  const baseDelay = options.baseDelayMs ?? MEDIAWIKI_BASE_DELAY_MS;
  const sleep = options.sleep ?? defaultSleep;
  const label = options.label ?? "MediaWiki API";
  let lastReason = "no attempt made";
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let waitMs = baseDelay * 2 ** (attempt - 1);
    let response: Response;
    try {
      response = await fetchImpl(url, {
        headers: { "User-Agent": options.userAgent, Accept: "application/json" },
        signal: AbortSignal.timeout(MEDIAWIKI_TIMEOUT_MS),
      });
    } catch (error) {
      lastReason = `network error: ${error instanceof Error ? error.message : String(error)}`;
      if (attempt < maxAttempts) await sleep(waitMs);
      continue;
    }
    if (!response.ok) {
      if (!RETRYABLE_STATUS.has(response.status)) {
        throw new Error(`${label} request failed: HTTP ${response.status} for ${url}`);
      }
      lastReason = `HTTP ${response.status}`;
      waitMs = Math.max(retryAfterMs(response) ?? waitMs, baseDelay);
    } else {
      let data: unknown;
      try {
        data = await response.json();
      } catch (error) {
        lastReason = `invalid JSON: ${error instanceof Error ? error.message : String(error)}`;
        if (attempt < maxAttempts) await sleep(waitMs);
        continue;
      }
      const error = apiError(data);
      if (error === undefined) return data;
      if (!RETRYABLE_ERROR_PATTERN.test(`${error.code} ${error.info}`)) {
        throw new Error(`${label} error ${error.code}: ${error.info} for ${url}`);
      }
      lastReason = `${error.code}: ${error.info}`;
    }
    if (attempt < maxAttempts) await sleep(waitMs);
  }
  throw new Error(`${label} still throttled after ${maxAttempts} attempts (${lastReason})`);
}
