/**
 * Nano Banana 3 (Gemini Native Image Generation API) client for Stage 6.5.
 *
 * Generates orthographic modular-relief textures conditioned on a real Stage 0
 * reference photo. Auth goes ONLY through the `x-goog-api-key` header — the key
 * is never appended to the URL — and every error message is scrubbed with
 * `scrubString` so a leaked key can never reach logs or Sentry.
 */
import { existsSync, readFileSync } from "node:fs";
import { extname } from "node:path";
import { loadOrchestratorEnv } from "../instrument.js";
import { scrubString } from "../scrub.js";
import { NOOP_TRACER, type TraceRecorder } from "../types.js";

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/** Default Nano Banana 3 model (fast, cheap). */
export const DEFAULT_NANO_BANANA_MODEL = "gemini-3.1-flash-image-preview";

/** Higher-quality Nano Banana 3 model override. */
export const NANO_BANANA_PRO_MODEL = "gemini-3-pro-image-preview";

/** REST endpoint base; the model name is appended, then `:generateContent`. */
export const NANO_BANANA_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export const NANO_BANANA_ASPECT_RATIOS = ["1:1", "3:4", "4:3", "9:16", "16:9", "21:9"] as const;
export type NanoBananaAspectRatio = (typeof NANO_BANANA_ASPECT_RATIOS)[number];

export const NANO_BANANA_IMAGE_SIZES = ["512", "1K", "2K"] as const;
export type NanoBananaImageSize = (typeof NANO_BANANA_IMAGE_SIZES)[number];

/**
 * Rough per-image cost estimates (USD) used for the dry-run budget gate. These
 * are conservative planning numbers, not invoiced prices.
 */
const COST_ESTIMATES_USD: Record<"flash" | "pro", Record<NanoBananaImageSize, number>> = {
  flash: { "512": 0.02, "1K": 0.04, "2K": 0.07 },
  pro: { "512": 0.06, "1K": 0.11, "2K": 0.22 },
};

export interface NanoBananaOptions {
  /** Explicit API key override; otherwise GEMINI_API_KEY then GOOGLE_API_KEY. */
  apiKey?: string;
  /** Explicit model override; otherwise GEMINI_IMAGE_MODEL then the default. */
  model?: string;
  /** Injected fetch for unit tests; defaults to the global fetch. */
  fetchImpl?: FetchLike;
  /** TraceRecorder; defaults to the no-op tracer. */
  tracer?: TraceRecorder;
  /** Load `orchestrator/.env` when the key/model are not already set (default true). */
  loadEnv?: boolean;
}

export interface NanoBananaRequest {
  prompt: string;
  aspectRatio?: NanoBananaAspectRatio;
  imageSize?: NanoBananaImageSize;
  /** Optional Stage 0 reference photo, sent as base64 `inlineData` for conditioning. */
  referencePhotoPath?: string;
}

export interface NanoBananaImageResult {
  image: Buffer;
  mimeType: string;
  model: string;
  estimatedCostUsd: number;
}

interface NanoBananaPart {
  text?: string;
  inlineData?: { mimeType?: string; data?: string };
  inline_data?: { mime_type?: string; data?: string };
}

/**
 * Estimate the USD cost of one Nano Banana 3 image call for budget gating.
 *
 * @param model - Gemini image model id.
 * @param imageSize - Requested output size.
 * @returns Conservative estimated cost in USD.
 */
export function estimateNanoBananaCostUsd(
  model: string,
  imageSize: NanoBananaImageSize = "1K",
): number {
  const family = model.includes("pro") ? "pro" : "flash";
  return COST_ESTIMATES_USD[family][imageSize];
}

/**
 * Resolve the Nano Banana 3 model id from options or the environment.
 *
 * @param options - Optional explicit model and env loading toggle.
 * @returns The model id to call.
 */
export function resolveNanoBananaModel(options: NanoBananaOptions = {}): string {
  const explicit = options.model?.trim();
  if (explicit) return explicit;
  if (options.loadEnv !== false && process.env.GEMINI_IMAGE_MODEL === undefined) {
    loadOrchestratorEnv();
  }
  return process.env.GEMINI_IMAGE_MODEL?.trim() || DEFAULT_NANO_BANANA_MODEL;
}

/**
 * Resolve the Gemini API key from options or the environment.
 *
 * @param options - Optional explicit key and env loading toggle.
 * @returns The trimmed key, or an empty string when unset.
 */
export function resolveNanoBananaKey(options: NanoBananaOptions = {}): string {
  const explicit = options.apiKey?.trim();
  if (explicit) return explicit;
  if (
    options.loadEnv !== false &&
    process.env.GEMINI_API_KEY === undefined &&
    process.env.GOOGLE_API_KEY === undefined
  ) {
    loadOrchestratorEnv();
  }
  return process.env.GEMINI_API_KEY?.trim() ?? process.env.GOOGLE_API_KEY?.trim() ?? "";
}

