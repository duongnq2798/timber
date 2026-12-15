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
  process.env.NEXUS_API_KEY = "test-key";
  delete process.env.GUIDE_DAILY_CAP;
});

describe("guide streaming metadata", () => {
  it("streams the answer and ends with first-token and total timings", async () => {
    const { POST } = await loadRoute();
    streamNexus.mockImplementation(async function* () {
      yield "Năm ";
      yield "1049 [F01].";
    });

    const response = await POST(
      makeRequest({ question: "Chùa xây năm nào?", lang: "vi" }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("x-guide-source")).toBe("nexus");
    // Latency is no longer a header; it travels in the stream trailer.
    expect(response.headers.get("x-guide-latency-ms")).toBeNull();

    const model = response.headers.get("x-guide-model");
    expect(model).toBe("Fireworks Nexus");
    expect(model).not.toContain("test-key");

    const parsed = parseGuideStream(await response.text());
    expect(parsed.text).toBe("Năm 1049 [F01].");
    expect(parsed.timings.firstTokenMs).not.toBeNull();
    expect(parsed.timings.totalMs).not.toBeNull();
    expect(parsed.timings.totalMs!).toBeGreaterThanOrEqual(
      parsed.timings.firstTokenMs!,
    );
  });

  it("serves the plain fallback with no model or metadata", async () => {
    const { POST } = await loadRoute();
    delete process.env.NEXUS_API_KEY;

    const response = await POST(
      makeRequest({ question: "Chùa xây năm nào?", lang: "vi" }),
    );

    expect(response.headers.get("x-guide-source")).toBe("fallback");
    expect(response.headers.get("x-guide-model")).toBeNull();

    const parsed = parseGuideStream(await response.text());
    expect(parsed.timings.totalMs).toBeNull();
    expect(parsed.text.trim().length).toBeGreaterThan(0);
  });
});
