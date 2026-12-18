import { describe, expect, it } from "vitest";
import { REDACTED, scrubSecrets, scrubString } from "../src/scrub";

describe("scrubString", () => {
  it.each([
    [
      "Google Gemini key",
      "call failed with GEMINI_API_KEY=AIzaSyD-4Lq8y2m9KxC0zCk1n2t3v4w5x6y7z8q9",
      "call failed with GEMINI_API_KEY=[REDACTED]",
    ],
    [
      "Google Gemini key embedded in a URL",
      "https://generativelanguage.googleapis.com/v1beta/models/x:generateContent?key=AIzaSyA1234567890abcdefghijklmnopqrstuv",
      "https://generativelanguage.googleapis.com/v1beta/models/x:generateContent?key=[REDACTED]",
    ],
    ["Google Gemini key standalone", "AIzaSyB_c-dEfGhIjKlMnOpQrStUvWxYz0123456", REDACTED],
    ["Meshy key", "token msy_abcdefgh12345678 end", "token [REDACTED] end"],
    ["Fireworks key", "fw_ABCDEFGH_1234-xyz", REDACTED],
    ["TinyFish key", "tf_abcdefgh_1234-xyz", REDACTED],
    ["OpenAI-style sk key", "sk-proj-abcdef1234567890", REDACTED],
    ["Sentry token", "sntrys_abcdefgh12345678", REDACTED],
    ["Sentry token without suffix", "sntry_abcdefgh12345678", REDACTED],
    ["Bearer token", "Authorization: Bearer abcdef123456.xyz", "Authorization: Bearer [REDACTED]"],
    [
      "Sentry DSN credentials",
      "https://abcdef0123456789@o12345.ingest.sentry.io/67890",
      "https://[REDACTED]@o12345.ingest.sentry.io/67890",
    ],
  ])("redacts %s", (_label, input, expected) => {
    expect(scrubString(input)).toBe(expected);
  });

  it("leaves ordinary text untouched", () => {
    const text = "Chùa Một Cột: 7 datums ok, 0 blockers";
    expect(scrubString(text)).toBe(text);
  });

  it("is idempotent on already scrubbed text", () => {
    const once = scrubString("msy_abcdefgh12345678 https://abcdef@host/1 Bearer abcdefgh1234");
    expect(scrubString(once)).toBe(once);
  });

  it("redacts multiple secrets in one string", () => {
    const result = scrubString("msy_abcdefgh12345678 and fw_abcdefgh12345678");
    expect(result).toBe(`${REDACTED} and ${REDACTED}`);
  });

  it("does not match short tokens below the minimum length", () => {
    expect(scrubString("msy_short")).toBe("msy_short");
    expect(scrubString("AIzaShortToken1")).toBe("AIzaShortToken1");
  });
});

describe("scrubSecrets", () => {
  it("scrubs nested strings in arrays and objects", () => {
    const input = {
      note: "using msy_abcdefgh12345678",
      list: ["fw_abcdefgh12345678", 42, true, null],
      nested: { header: "Bearer abcdef123456" },
    };
    const output = scrubSecrets(input);
    expect(output).toEqual({
      note: `using ${REDACTED}`,
      list: [REDACTED, 42, true, null],
      nested: { header: `Bearer ${REDACTED}` },
    });
    expect(input.note).toBe("using msy_abcdefgh12345678");
  });

  it.each([
    "api_key",
    "apiKey",
    "APIKEY",
    "access_token",
    "clientSecret",
    "password",
    "Authorization",
    "SENTRY_DSN",
  ])("redacts the whole value under sensitive key %s", (key) => {
    const output = scrubSecrets({ [key]: "plain-value-without-pattern", other: "keep" });
    expect(output[key]).toBe(REDACTED);
    expect(output.other).toBe("keep");
  });

  it("redacts non-string values under sensitive keys", () => {
    const output = scrubSecrets({ nested: { authToken: { value: "abc" } } });
    expect(output.nested.authToken).toBe(REDACTED);
  });

  it("keeps metric counters such as totalInputTokens intact", () => {
    const output = scrubSecrets({ totalInputTokens: 120, totalOutputTokens: 45 });
    expect(output).toEqual({ totalInputTokens: 120, totalOutputTokens: 45 });
  });

  it("handles circular references safely", () => {
    const node: Record<string, unknown> = { name: "root", secret: "sk-abcdefgh12345678" };
    node.self = node;
    const output = scrubSecrets(node);
    expect(output.name).toBe("root");
    expect(output.secret).toBe(REDACTED);
    expect(output.self).toBe("[Circular]");
  });

  it("keeps shared non-circular references intact", () => {
    const shared = { label: "msy_abcdefgh12345678" };
    const output = scrubSecrets({ a: shared, b: shared });
    expect(output.a).toEqual({ label: REDACTED });
    expect(output.b).toEqual({ label: REDACTED });
  });

  it("scrubs Error messages and stacks", () => {
    const error = new Error("failed with fw_abcdefgh12345678");
    const output = scrubSecrets(error) as { message: string; stack?: string };
    expect(output.message).toBe(`failed with ${REDACTED}`);
    expect(output.stack ?? "").not.toContain("fw_abcdefgh12345678");
  });

  it("passes primitives and dates through", () => {
    expect(scrubSecrets(123)).toBe(123);
    expect(scrubSecrets(null)).toBeNull();
    expect(scrubSecrets(undefined)).toBeUndefined();
    const date = new Date("2026-12-18T00:00:00.000Z");
    const scrubbed = scrubSecrets(date);
    expect(scrubbed).toEqual(date);
    expect(scrubbed).not.toBe(date);
  });
});
