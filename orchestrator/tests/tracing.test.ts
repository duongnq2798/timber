import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { REDACTED } from "../src/scrub";

interface CapturedSpan {
  options: {
    name: string;
    op?: string;
    attributes?: Record<string, unknown>;
  };
  attributes: Record<string, unknown>;
}

const mocks = vi.hoisted(() => {
  const capturedSpans: CapturedSpan[] = [];
  const scope = {
    setTag: vi.fn(),
    setLevel: vi.fn(),
    setContext: vi.fn(),
  };
  const createSpan = (options: CapturedSpan["options"]) => {
    const attributes: Record<string, unknown> = { ...(options.attributes ?? {}) };
    const span = {
      setAttribute: vi.fn((key: string, value: unknown) => {
        attributes[key] = value;
        return span;
      }),
    };
    capturedSpans.push({ options, attributes });
    return span;
  };
  return {
    capturedSpans,
    scope,
    init: vi.fn(),
    flush: vi.fn(async () => true),
    captureException: vi.fn((_err: unknown) => "event-123"),
    setConversationId: vi.fn(),
    withScope: vi.fn((callback: (s: typeof scope) => void) => callback(scope)),
    anthropicAIIntegration: vi.fn(() => ({ name: "Anthropic_AI" })),
    startSpan: vi.fn(
      (options: CapturedSpan["options"], callback: (span: unknown) => unknown) =>
        callback(createSpan(options)),
    ),
  };
});

vi.mock("@sentry/node", () => ({
  init: mocks.init,
  flush: mocks.flush,
  captureException: mocks.captureException,
  setConversationId: mocks.setConversationId,
  withScope: mocks.withScope,
  anthropicAIIntegration: mocks.anthropicAIIntegration,
  startSpan: mocks.startSpan,
}));

import { initSentry, loadOrchestratorEnv } from "../src/instrument";
import { createSentryTracer, verifySentryPipeline } from "../src/tracing";
import { NOOP_TRACER } from "../src/types";

function clearSentryEnv(): void {
  delete process.env.SENTRY_DSN;
  delete process.env.SENTRY_ENVIRONMENT;
  delete process.env.SENTRY_RELEASE;
}

function enableSentry(): void {
  initSentry({ dsn: "https://public@o1.ingest.sentry.io/1" });
}

beforeEach(() => {
  clearSentryState();
});

function clearSentryState(): void {
  vi.clearAllMocks();
  mocks.capturedSpans.length = 0;
  clearSentryEnv();
  initSentry({ dsn: "" });
}

