import { beforeEach, describe, expect, it, vi } from "vitest";
import { GUIDE_META_NONCE_HEADER, parseGuideStream } from "@/lib/guide";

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
  it("streams the answer, returns latency and a nonce, and ends with timings", async () => {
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

    // Finding 3: first-token latency is also a header.
    const latency = response.headers.get("x-guide-latency-ms");
    expect(latency).not.toBeNull();
    expect(Number.isFinite(Number(latency))).toBe(true);
    expect(Number(latency)).toBeGreaterThanOrEqual(0);

    const model = response.headers.get("x-guide-model");
    expect(model).toBe("Fireworks Nexus");
    expect(model).not.toContain("test-key");

    const nonce = response.headers.get(GUIDE_META_NONCE_HEADER);
    expect(nonce).not.toBeNull();
    expect((nonce ?? "").length).toBeGreaterThan(0);

    const parsed = parseGuideStream(await response.text(), nonce);
    expect(parsed.text).toBe("Năm 1049 [F01].");
    expect(parsed.timings.firstTokenMs).not.toBeNull();
    expect(parsed.timings.totalMs).not.toBeNull();
    expect(parsed.timings.totalMs!).toBeGreaterThanOrEqual(
      parsed.timings.firstTokenMs!,
    );
  });

  it("serves the plain fallback with no model, nonce or latency", async () => {
    const { POST } = await loadRoute();
    delete process.env.NEXUS_API_KEY;

    const response = await POST(
      makeRequest({ question: "Chùa xây năm nào?", lang: "vi" }),
    );

    expect(response.headers.get("x-guide-source")).toBe("fallback");
    expect(response.headers.get("x-guide-model")).toBeNull();
    expect(response.headers.get("x-guide-latency-ms")).toBeNull();
    expect(response.headers.get(GUIDE_META_NONCE_HEADER)).toBeNull();

    const parsed = parseGuideStream(await response.text(), null);
    expect(parsed.timings.totalMs).toBeNull();
    expect(parsed.text.trim().length).toBeGreaterThan(0);
  });
});
