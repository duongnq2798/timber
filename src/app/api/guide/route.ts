import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Bilingual } from "@/lib/data/schema";
import {
  encodeGuideMeta,
  GUIDE_META_NONCE_HEADER,
  GUIDE_MODEL_DISPLAY,
  MAX_QUESTION_LENGTH,
  selectFacts,
} from "@/lib/guide";
import { STRINGS } from "@/lib/i18n/strings";
import { getFacts } from "@/server/guide/facts";
import { buildMessages } from "@/server/guide/prompt";
import { createRateLimiter } from "@/server/guide/rateLimit";
import { streamNexus } from "@/server/guide/nexus";
import { fallbackAnswer } from "@/server/guide/fallback";

// Route handlers run on the Node.js runtime by default. The explicit
// `runtime = "nodejs"` segment config is rejected while `cacheComponents` is on.

const GuideRequestSchema = z.object({
  question: z.string().trim().min(1).max(MAX_QUESTION_LENGTH),
  lang: z.enum(["vi", "en"]),
});

const RATE_LIMIT_ERROR: Bilingual = {
  vi: "Quá nhiều câu hỏi. Vui lòng thử lại sau.",
  en: "Too many questions. Please try again later.",
};

function dailyCap(): number {
  const configured = Number(process.env.GUIDE_DAILY_CAP);
  return Number.isFinite(configured) && configured > 0 ? configured : 500;
}

const limiter = createRateLimiter({
  perMinute: 5,
  perDay: 30,
  globalPerDay: dailyCap(),
});

function badInput(): Response {
  return Response.json(
    { error: STRINGS["guide.badInput"] },
    { status: 400 },
  );
}

function fallbackResponse(question: string, lang: "vi" | "en"): Response {
  const { text } = fallbackAnswer(question, lang);
  return new Response(text, {
    status: 200,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "x-guide-source": "fallback",
    },
  });
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  return first !== undefined && first.length > 0 ? first : "local";
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return badInput();
  }

  const parsed = GuideRequestSchema.safeParse(body);
  if (!parsed.success) {
    return badInput();
  }

  const { question: trimmed, lang } = parsed.data;

  const limit = limiter.check(clientIp(request), Date.now());
  if (!limit.ok) {
    return Response.json(
      { error: RATE_LIMIT_ERROR, retryAfterSec: limit.retryAfterSec },
      { status: 429 },
    );
  }

  const apiKey = process.env.NEXUS_API_KEY;
  if (apiKey === undefined || apiKey.length === 0) {
    return fallbackResponse(trimmed, lang);
  }

  // Send only the facts relevant to the question (plus the core facts): a
  // short prompt is the single biggest lever on time-to-first-token.
  const messages = buildMessages(trimmed, lang, selectFacts(trimmed, getFacts()));

  let iterator: AsyncIterator<string>;
  let first: IteratorResult<string>;
  // Time from the Nexus request to the first token: the latency users feel.
  const startedAt = Date.now();
  try {
    iterator = streamNexus(messages, { apiKey })[Symbol.asyncIterator]();
    first = await iterator.next();
  } catch {
    return fallbackResponse(trimmed, lang);
  }

  if (first.done) {
    return fallbackResponse(trimmed, lang);
  }

  // The first token is already in hand (that also lets us fall back on an
  // early failure). Forward it, then stream every later token as it arrives
  // and finish with a metadata record carrying both timings. The record is
  // framed with a per-request nonce so model output cannot forge it.
  const firstTokenMs = Math.max(0, Date.now() - startedAt);
  const nonce = randomUUID();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(first.value));
    },
    async pull(controller) {
      try {
        const next = await iterator.next();
        if (next.done) {
          const totalMs = Math.max(0, Date.now() - startedAt);
          controller.enqueue(
            encoder.encode(
              encodeGuideMeta({ firstTokenMs, totalMs }, nonce),
            ),
          );
          controller.close();
        } else {
          controller.enqueue(encoder.encode(next.value));
        }
      } catch {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "x-guide-source": "nexus",
      // A fixed, display-safe name: never an internal id or a key.
      "x-guide-model": GUIDE_MODEL_DISPLAY,
      // Time to first token, and the nonce that frames the stream trailer.
      "x-guide-latency-ms": String(firstTokenMs),
      [GUIDE_META_NONCE_HEADER]: nonce,
    },
  });
}
