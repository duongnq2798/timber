import { beforeEach, describe, expect, it, vi } from "vitest";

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

describe("guide latency headers", () => {
  it("reports latency and a display-safe model on a Nexus answer", async () => {
    const { POST } = await loadRoute();
    streamNexus.mockImplementation(async function* () {
      yield "Năm 1049 [F01].";
    });

    const response = await POST(
      makeRequest({ question: "Chùa xây năm nào?", lang: "vi" }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("x-guide-source")).toBe("nexus");

    const latency = response.headers.get("x-guide-latency-ms");
    expect(latency).not.toBeNull();
    expect(Number.isFinite(Number(latency))).toBe(true);
    expect(Number(latency)).toBeGreaterThanOrEqual(0);

    const model = response.headers.get("x-guide-model");
    expect(model).toBe("Fireworks Nexus");
    expect(model).not.toContain("test-key");
  });

  it("omits the latency headers when the fallback answers", async () => {
    const { POST } = await loadRoute();
    delete process.env.NEXUS_API_KEY;

    const response = await POST(
      makeRequest({ question: "Chùa xây năm nào?", lang: "vi" }),
    );

    expect(response.headers.get("x-guide-source")).toBe("fallback");
    expect(response.headers.get("x-guide-latency-ms")).toBeNull();
    expect(response.headers.get("x-guide-model")).toBeNull();
  });
});
