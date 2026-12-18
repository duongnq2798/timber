/**
 * VLM review of downloaded reference photos: names each photo's camera angle and drops
 * photos that do not show the monument.
 *
 * Commons titles and descriptions rarely name an angle ("Constellation of Literature
 * pavilion - Temple of Literature, Hanoi - DSC04553"), so keyword classification put every
 * live photo in `context` and gate G4 (>= 2 angles) could never pass on real data.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { NOOP_TRACER, type TraceRecorder } from "../types.js";
import {
  ANTHROPIC_VERSION,
  NEXUS_MESSAGES_URL,
  NEXUS_MODEL,
  completeJsonWithRetry,
  parseLlmJson,
  resolveFireworksApiKey,
} from "./planner.js";
import { PHOTO_ANGLES, PhotoAngleSchema, type PhotoProof, type ResearchLlmClient } from "./types.js";

/**
 * Angle review needs a one-line JSON answer, so thinking is disabled by default: a
 * reasoning model behind Nexus `auto` can spend the whole budget thinking.
 */
const REVIEW_MAX_TOKENS = 4096;

/** One image attached to a vision request. */
export interface VisionImage {
  mediaType: string;
  base64: string;
}

/** Vision boundary: a prompt plus one image in, model text out. */
export interface VisionClient {
  describe(
    prompt: string,
    image: VisionImage,
    options?: { maxTokens?: number; disableThinking?: boolean },
  ): Promise<string>;
}

export const PhotoReviewSchema = z.object({
  depictsMonument: z.boolean(),
  angle: PhotoAngleSchema,
  reason: z.string(),
});

export type PhotoReview = z.infer<typeof PhotoReviewSchema>;

/** A reviewed photo, or the reason it was dropped. */
export interface PhotoReviewOutcome {
  kept: PhotoProof[];
  dropped: Array<{ photo: PhotoProof; reason: string }>;
  warnings: string[];
}

/**
 * Build the angle-review prompt for one photo.
 *
 * @param nameVi - Vietnamese monument name.
 * @param nameEn - English monument name.
 * @returns Prompt asking for strict JSON.
 */
export function buildPhotoReviewPrompt(nameVi: string, nameEn: string): string {
  return [
    `This photo should show the monument "${nameVi}" (${nameEn}).`,
    "Reply with one JSON object only, no prose:",
    '{ "depictsMonument": boolean, "angle": one of ' +
      PHOTO_ANGLES.map((angle) => `"${angle}"`).join(", ") +
      ', "reason": short string }',
    "depictsMonument is false when the monument is absent, hidden, or only a tiny part of a",
    "different subject (a painting, a map, another building).",
    "angle: hero_3_4 = whole building seen diagonally; front_elevation = whole building seen",
    "straight on; roof_detail = roof, eaves or ridge ornaments fill the frame;",
    "material_closeup = close view of pillars, carvings, bricks, wood or windows;",
    "context = the building small within its courtyard, garden or street.",
  ].join("\n");
}

/**
 * Create a vision client on Fireworks Nexus (`auto`, Anthropic messages format).
 *
 * @param fetchImpl - Fetch override for tests.
 * @returns A {@link VisionClient}.
 */
export function createFireworksVisionClient(fetchImpl: typeof fetch = fetch): VisionClient {
  const apiKey = resolveFireworksApiKey();
  return {
    async describe(prompt, image, options = {}) {
      const response = await fetchImpl(NEXUS_MESSAGES_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": apiKey,
          authorization: `Bearer ${apiKey}`,
          "anthropic-version": ANTHROPIC_VERSION,
        },
        body: JSON.stringify({
          model: NEXUS_MODEL,
          max_tokens: options.maxTokens ?? REVIEW_MAX_TOKENS,
          temperature: 0,
          ...(options.disableThinking === false ? {} : { thinking: { type: "disabled" } }),
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "image",
                  source: { type: "base64", media_type: image.mediaType, data: image.base64 },
                },
                { type: "text", text: prompt },
              ],
            },
          ],
        }),
      });
      if (!response.ok) {
        throw new Error(`Fireworks Nexus vision request failed with HTTP ${response.status}`);
      }
      const body = (await response.json()) as {
        stop_reason?: string;
        content?: Array<{ type?: string; text?: string }>;
      };
      const text = (body.content ?? [])
        .filter((block) => block.type === "text")
        .map((block) => block.text ?? "")
        .join("")
        .trim();
      if (!text) {
        throw new Error(
          `Fireworks Nexus vision reply had no text (stop_reason=${body.stop_reason ?? "unknown"})`,
        );
      }
      return text;
    },
  };
}

function parseReview(text: string): PhotoReview {
  return PhotoReviewSchema.parse(parseLlmJson(text));
}

/**
 * Adapt a vision client to the text-only LLM boundary so JSON repair retries reuse
 * {@link completeJsonWithRetry}: the image is attached to every attempt.
 */
function imageBoundClient(vision: VisionClient, image: VisionImage): ResearchLlmClient {
  return {
    async complete(request) {
      const prompt = request.messages.map((message) => `${message.role}: ${message.content}`);
      return {
        text: await vision.describe(prompt.join("\n\n"), image, {
          ...(request.maxTokens === undefined ? {} : { maxTokens: request.maxTokens }),
          ...(request.disableThinking === undefined
            ? {}
            : { disableThinking: request.disableThinking }),
        }),
      };
    },
  };
}

/**
 * Review every photo with the VLM: set its angle and drop photos without the monument.
 * A photo whose review fails keeps its keyword angle and is reported as a warning.
 *
 * @param photos - Downloaded photos with repo-relative `localPath`.
 * @param options - Repo root, names, vision client and tracer.
 * @returns Kept photos (with VLM angles), dropped photos and warnings.
 */
export async function reviewPhotos(
  photos: readonly PhotoProof[],
  options: {
    repoRoot: string;
    nameVi: string;
    nameEn: string;
    vision: VisionClient;
    tracer?: TraceRecorder;
  },
): Promise<PhotoReviewOutcome> {
  const tracer = options.tracer ?? NOOP_TRACER;
  const prompt = buildPhotoReviewPrompt(options.nameVi, options.nameEn);
  const outcome: PhotoReviewOutcome = { kept: [], dropped: [], warnings: [] };
  for (const photo of photos) {
    try {
      const bytes = await readFile(path.resolve(options.repoRoot, photo.localPath));
      const image = { mediaType: photo.mimeType, base64: bytes.toString("base64") };
      const review = await tracer.withToolSpan(
        "research.photo_review",
        { photoId: photo.id },
        async () => {
          const result = await completeJsonWithRetry(
            imageBoundClient(options.vision, image),
            { messages: [{ role: "user", content: prompt }] },
            parseReview,
          );
          return { result, outputText: `${result.angle} depicts=${result.depictsMonument}` };
        },
      );
      if (review.depictsMonument) {
        outcome.kept.push({ ...photo, angle: review.angle });
      } else {
        outcome.dropped.push({ photo, reason: review.reason });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      outcome.warnings.push(`Photo review failed (${photo.id}), keyword angle kept: ${message}`);
      outcome.kept.push(photo);
    }
  }
  return outcome;
}
