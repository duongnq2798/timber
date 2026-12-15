import type { Bilingual } from "@/lib/data/schema";
import { STRINGS } from "@/lib/i18n/strings";
import { getFacts } from "@/server/guide/facts";
import { buildMessages } from "@/server/guide/prompt";
import { createRateLimiter } from "@/server/guide/rateLimit";
import { streamNexus } from "@/server/guide/nexus";
import { fallbackAnswer } from "@/server/guide/fallback";

// Route handlers run on the Node.js runtime by default. The explicit
// `runtime = "nodejs"` segment config is rejected while `cacheComponents` is on.

const MAX_QUESTION_LENGTH = 500;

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

  const question = (body as { question?: unknown } | null)?.question;
  const lang = (body as { lang?: unknown } | null)?.lang;

  if (
    typeof question !== "string" ||
    question.trim().length === 0 ||
    question.trim().length > MAX_QUESTION_LENGTH ||
    (lang !== "vi" && lang !== "en")
  ) {
    return badInput();
  }

  const limit = limiter.check(clientIp(request), Date.now());
  if (!limit.ok) {
    return Response.json(
      { error: RATE_LIMIT_ERROR, retryAfterSec: limit.retryAfterSec },
      { status: 429 },
    );
  }

  const trimmed = question.trim();
  const apiKey = process.env.NEXUS_API_KEY;
  if (apiKey === undefined || apiKey.length === 0) {
    return fallbackResponse(trimmed, lang);
  }

  const messages = buildMessages(trimmed, lang, getFacts());

  let iterator: AsyncIterator<string>;
  let first: IteratorResult<string>;
  try {
    iterator = streamNexus(messages, { apiKey })[Symbol.asyncIterator]();
    first = await iterator.next();
  } catch {
    return fallbackResponse(trimmed, lang);
  }

  if (first.done) {
    return fallbackResponse(trimmed, lang);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(first.value));
    },
    async pull(controller) {
      try {
        const next = await iterator.next();
        if (next.done) {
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
    },
  });
}