describe("loadOrchestratorEnv", () => {
  it("loads missing keys from the .env file without overriding existing ones", () => {
    const dir = mkdtempSync(join(tmpdir(), "timber-env-"));
    const envPath = join(dir, ".env");
    writeFileSync(
      envPath,
      [
        "# comment",
        "TIMBER_TEST_LOADED=\"quoted-value\"",
        "TIMBER_TEST_EXISTING=from-file",
        "export TIMBER_TEST_EXPORTED='single-quoted'",
        "not a valid line",
      ].join("\n"),
    );
    process.env.TIMBER_TEST_EXISTING = "from-process";
    delete process.env.TIMBER_TEST_LOADED;
    delete process.env.TIMBER_TEST_EXPORTED;
    try {
      loadOrchestratorEnv(envPath);
      expect(process.env.TIMBER_TEST_LOADED).toBe("quoted-value");
      expect(process.env.TIMBER_TEST_EXISTING).toBe("from-process");
      expect(process.env.TIMBER_TEST_EXPORTED).toBe("single-quoted");
    } finally {
      delete process.env.TIMBER_TEST_LOADED;
      delete process.env.TIMBER_TEST_EXPORTED;
      delete process.env.TIMBER_TEST_EXISTING;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does nothing when the file is missing", () => {
    expect(() => loadOrchestratorEnv("/nonexistent/path/.env")).not.toThrow();
  });
});

describe("initSentry", () => {
  it("is a safe no-op without SENTRY_DSN", () => {
    expect(initSentry()).toEqual({ enabled: false });
    expect(mocks.init).not.toHaveBeenCalled();
    expect(mocks.flush).not.toHaveBeenCalled();
  });

  it("initializes Sentry with scrubbing hooks and the Anthropic integration", () => {
    process.env.SENTRY_ENVIRONMENT = "test-env";
    expect(initSentry({ dsn: "https://public@o1.ingest.sentry.io/1" })).toEqual({ enabled: true });
    expect(mocks.init).toHaveBeenCalledTimes(1);
    const options = mocks.init.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(options.dsn).toBe("https://public@o1.ingest.sentry.io/1");
    expect(options.environment).toBe("test-env");
    expect(options.tracesSampleRate).toBe(1.0);
    expect(options.dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
    });
    expect(options.integrations).toEqual([{ name: "Anthropic_AI" }]);

    const beforeSend = options.beforeSend as (event: unknown) => unknown;
    const beforeSendSpan = options.beforeSendSpan as (span: unknown) => unknown;
    expect(beforeSend({ message: "key msy_abcdefgh12345678" })).toEqual({
      message: `key ${REDACTED}`,
    });
    expect(
      beforeSendSpan({
        name: "execute_tool make",
        attributes: { "gen_ai.tool.input": "token sk-abcdefgh12345678" },
      }),
    ).toEqual({
      name: "execute_tool make",
      attributes: { "gen_ai.tool.input": `token ${REDACTED}` },
    });
    expect(options.beforeSendTransaction).toBeUndefined();
  });

  it("defaults environment to timber-v3", () => {
    initSentry({ dsn: "https://public@o1.ingest.sentry.io/1" });
    const options = mocks.init.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(options.environment).toBe("timber-v3");
  });
});

