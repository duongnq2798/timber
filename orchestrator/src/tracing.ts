/**
 * OpenTelemetry gen_ai.* TraceRecorder backed by Sentry, plus an end-to-end verification probe.
 */
import * as Sentry from "@sentry/node";
import { initSentry, isSentryEnabled, loadOrchestratorEnv } from "./instrument";
import { scrubSecrets, scrubString } from "./scrub";
import {
  NOOP_TRACER,
  type RunSpanMeta,
  type SpanAttributes,
  type StageName,
  type ToolSpanOutcome,
  type TraceRecorder,
} from "./types";

export interface CreateSentryTracerOptions {
  agentName?: string;
}

export interface VerifySentryResult {
  enabled: boolean;
  eventId?: string;
  runId: string;
}

const DEFAULT_AGENT_NAME = "timber-orchestrator";
const TOOL_INPUT_MAX_CHARS = 2000;
const TOOL_RESULT_MAX_CHARS = 4000;
const VERIFY_FLUSH_TIMEOUT_MS = 5000;

/**
 * Create a TraceRecorder that emits OpenTelemetry gen_ai.* spans through Sentry.
 *
 * Returns NOOP_TRACER when Sentry is not initialized (no SENTRY_DSN).
 *
 * @param options - Optional agent name recorded on run spans.
 * @returns A Sentry-backed TraceRecorder or the safe no-op tracer.
 */
export function createSentryTracer(options: CreateSentryTracerOptions = {}): TraceRecorder {
  if (!isSentryEnabled()) {
    return NOOP_TRACER;
  }
  const agentName = options.agentName ?? DEFAULT_AGENT_NAME;
  return {
    async withRunSpan<T>(meta: RunSpanMeta, fn: () => Promise<T>): Promise<T> {
      Sentry.setConversationId?.(meta.runId);
      return Sentry.startSpan(
        {
          name: `invoke_agent ${agentName}`,
          op: "gen_ai.invoke_agent",
          attributes: {
            "gen_ai.operation.name": "invoke_agent",
            "gen_ai.agent.name": agentName,
            "gen_ai.conversation.id": meta.runId,
            "timber.monument": scrubString(meta.monument),
            "timber.mode": scrubString(meta.mode),
          },
        },
        () => fn(),
      );
    },

    async withStageSpan<T>(
      stage: StageName,
      attrs: SpanAttributes,
      fn: () => Promise<T>,
    ): Promise<T> {
      return Sentry.startSpan(
        {
          name: `stage ${stage}`,
          op: "timber.stage",
          attributes: {
            ...scrubSecrets(attrs),
            "timber.stage": stage,
          },
        },
        () => fn(),
      );
    },

    async withToolSpan<T>(
      toolName: string,
      input: Record<string, unknown>,
      fn: () => Promise<ToolSpanOutcome<T>>,
    ): Promise<T> {
      const inputText = capText(scrubString(stringifySafely(scrubSecrets(input))), TOOL_INPUT_MAX_CHARS);
      return Sentry.startSpan(
        {
          name: `execute_tool ${toolName}`,
          op: "gen_ai.execute_tool",
          attributes: {
            "gen_ai.operation.name": "execute_tool",
            "gen_ai.tool.name": scrubString(toolName),
            "gen_ai.tool.input": inputText,
          },
        },
        async (span) => {
          try {
            const outcome = await fn();
            const resultText = outcome.outputText ?? stringifySafely(scrubSecrets(outcome.result));
            span.setAttribute(
              "gen_ai.tool.call.result",
              capText(scrubString(resultText), TOOL_RESULT_MAX_CHARS),
            );
            span.setAttribute("timber.tool.error", outcome.isError === true);
            if (outcome.passed !== undefined) {
              span.setAttribute("timber.check.passed", outcome.passed);
            }
            return outcome.result;
          } catch (error) {
            span.setAttribute("timber.tool.error", true);
            span.setAttribute(
              "gen_ai.tool.call.result",
              capText(scrubString(errorMessage(error)), TOOL_RESULT_MAX_CHARS),
            );
            throw error;
          }
        },
      );
    },

    recordMetrics(attrs: SpanAttributes): void {
      Sentry.startSpan(
        {
          name: "timber.metrics",
          op: "timber.metrics",
          attributes: scrubSecrets(attrs),
        },
        () => undefined,
      );
    },

    captureError(err: unknown, context?: Record<string, unknown>): void {
      const scrubbedContext = context ? scrubSecrets(context) : undefined;
      Sentry.withScope((scope) => {
        if (scrubbedContext) {
          scope.setContext("timber", scrubbedContext);
        }
        Sentry.captureException(normalizeError(err));
      });
    },

    async flush(timeoutMs = 5000): Promise<boolean> {
      try {
        return await Sentry.flush(timeoutMs);
      } catch {
        return false;
      }
    },
  };
}

/**
 * Initialize Sentry from the environment, emit one sample agent trace and one tagged error,
 * then flush so the event reaches the Sentry dashboard.
 *
 * @returns Whether Sentry was enabled, the verification error event id and the sample run id.
 */
export async function verifySentryPipeline(): Promise<VerifySentryResult> {
  loadOrchestratorEnv();
  const { enabled } = initSentry();
  const runId = `verify-${new Date().toISOString()}`;
  if (!enabled) {
    return { enabled: false, runId };
  }
  const tracer = createSentryTracer({ agentName: "timber-verify" });
  await tracer.withRunSpan(
    { runId, monument: "chua-mot-cot", mode: "verify-sentry" },
    async () => {
      await tracer.withStageSpan("verify", { "timber.check": "sentry-pipeline" }, async () => {
        await tracer.withToolSpan("verify_sentry_pipeline", { probe: "v3.0" }, async () => ({
          result: "ok",
          outputText: "Sentry pipeline verification probe succeeded",
          passed: true,
          isError: false,
        }));
      });
    },
  );
  tracer.recordMetrics({ "timber.verify": true });
  let eventId: string | undefined;
  Sentry.withScope((scope) => {
    scope.setTag("timber.verification", "v3.0");
    scope.setLevel("error");
    eventId = Sentry.captureException(
      new Error("Timber v3.0 orchestrator Sentry pipeline verification"),
    );
  });
  await Sentry.flush(VERIFY_FLUSH_TIMEOUT_MS);
  return eventId === undefined ? { enabled: true, runId } : { enabled: true, eventId, runId };
}

function stringifySafely(value: unknown): string {
  try {
    const json = JSON.stringify(value);
    return json === undefined ? String(value) : json;
  } catch {
    return String(value);
  }
}

function capText(text: string, maxChars: number): string {
  return text.length <= maxChars ? text : text.slice(0, maxChars);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function normalizeError(error: unknown): Error {
  if (error instanceof Error) {
    const copy = new Error(scrubString(error.message));
    copy.name = error.name;
    return copy;
  }
  return new Error(scrubString(String(error)));
}
