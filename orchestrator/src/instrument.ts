/**
 * Sentry initialization for the Timber v3.0 orchestrator.
 *
 * Loads `orchestrator/.env` without logging values, and initializes `@sentry/node` v11 only
 * when a DSN is configured. Without a DSN every call is a safe no-op with no network traffic.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as Sentry from "@sentry/node";
import { scrubSecrets } from "./scrub";

export interface InitSentryOptions {
  dsn?: string;
  environment?: string;
  release?: string;
}

const DEFAULT_ENVIRONMENT = "timber-v3";
const ENV_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

let sentryEnabled = false;

/**
 * Report whether Sentry was successfully initialized by {@link initSentry}.
 *
 * @returns True when a DSN was present and Sentry.init ran.
 */
export function isSentryEnabled(): boolean {
  return sentryEnabled;
}

/**
 * Load key/value pairs from `orchestrator/.env` into `process.env`.
 *
 * Existing environment variables always win, and values are never logged.
 *
 * @param envPath - Optional override for the .env file path.
 */
export function loadOrchestratorEnv(envPath?: string): void {
  const target =
    envPath ?? resolve(dirname(fileURLToPath(import.meta.url)), "..", ".env");
  if (!existsSync(target)) {
    return;
  }
  const content = readFileSync(target, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("#")) {
      continue;
    }
    const assignment = line.startsWith("export ") ? line.slice("export ".length) : line;
    const separator = assignment.indexOf("=");
    if (separator <= 0) {
      continue;
    }
    const key = assignment.slice(0, separator).trim();
    if (!ENV_KEY_PATTERN.test(key) || process.env[key] !== undefined) {
      continue;
    }
    process.env[key] = stripQuotes(assignment.slice(separator + 1).trim());
  }
}

/**
 * Initialize Sentry when a DSN is available; otherwise leave it disabled.
 *
 * @param options - Explicit overrides for DSN, environment and release.
 * @returns Whether Sentry is enabled.
 */
export function initSentry(options: InitSentryOptions = {}): { enabled: boolean } {
  const dsn = (options.dsn ?? process.env.SENTRY_DSN ?? "").trim();
  if (dsn.length === 0) {
    sentryEnabled = false;
    return { enabled: false };
  }
  const environment =
    options.environment ?? process.env.SENTRY_ENVIRONMENT ?? DEFAULT_ENVIRONMENT;
  const release = options.release ?? process.env.SENTRY_RELEASE;
  Sentry.init({
    dsn,
    environment,
    release,
    tracesSampleRate: 1.0,
    // @sentry/node v11 replaces `sendDefaultPii: false` with explicit dataCollection controls.
    dataCollection: {
      userInfo: false,
      cookies: false,
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
    },
    integrations: buildIntegrations(),
    beforeSend: (event) => scrubSecrets(event),
    // v11 streams spans by default, so spans are scrubbed one by one (beforeSendTransaction
    // is ignored in that lifecycle).
    beforeSendSpan: (span) => scrubSecrets(span),
  });
  sentryEnabled = true;
  return { enabled: true };
}

type SentryIntegration = ReturnType<typeof Sentry.anthropicAIIntegration>;

function buildIntegrations(): SentryIntegration[] {
  const integrations: SentryIntegration[] = [];
  const maybeFactory = (Sentry as unknown as Record<string, unknown>).anthropicAIIntegration;
  if (typeof maybeFactory === "function") {
    integrations.push((maybeFactory as () => SentryIntegration)());
  }
  return integrations;
}

function stripQuotes(value: string): string {
  if (value.length >= 2) {
    const first = value[0];
    const last = value[value.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return value.slice(1, -1);
    }
  }
  return value;
}
