/**
 * Secret scrubber for telemetry payloads (Sentry events, span attributes, error contexts).
 *
 * Replaces known credential formats in strings and redacts values stored under sensitive
 * object keys. Never mutates its input.
 */

export const REDACTED = "[REDACTED]";

interface SecretPattern {
  pattern: RegExp;
  replacement: string;
}

const SECRET_PATTERNS: ReadonlyArray<SecretPattern> = [
  // Google Gemini API key (GEMINI_API_KEY / GOOGLE_API_KEY), always starts with "AIza".
  { pattern: /AIza[0-9A-Za-z_-]{20,}/g, replacement: REDACTED },
  { pattern: /msy_[A-Za-z0-9_-]{8,}/g, replacement: REDACTED },
  { pattern: /fw_[A-Za-z0-9_-]{8,}/g, replacement: REDACTED },
  { pattern: /tf_[A-Za-z0-9_-]{8,}/g, replacement: REDACTED },
  { pattern: /sk-[A-Za-z0-9_-]{8,}/g, replacement: REDACTED },
  { pattern: /sntry[a-z]?_[A-Za-z0-9_-]{8,}/g, replacement: REDACTED },
  { pattern: /Bearer\s+[A-Za-z0-9._-]{8,}/g, replacement: `Bearer ${REDACTED}` },
  { pattern: /https:\/\/[A-Za-z0-9]+@/g, replacement: `https://${REDACTED}@` },
];

const SENSITIVE_WORDS = new Set(["token", "secret", "password", "authorization", "dsn", "apikey"]);

/**
 * Scrub every known secret pattern out of a single string.
 *
 * @param input - Raw text that may contain credentials.
 * @returns The text with each credential replaced by `[REDACTED]`.
 */
export function scrubString(input: string): string {
  let output = input;
  for (const { pattern, replacement } of SECRET_PATTERNS) {
    output = output.replace(pattern, replacement);
  }
  return output;
}

/**
 * Recursively scrub secrets from a value without mutating the original.
 *
 * Handles strings, arrays, plain objects and errors. Values under keys whose name contains a
 * sensitive word (api_key, apikey, token, secret, password, authorization, dsn) are fully
 * redacted. Word matching keeps metric counters such as `totalInputTokens` intact.
 * Circular references are replaced with `[Circular]`.
 *
 * @param value - Any value destined for telemetry.
 * @returns A deep, scrubbed copy of the value.
 */
export function scrubSecrets<T>(value: T): T {
  return scrubValue(value, new WeakSet<object>()) as T;
}

function isSensitiveKey(key: string): boolean {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word.length > 0)
    .map((word) => word.toLowerCase());
  if (words.some((word) => SENSITIVE_WORDS.has(word))) {
    return true;
  }
  return key.toLowerCase().replace(/[^a-z0-9]/g, "").includes("apikey");
}

function scrubValue(value: unknown, ancestors: WeakSet<object>): unknown {
  if (typeof value === "string") {
    return scrubString(value);
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (ancestors.has(value)) {
    return "[Circular]";
  }
  if (value instanceof Date) {
    return new Date(value.getTime());
  }
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => scrubValue(item, ancestors));
    }
    if (value instanceof Error) {
      return scrubValue({ name: value.name, message: value.message, stack: value.stack }, ancestors);
    }
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      output[key] = isSensitiveKey(key) ? REDACTED : scrubValue(entry, ancestors);
    }
    return output;
  } finally {
    ancestors.delete(value);
  }
}