describe("createSentryTracer", () => {
  it("returns the no-op tracer when Sentry is disabled", async () => {
    expect(createSentryTracer()).toBe(NOOP_TRACER);
    const result = await createSentryTracer().withToolSpan("tool", {}, async () => ({
      result: 7,
    }));
    expect(result).toBe(7);
  });

  it("emits gen_ai.invoke_agent run spans and sets the conversation id", async () => {
    enableSentry();
    const tracer = createSentryTracer({ agentName: "timber-cad" });
    const value = await tracer.withRunSpan(
      { runId: "run-1", monument: "chua-mot-cot", mode: "auto" },
      async () => "done",
    );
    expect(value).toBe("done");
    expect(mocks.setConversationId).toHaveBeenCalledWith("run-1");
    const span = mocks.capturedSpans[0];
    expect(span?.options.op).toBe("gen_ai.invoke_agent");
    expect(span?.attributes).toMatchObject({
      "gen_ai.operation.name": "invoke_agent",
      "gen_ai.agent.name": "timber-cad",
      "gen_ai.conversation.id": "run-1",
      "timber.monument": "chua-mot-cot",
      "timber.mode": "auto",
    });
  });

  it("emits timber.stage spans with scrubbed attributes", async () => {
    enableSentry();
    const tracer = createSentryTracer();
    await tracer.withStageSpan(
      "cad",
      { turns: 2, api_key: "plain", note: "fw_abcdefgh12345678" },
      async () => undefined,
    );
    const span = mocks.capturedSpans[0];
    expect(span?.options.op).toBe("timber.stage");
    expect(span?.attributes).toMatchObject({
      "timber.stage": "cad",
      turns: 2,
      api_key: REDACTED,
      note: REDACTED,
    });
  });

  it("emits gen_ai.execute_tool spans with scrubbed, capped input and result", async () => {
    enableSentry();
    const tracer = createSentryTracer();
    const longOutput = `msy_abcdefgh12345678 ${"x".repeat(5000)}`;
    const result = await tracer.withToolSpan(
      "run_lint",
      { apiKey: "hidden", payload: "sk-abcdefgh12345678", pad: "y".repeat(3000) },
      async () => ({ result: { ok: true }, outputText: longOutput, passed: true, isError: false }),
    );
    expect(result).toEqual({ ok: true });
    const span = mocks.capturedSpans[0];
    expect(span?.options.op).toBe("gen_ai.execute_tool");
    expect(span?.attributes["gen_ai.operation.name"]).toBe("execute_tool");
    expect(span?.attributes["gen_ai.tool.name"]).toBe("run_lint");
    const input = span?.attributes["gen_ai.tool.input"] as string;
    expect(input.length).toBeLessThanOrEqual(2000);
    expect(input).not.toContain("sk-abcdefgh12345678");
    expect(input).not.toContain("hidden");
    const output = span?.attributes["gen_ai.tool.call.result"] as string;
    expect(output.length).toBeLessThanOrEqual(4000);
    expect(output).not.toContain("msy_abcdefgh12345678");
    expect(span?.attributes["timber.tool.error"]).toBe(false);
    expect(span?.attributes["timber.check.passed"]).toBe(true);
  });

  it("marks timber.tool.error and rethrows when the tool throws", async () => {
    enableSentry();
    const tracer = createSentryTracer();
    await expect(
      tracer.withToolSpan("failing_tool", { id: 1 }, async () => {
        throw new Error("boom fw_abcdefgh12345678");
      }),
    ).rejects.toThrow("boom");
    const span = mocks.capturedSpans[0];
    expect(span?.attributes["timber.tool.error"]).toBe(true);
    expect(span?.attributes["gen_ai.tool.call.result"]).toBe(`boom ${REDACTED}`);
  });

  it("records metrics as a scrubbed span", () => {
    enableSentry();
    createSentryTracer().recordMetrics({ totalInputTokens: 10, secret: "plain" });
    const span = mocks.capturedSpans[0];
    expect(span?.options.op).toBe("timber.metrics");
    expect(span?.attributes).toEqual({ totalInputTokens: 10, secret: REDACTED });
  });

  it("captures errors with scrubbed message and context", () => {
    enableSentry();
    createSentryTracer().captureError(new Error("failed sk-abcdefgh12345678"), {
      authorization: "Bearer abcdefgh1234",
      detail: "msy_abcdefgh12345678",
    });
    expect(mocks.scope.setContext).toHaveBeenCalledWith("timber", {
      authorization: REDACTED,
      detail: REDACTED,
    });
    const captured = mocks.captureException.mock.calls[0]?.[0] as Error;
    expect(captured.message).toBe(`failed ${REDACTED}`);
  });

  it("flushes with the requested timeout and returns false when flush throws", async () => {
    enableSentry();
    const tracer = createSentryTracer();
    await expect(tracer.flush(1234)).resolves.toBe(true);
    expect(mocks.flush).toHaveBeenCalledWith(1234);
    mocks.flush.mockRejectedValueOnce(new Error("offline"));
    await expect(tracer.flush()).resolves.toBe(false);
  });
});

describe("verifySentryPipeline", () => {
  it("reports disabled without sending anything when there is no DSN", async () => {
    const result = await verifySentryPipeline();
    expect(result.enabled).toBe(false);
    expect(result.eventId).toBeUndefined();
    expect(mocks.captureException).not.toHaveBeenCalled();
    expect(mocks.flush).not.toHaveBeenCalled();
  });

  it("sends a sample agent trace plus a tagged verification error and flushes", async () => {
    process.env.SENTRY_DSN = "https://public@o1.ingest.sentry.io/1";
    const result = await verifySentryPipeline();
    expect(result.enabled).toBe(true);
    expect(result.eventId).toBe("event-123");
    expect(result.runId).toContain("verify-");
    const ops = mocks.capturedSpans.map((span) => span.options.op);
    expect(ops).toContain("gen_ai.invoke_agent");
    expect(ops).toContain("timber.stage");
    expect(ops).toContain("gen_ai.execute_tool");
    expect(mocks.scope.setTag).toHaveBeenCalledWith("timber.verification", "v3.0");
    expect(mocks.captureException).toHaveBeenCalledTimes(1);
    expect(mocks.flush).toHaveBeenCalledWith(5000);
  });
});
