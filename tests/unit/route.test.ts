import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseGuideStream } from "@/lib/guide";

const { streamNexus } = vi.hoisted(() => ({ streamNexus: vi.fn() }));

vi.mock("@/server/guide/nexus", () => ({ streamNexus }));

type GuideRoute = typeof import("@/app/api/guide/route");

async function loadRoute(): Promise<GuideRoute> {
  vi.resetModules();
  return import("@/app/api/guide/route");
}

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/guide", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  streamNexus.mockReset();
  delete process.env.NEXUS_API_KEY;
  delete process.env.GUIDE_DAILY_CAP;
});

describe("POST /api/guide", () => {
  it("rejects bad input with a bilingual 400", async () => {
    const { POST } = await loadRoute();

    const cases: unknown[] = [
      { question: "", lang: "vi" },
      { question: "   ", lang: "vi" },
      { question: "a".repeat(501), lang: "vi" },
      { question: 123, lang: "vi" },
      { question: "Hello", lang: "fr" },
    ];

    for (const body of cases) {
      const response = await POST(makeRequest(body));
      expect(response.status).toBe(400);
      const json = (await response.json()) as {
        error: { vi: string; en: string };
      };
      expect(json.error.vi.length).toBeGreaterThan(0);
      expect(json.error.en.length).toBeGreaterThan(0);
    }
  });

  it("serves the canned fallback when no key is configured", async () => {
    const { POST } = await loadRoute();

    const response = await POST(
      makeRequest({ question: "Chùa được xây năm nào?", lang: "vi" }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("x-guide-source")).toBe("fallback");
    expect((await response.text()).trim().length).toBeGreaterThan(0);
  });

  it.each([429, 402, "timeout"] as const)(
    "serves the fallback when Nexus fails with %s",
    async (failure) => {
      const { POST } = await loadRoute();
      process.env.NEXUS_API_KEY = "test-key";
      streamNexus.mockImplementation(async function* () {
        const error = new Error(`nexus failure: ${failure}`) as Error & {
          status?: number;
        };
        if (typeof failure === "number") error.status = failure;
        throw error;
      });

      const response = await POST(
        makeRequest({ question: "Chùa được xây năm nào?", lang: "vi" }),
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("x-guide-source")).toBe("fallback");
      expect((await response.text()).trim().length).toBeGreaterThan(0);
    },
  );

  it("streams Nexus chunks and labels the source", async () => {
    const { POST } = await loadRoute();
    process.env.NEXUS_API_KEY = "test-key";
    streamNexus.mockImplementation(async function* () {
      yield "Năm ";
      yield "1049 [F01].";
    });

    const response = await POST(
      makeRequest({ question: "Chùa được xây năm nào?", lang: "vi" }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("x-guide-source")).toBe("nexus");
    // The body is the answer plus a trailing timing record.
    expect(
      parseGuideStream(
        await response.text(),
        response.headers.get("x-guide-meta-nonce"),
      ).text,
    ).toBe("Năm 1049 [F01].");
  });

  it("returns a bilingual 429 with retryAfterSec after the minute cap", async () => {
    const { POST } = await loadRoute();

    for (let i = 0; i < 5; i += 1) {
      const response = await POST(
        makeRequest({ question: "Chùa được xây năm nào?", lang: "vi" }),
      );
      expect(response.status).toBe(200);
    }

    const response = await POST(
      makeRequest({ question: "Chùa được xây năm nào?", lang: "vi" }),
    );
    expect(response.status).toBe(429);
    const json = (await response.json()) as {
      error: { vi: string; en: string };
      retryAfterSec: number;
    };
    expect(json.error.vi.length).toBeGreaterThan(0);
    expect(json.error.en.length).toBeGreaterThan(0);
    expect(json.retryAfterSec).toBeGreaterThan(0);
  });
});