/** Report whether Nano Banana 3 calls can be made. */
export function isNanoBananaAvailable(options: NanoBananaOptions = {}): boolean {
  return resolveNanoBananaKey(options).length > 0;
}

function mimeTypeForPath(photoPath: string): string {
  const ext = extname(photoPath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  throw new Error(
    `Nano Banana reference photo must be .png, .webp, .jpg or .jpeg, got "${photoPath}"`,
  );
}

function extractInlineImage(payload: unknown): { data: string; mimeType: string } | undefined {
  if (typeof payload !== "object" || payload === null) return undefined;
  const candidates = (payload as Record<string, unknown>)["candidates"];
  if (!Array.isArray(candidates)) return undefined;
  const first = candidates[0] as Record<string, unknown> | undefined;
  const content = first?.["content"] as Record<string, unknown> | undefined;
  const parts = content?.["parts"];
  if (!Array.isArray(parts)) return undefined;
  for (const part of parts as NanoBananaPart[]) {
    const inline = part.inlineData ?? part.inline_data;
    if (!inline) continue;
    const data = inline.data;
    if (typeof data !== "string" || data.length === 0) continue;
    const mimeType =
      part.inlineData?.mimeType ?? part.inline_data?.mime_type ?? "image/png";
    return { data, mimeType };
  }
  return undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Generate one image with Nano Banana 3 via the Gemini REST API.
 *
 * Auth uses ONLY the `x-goog-api-key` header (never `?key=` on the URL). When
 * `referencePhotoPath` is supplied the photo is base64-encoded into the
 * `contents[0].parts` as `inlineData` so the model conditions on the real
 * monument craft detail. Errors are scrubbed before they propagate.
 *
 * @param request - Prompt, aspect ratio, image size and optional reference photo.
 * @param options - API key, model, fetch implementation, tracer and env toggle.
 * @returns The decoded image buffer with mimeType, model and estimated cost.
 * @throws When the key is missing, the reference photo is unreadable, or the API fails.
 */
export async function generateNanoBananaImage(
  request: NanoBananaRequest,
  options: NanoBananaOptions = {},
): Promise<NanoBananaImageResult> {
  const prompt = request.prompt.trim();
  if (!prompt) {
    throw new Error("generateNanoBananaImage: prompt must not be empty");
  }
  const apiKey = resolveNanoBananaKey(options);
  if (!apiKey) {
    throw new Error(
      "Nano Banana 3 needs GEMINI_API_KEY (or GOOGLE_API_KEY): set it in orchestrator/.env",
    );
  }
  const model = resolveNanoBananaModel(options);
  const aspectRatio: NanoBananaAspectRatio = request.aspectRatio ?? "1:1";
  const imageSize: NanoBananaImageSize = request.imageSize ?? "1K";
  const estimatedCostUsd = estimateNanoBananaCostUsd(model, imageSize);
  const tracer = options.tracer ?? NOOP_TRACER;
  const fetchImpl = options.fetchImpl ?? fetch;
  const hasReferencePhoto = request.referencePhotoPath !== undefined;

  return tracer.withToolSpan(
    "detail.nano_banana",
    { model, aspectRatio, imageSize, hasReferencePhoto },
    async () => {
      const parts: Record<string, unknown>[] = [{ text: prompt }];
      if (request.referencePhotoPath !== undefined) {
        const referencePath = request.referencePhotoPath;
        if (!existsSync(referencePath)) {
          throw new Error(
            `Nano Banana reference photo not found: ${referencePath}`,
          );
        }
        parts.push({
          inlineData: {
            mimeType: mimeTypeForPath(referencePath),
            data: readFileSync(referencePath).toString("base64"),
          },
        });
      }
      const url = `${NANO_BANANA_API_BASE}/${model}:generateContent`;
      const body = JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          responseModalities: ["IMAGE"],
          imageConfig: { aspectRatio, imageSize },
        },
      });

      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            // The ONLY auth channel: never append ?key= to the URL.
            "x-goog-api-key": apiKey,
          },
          body,
        });
      } catch (error) {
        throw new Error(
          scrubString(`Nano Banana request to ${model} failed: ${errorMessage(error)}`),
        );
      }
      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new Error(
          scrubString(
            `Nano Banana request failed: HTTP ${response.status} for ${model}: ${text.slice(0, 300)}`,
          ),
        );
      }
      const payload = await response.json();
      const inline = extractInlineImage(payload);
      if (inline === undefined) {
        throw new Error(
          `Nano Banana response from ${model} contained no inlineData image part`,
        );
      }
      const result: NanoBananaImageResult = {
        image: Buffer.from(inline.data, "base64"),
        mimeType: inline.mimeType,
        model,
        estimatedCostUsd,
      };
      return {
        result,
        outputText: `generated ${inline.mimeType} (${result.image.length} bytes) via ${model}`,
        isError: false,
      };
    },
  );
}
