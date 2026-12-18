import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createFireworksVlmClient,
  VLM_MAX_TOKENS,
  type VlmImageInput,
} from "../src/vlm-client";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

// 1x1 transparent PNG.
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";

interface FetchCall {
  url: string;
  init: RequestInit;
  body: Record<string, unknown>;
}

function textResponse(text: string, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({
      model: "deepseek-v4p1-flash-1214-ultrafast",
      content: [{ type: "text", text }],
      usage: { input_tokens: 120, output_tokens: 40 },
    }),
    text: async () => text,
  } as unknown as Response;
}

function recordingFetch(
  responses: Array<() => Response>,
): { fetchImpl: typeof fetch; calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    calls.push({ url: String(url), init: init ?? {}, body });
    const next = responses[Math.min(calls.length - 1, responses.length - 1)];
    if (next === undefined) throw new Error("No mocked response left");
    return next();
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
}

describe("createFireworksVlmClient", () => {
  let tmp: string;
  let imagePath: string;

  beforeEach(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), "timber-vlm-client-"));
    imagePath = path.join(tmp, "hero.png");
    await writeFile(imagePath, Buffer.from(TINY_PNG_BASE64, "base64"));
  });

  afterEach(async () => {
    await rm(tmp, { recursive: true, force: true });
  });

  it("sends thinking disabled, labeled base64 image blocks and the prompt", async () => {
    const { fetchImpl, calls } = recordingFetch([
      () => textResponse('{"pass": true, "score": 9, "summary": "ok", "defects": []}'),
    ]);
    const client = createFireworksVlmClient({ apiKey: "fw_test_key_1234567890", fetchImpl });
    const images: VlmImageInput[] = [{ label: "hero_3_4", path: imagePath, kind: "render" }];
    const response = await client.evaluate({ prompt: "Judge the monument", images });

    expect(calls).toHaveLength(1);
    const body = calls[0]?.body as Record<string, unknown>;
    expect(body["model"]).toBe("auto");
    expect(body["max_tokens"]).toBe(VLM_MAX_TOKENS);
    expect(body["temperature"]).toBe(0);
    expect(body["thinking"]).toEqual({ type: "disabled" });

    const messages = body["messages"] as Array<{ role: string; content: unknown[] }>;
    expect(messages[0]?.role).toBe("user");
    const content = messages[0]?.content as Array<Record<string, unknown>>;
    expect(content[0]).toEqual({ type: "text", text: "[render] hero_3_4" });
    const imageBlock = content[1] as {
      type: string;
      source: { type: string; media_type: string; data: string };
    };
    expect(imageBlock.type).toBe("image");
    expect(imageBlock.source.type).toBe("base64");
    expect(imageBlock.source.data).toBe(TINY_PNG_BASE64);
    expect(content[content.length - 1]).toEqual({ type: "text", text: "Judge the monument" });

    expect(response.text).toContain('"pass": true');
    expect(response.model).toBe("deepseek-v4p1-flash-1214-ultrafast");
    expect(response.inputTokens).toBe(120);
    expect(response.outputTokens).toBe(40);
  });

  it("retries once with the parse error when the JSON reply is malformed", async () => {
    const { fetchImpl, calls } = recordingFetch([
      () => textResponse('{"pass": true, "score": 9, oops}'),
      () => textResponse('{"pass": true, "score": 9, "summary": "ok", "defects": []}'),
    ]);
    const client = createFireworksVlmClient({ apiKey: "fw_test_key_1234567890", fetchImpl });
    const response = await client.evaluate({
      prompt: "Judge",
      images: [{ label: "hero_3_4", path: imagePath, kind: "render" }],
    });

    expect(calls).toHaveLength(2);
    const retryMessages = calls[1]?.body["messages"] as Array<{ role: string; content: unknown }>;
    expect(retryMessages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
      "user",
    ]);
    expect(String(retryMessages[2]?.content)).toMatch(/not valid JSON/);
    expect(response.text).toContain('"score": 9');
  });

  it("fails clearly when the retry reply is still invalid JSON", async () => {
    const { fetchImpl, calls } = recordingFetch([
      () => textResponse("not json at all"),
      () => textResponse("still not json"),
    ]);
    const client = createFireworksVlmClient({ apiKey: "fw_test_key_1234567890", fetchImpl });
    await expect(
      client.evaluate({
        prompt: "Judge",
        images: [{ label: "hero_3_4", path: imagePath, kind: "render" }],
      }),
    ).rejects.toThrow(/invalid JSON after retry/);
    expect(calls).toHaveLength(2);
  });

  it("scrubs the API key from HTTP error messages", async () => {
    const secret = "fw_supersecretkey1234567890";
    const fetchImpl = (async () =>
      ({
        ok: false,
        status: 401,
        text: async () => `invalid key ${secret}`,
        json: async () => ({}),
      }) as unknown as Response) as unknown as typeof fetch;
    const client = createFireworksVlmClient({ apiKey: secret, fetchImpl });
    let message = "";
    try {
      await client.evaluate({
        prompt: "Judge",
        images: [{ label: "hero_3_4", path: imagePath, kind: "render" }],
      });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toMatch(/HTTP 401/);
    expect(message).not.toContain(secret);
    expect(message).toContain("[REDACTED]");
  });

  it("downscales oversized renders to a 1024 px JPEG", async () => {
    const bigShot = path.join(REPO_ROOT, "docs", "shots", "v4.2", "03-kvc-heritage-hero.png");
    const { fetchImpl, calls } = recordingFetch([
      () => textResponse('{"pass": true, "score": 9, "summary": "ok", "defects": []}'),
    ]);
    const client = createFireworksVlmClient({ apiKey: "fw_test_key_1234567890", fetchImpl });
    await client.evaluate({
      prompt: "Judge",
      images: [{ label: "hero_3_4", path: bigShot, kind: "render" }],
    });
    const messages = calls[0]?.body["messages"] as Array<{ content: Array<Record<string, unknown>> }>;
    const imageBlock = messages[0]?.content[1] as {
      source: { media_type: string; data: string };
    };
    expect(imageBlock.source.media_type).toBe("image/jpeg");
    const original = await readFile(bigShot);
    const sent = Buffer.from(imageBlock.source.data, "base64");
    expect(sent.length).toBeLessThan(original.length);
  });

  it("throws when NEXUS_API_KEY is missing and no settings key exists", async () => {
    expect(() =>
      createFireworksVlmClient({
        env: {},
        settingsPath: path.join(tmp, "missing-settings.json"),
      }),
    ).toThrow(/NEXUS_API_KEY is not set/);
  });
});
