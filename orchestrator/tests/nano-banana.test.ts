import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_NANO_BANANA_MODEL,
  NANO_BANANA_API_BASE,
  estimateNanoBananaCostUsd,
  generateNanoBananaImage,
  isNanoBananaAvailable,
  resolveNanoBananaKey,
  resolveNanoBananaModel,
} from "../src/detail/nano-banana";
import { REDACTED } from "../src/scrub";
import { NOOP_TRACER, type TraceRecorder, type ToolSpanOutcome } from "../src/types";

const FAKE_KEY = "AIzaSyD-4Lq8y2m9KxC0zCk1n2t3v4w5x6y7z8q9";
const IMAGE_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

const savedGemini = process.env.GEMINI_API_KEY;
const savedGoogle = process.env.GOOGLE_API_KEY;
const savedModel = process.env.GEMINI_IMAGE_MODEL;

afterEach(() => {
  if (savedGemini === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = savedGemini;
  if (savedGoogle === undefined) delete process.env.GOOGLE_API_KEY;
  else process.env.GOOGLE_API_KEY = savedGoogle;
  if (savedModel === undefined) delete process.env.GEMINI_IMAGE_MODEL;
  else process.env.GEMINI_IMAGE_MODEL = savedModel;
});

interface CapturedRequest {
  url: string;
  init: RequestInit | undefined;
}

async function captureError(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
  return new Error("expected the call to reject");
}

function imageResponse(inlineKey: "inlineData" | "inline_data" = "inlineData"): Response {
  const base64 = IMAGE_BYTES.toString("base64");
  const part =
    inlineKey === "inlineData"
      ? { inlineData: { mimeType: "image/png", data: base64 } }
      : { inline_data: { mime_type: "image/png", data: base64 } };
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [part] } }] }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Nano Banana 3 client", () => {
  it("defaults to the gemini-3.1-flash-image-preview model and honours env overrides", () => {
    expect(DEFAULT_NANO_BANANA_MODEL).toBe("gemini-3.1-flash-image-preview");
    delete process.env.GEMINI_IMAGE_MODEL;
    expect(resolveNanoBananaModel({ loadEnv: false })).toBe(DEFAULT_NANO_BANANA_MODEL);
    process.env.GEMINI_IMAGE_MODEL = "gemini-3-pro-image-preview";
    expect(resolveNanoBananaModel({ loadEnv: false })).toBe("gemini-3-pro-image-preview");
    expect(resolveNanoBananaModel({ model: "custom-model", loadEnv: false })).toBe("custom-model");
  });

  it("resolves the key from options, GEMINI_API_KEY, then GOOGLE_API_KEY", () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    expect(resolveNanoBananaKey({ loadEnv: false })).toBe("");
    expect(isNanoBananaAvailable({ loadEnv: false })).toBe(false);
    process.env.GOOGLE_API_KEY = "AIzaGoogleFallbackKey1234567890";
    expect(resolveNanoBananaKey({ loadEnv: false })).toBe("AIzaGoogleFallbackKey1234567890");
    process.env.GEMINI_API_KEY = FAKE_KEY;
    expect(resolveNanoBananaKey({ loadEnv: false })).toBe(FAKE_KEY);
    expect(resolveNanoBananaKey({ apiKey: "explicit-key", loadEnv: false })).toBe("explicit-key");
  });

  it("sends the key ONLY in the x-goog-api-key header, never in the URL", async () => {
    const captured: CapturedRequest[] = [];
    const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
      captured.push({ url: String(input), init });
      return imageResponse();
    };
    await generateNanoBananaImage(
      { prompt: "carved relief", aspectRatio: "3:4", imageSize: "1K" },
      { apiKey: FAKE_KEY, fetchImpl, loadEnv: false },
    );
    expect(captured).toHaveLength(1);
    const { url, init } = captured[0]!;
    expect(url).toBe(
      `${NANO_BANANA_API_BASE}/${DEFAULT_NANO_BANANA_MODEL}:generateContent`,
    );
    expect(url).not.toContain(FAKE_KEY);
    expect(url).not.toContain("key=");
    const headers = init?.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe(FAKE_KEY);
    expect(headers["Content-Type"]).toBe("application/json");
  });

  it("sends responseModalities IMAGE and imageConfig in the request body", async () => {
    let body: Record<string, unknown> = {};
    const fetchImpl = async (_input: string | URL | Request, init?: RequestInit) => {
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return imageResponse();
    };
    await generateNanoBananaImage(
      { prompt: "orthographic relief", aspectRatio: "21:9", imageSize: "2K" },
      { apiKey: FAKE_KEY, model: "gemini-3-pro-image-preview", fetchImpl, loadEnv: false },
    );
    expect(body["generationConfig"]).toEqual({
      responseModalities: ["IMAGE"],
      imageConfig: { aspectRatio: "21:9", imageSize: "2K" },
    });
    const contents = body["contents"] as Array<{ parts: Array<{ text?: string }> }>;
    expect(contents[0]?.parts[0]?.text).toBe("orthographic relief");
  });

  it("attaches the reference photo as base64 inlineData when referencePhotoPath is given", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nano-banana-ref-"));
    const refPath = join(dir, "stage0.jpg");
    const photoBytes = Buffer.from("fake-jpeg-bytes");
    writeFileSync(refPath, photoBytes);
    let parts: Array<Record<string, unknown>> = [];
    const fetchImpl = async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        contents: Array<{ parts: Array<Record<string, unknown>> }>;
      };
      parts = body.contents[0]?.parts ?? [];
      return imageResponse();
    };
    await generateNanoBananaImage(
      { prompt: "match this relief", referencePhotoPath: refPath },
      { apiKey: FAKE_KEY, fetchImpl, loadEnv: false },
    );
    expect(parts).toHaveLength(2);
    expect(parts[1]).toEqual({
      inlineData: {
        mimeType: "image/jpeg",
        data: photoBytes.toString("base64"),
      },
    });
  });

  it("throws a clear error for an unsupported reference photo extension", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nano-banana-ref-"));
    const refPath = join(dir, "photo.gif");
    writeFileSync(refPath, "gif");
    const fetchImpl = async () => imageResponse();
    await expect(
      generateNanoBananaImage(
        { prompt: "x", referencePhotoPath: refPath },
        { apiKey: FAKE_KEY, fetchImpl, loadEnv: false },
      ),
    ).rejects.toThrow(/must be \.png, \.webp, \.jpg or \.jpeg/);
  });

  it("decodes inlineData and inline_data response parts into a Buffer with cost", async () => {
    const fetchImpl = async () => imageResponse("inlineData");
    const result = await generateNanoBananaImage(
      { prompt: "relief" },
      { apiKey: FAKE_KEY, fetchImpl, loadEnv: false },
    );
    expect(Buffer.isBuffer(result.image)).toBe(true);
    expect(result.image.equals(IMAGE_BYTES)).toBe(true);
    expect(result.mimeType).toBe("image/png");
    expect(result.model).toBe(DEFAULT_NANO_BANANA_MODEL);
    expect(result.estimatedCostUsd).toBe(estimateNanoBananaCostUsd(DEFAULT_NANO_BANANA_MODEL, "1K"));

    const snakeFetch = async () => imageResponse("inline_data");
    const snake = await generateNanoBananaImage(
      { prompt: "relief" },
      { apiKey: FAKE_KEY, fetchImpl: snakeFetch, loadEnv: false },
    );
    expect(snake.image.equals(IMAGE_BYTES)).toBe(true);
    expect(snake.mimeType).toBe("image/png");
  });

  it("estimates a higher cost for the pro model", () => {
    expect(estimateNanoBananaCostUsd("gemini-3-pro-image-preview", "1K")).toBeGreaterThan(
      estimateNanoBananaCostUsd(DEFAULT_NANO_BANANA_MODEL, "1K"),
    );
    expect(estimateNanoBananaCostUsd(DEFAULT_NANO_BANANA_MODEL, "2K")).toBeGreaterThan(
      estimateNanoBananaCostUsd(DEFAULT_NANO_BANANA_MODEL, "512"),
    );
  });

  it("scrubs the API key out of fetch errors", async () => {
    const fetchImpl = async () => {
      throw new Error(`connect failed for request with key ${FAKE_KEY} and ?key=${FAKE_KEY}`);
    };
    const error = await captureError(
      generateNanoBananaImage(
        { prompt: "relief" },
        { apiKey: FAKE_KEY, fetchImpl, loadEnv: false },
      ),
    );
    expect(error.message).toContain(REDACTED);
    expect(error.message).not.toContain(FAKE_KEY);
  });

  it("scrubs the API key out of non-2xx HTTP error bodies", async () => {
    const fetchImpl = async () =>
      new Response(`{"error":"API key ${FAKE_KEY} not valid"}`, { status: 400 });
    const error = await captureError(
      generateNanoBananaImage(
        { prompt: "relief" },
        { apiKey: FAKE_KEY, fetchImpl, loadEnv: false },
      ),
    );
    expect(error.message).toContain("HTTP 400");
    expect(error.message).toContain(REDACTED);
    expect(error.message).not.toContain(FAKE_KEY);
  });

  it("fails fast without an API key and on an empty prompt", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    await expect(
      generateNanoBananaImage({ prompt: "relief" }, { fetchImpl: async () => imageResponse(), loadEnv: false }),
    ).rejects.toThrow(/GEMINI_API_KEY/);
    await expect(
      generateNanoBananaImage({ prompt: "   " }, { apiKey: FAKE_KEY, loadEnv: false }),
    ).rejects.toThrow(/prompt must not be empty/);
  });

  it("reports a response without an image part", async () => {
    const fetchImpl = async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "no image" }] } }] }), {
        status: 200,
      });
    await expect(
      generateNanoBananaImage({ prompt: "relief" }, { apiKey: FAKE_KEY, fetchImpl, loadEnv: false }),
    ).rejects.toThrow(/no inlineData image part/);
  });

  it("wraps the call in a detail.nano_banana tool span", async () => {
    const spans: string[] = [];
    const tracer: TraceRecorder = {
      ...NOOP_TRACER,
      async withToolSpan<T>(
        toolName: string,
        _input: Record<string, unknown>,
        fn: () => Promise<ToolSpanOutcome<T>>,
      ): Promise<T> {
        spans.push(toolName);
        return (await fn()).result;
      },
    };
    await generateNanoBananaImage(
      { prompt: "relief" },
      { apiKey: FAKE_KEY, fetchImpl: async () => imageResponse(), tracer, loadEnv: false },
    );
    expect(spans).toEqual(["detail.nano_banana"]);
  });
});
