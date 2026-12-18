import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TINYFISH_DEEP_RESEARCH_ESTIMATED_COST_USD,
  TINYFISH_UNAVAILABLE_REASON,
  isTinyFishAvailable,
  resolveTinyFishKey,
  tinyFetch,
  tinyResearchDeep,
  tinySearch,
} from "../src/research/tinyfish";

const ORIGINAL_KEY = process.env.TINYFISH_API_KEY;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function mockFetch(body: unknown, status = 200) {
  return vi.fn(async (_input: string | URL | Request, _init?: RequestInit) =>
    jsonResponse(body, status),
  );
}

beforeEach(() => {
  delete process.env.TINYFISH_API_KEY;
});

afterEach(() => {
  if (ORIGINAL_KEY === undefined) {
    delete process.env.TINYFISH_API_KEY;
  } else {
    process.env.TINYFISH_API_KEY = ORIGINAL_KEY;
  }
});

describe("TinyFish key resolution", () => {
  it("prefers an explicit key over the environment", () => {
    process.env.TINYFISH_API_KEY = "env-key";
    expect(resolveTinyFishKey({ apiKey: "  explicit-key  " })).toBe("explicit-key");
  });

  it("reads TINYFISH_API_KEY from the environment", () => {
    process.env.TINYFISH_API_KEY = " env-key ";
    expect(resolveTinyFishKey()).toBe("env-key");
    expect(isTinyFishAvailable()).toBe(true);
  });

  it("reports unavailable when no key is configured", () => {
    expect(resolveTinyFishKey()).toBe("");
    expect(isTinyFishAvailable()).toBe(false);
  });
});

describe("tinySearch", () => {
  it("returns a graceful fallback without a key and never calls fetch", async () => {
    const fetchImpl = mockFetch({ results: [] });
    const outcome = await tinySearch("chùa một cột", { fetchImpl });
    expect(outcome).toEqual({ available: false, reason: TINYFISH_UNAVAILABLE_REASON });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("posts the query with a bearer token and parses results", async () => {
    const fetchImpl = mockFetch({
      results: [
        { url: "https://example.vn/a", title: "A", snippet: "Snippet A" },
        { url: "https://example.vn/b", title: "B", content: "Content B" },
        { title: "missing url" },
      ],
    });
    const outcome = await tinySearch("chùa một cột", {
      apiKey: "tf_test_key_123456",
      fetchImpl,
      limit: 3,
    });
    expect(outcome).toEqual({
      available: true,
      results: [
        { url: "https://example.vn/a", title: "A", snippet: "Snippet A" },
        { url: "https://example.vn/b", title: "B", snippet: "Content B" },
      ],
    });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://api.tinyfish.ai/v1/search");
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>)["Authorization"]).toBe(
      "Bearer tf_test_key_123456",
    );
    expect(JSON.parse(String(init?.body))).toEqual({ query: "chùa một cột", limit: 3 });
  });

  it("accepts a nested data.results envelope", async () => {
    const fetchImpl = mockFetch({ data: { results: [{ url: "https://a.vn", title: "A" }] } });
    const outcome = await tinySearch("query", { apiKey: "tf_test_key_123456", fetchImpl });
    expect(outcome).toEqual({
      available: true,
      results: [{ url: "https://a.vn", title: "A", snippet: "" }],
    });
  });

  it("rejects a blank query", async () => {
    await expect(tinySearch("   ", { apiKey: "tf_test_key_123456" })).rejects.toThrow(
      /query must not be empty/,
    );
  });

  it("throws with the HTTP status on failure", async () => {
    const fetchImpl = mockFetch({ error: "rate limited" }, 429);
    await expect(
      tinySearch("query", { apiKey: "tf_test_key_123456", fetchImpl }),
    ).rejects.toThrow(/HTTP 429 on \/search/);
  });
});

describe("tinyFetch", () => {
  it("returns unavailable without a key", async () => {
    const fetchImpl = mockFetch({ markdown: "# Hi" });
    const outcome = await tinyFetch("https://example.vn", { fetchImpl });
    expect(outcome).toEqual({ available: false, reason: TINYFISH_UNAVAILABLE_REASON });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns clean markdown for a page", async () => {
    const fetchImpl = mockFetch({ data: { markdown: "# Chùa Một Cột\n\nNội dung" } });
    const outcome = await tinyFetch("https://example.vn/page", {
      apiKey: "tf_test_key_123456",
      fetchImpl,
    });
    expect(outcome).toEqual({
      available: true,
      url: "https://example.vn/page",
      markdown: "# Chùa Một Cột\n\nNội dung",
      text: "# Chùa Một Cột\n\nNội dung",
    });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://api.tinyfish.ai/v1/fetch");
    expect(JSON.parse(String(init?.body))).toEqual({
      url: "https://example.vn/page",
      format: "markdown",
    });
  });

  it("rejects non-http URLs before touching the network", async () => {
    const fetchImpl = mockFetch({});
    await expect(
      tinyFetch("file:///etc/passwd", { apiKey: "tf_test_key_123456", fetchImpl }),
    ).rejects.toThrow(/url must be http/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("tinyResearchDeep escalation guard", () => {
  it("blocks when approveDeepResearch is false without calling fetch", async () => {
    const fetchImpl = mockFetch({ report: "should never happen" });
    const outcome = await tinyResearchDeep("goal", {
      apiKey: "tf_test_key_123456",
      fetchImpl,
      approveDeepResearch: false,
      escalationReason: "missing critical dimensions",
    });
    expect(outcome.status).toBe("awaiting_approval");
    expect(outcome).toMatchObject({ estimatedCostUsd: TINYFISH_DEEP_RESEARCH_ESTIMATED_COST_USD });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("blocks when escalationReason is missing or blank", async () => {
    const fetchImpl = mockFetch({});
    const missing = await tinyResearchDeep("goal", {
      apiKey: "tf_test_key_123456",
      fetchImpl,
      approveDeepResearch: true,
    });
    const blank = await tinyResearchDeep("goal", {
      apiKey: "tf_test_key_123456",
      fetchImpl,
      approveDeepResearch: true,
      escalationReason: "   ",
    });
    expect(missing.status).toBe("awaiting_approval");
    expect(blank.status).toBe("awaiting_approval");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("blocks when the estimated cost exceeds the remaining budget", async () => {
    const fetchImpl = mockFetch({});
    const outcome = await tinyResearchDeep("goal", {
      apiKey: "tf_test_key_123456",
      fetchImpl,
      approveDeepResearch: true,
      escalationReason: "missing roof dimensions",
      maxCostUsd: 0.5,
    });
    expect(outcome.status).toBe("awaiting_approval");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns unavailable when approved but no key is set", async () => {
    const fetchImpl = mockFetch({});
    const outcome = await tinyResearchDeep("goal", {
      fetchImpl,
      approveDeepResearch: true,
      escalationReason: "missing roof dimensions",
    });
    expect(outcome).toEqual({ status: "unavailable", reason: TINYFISH_UNAVAILABLE_REASON });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("runs the deep research call only when fully approved", async () => {
    const fetchImpl = mockFetch({
      reportMarkdown: "## Deep report",
      costUsd: 2.1,
    });
    const outcome = await tinyResearchDeep("Chùa Một Cột dimensions", {
      apiKey: "tf_test_key_123456",
      fetchImpl,
      approveDeepResearch: true,
      escalationReason: "Tier 1 sources lack roof dimensions",
      maxCostUsd: 2.5,
    });
    expect(outcome).toEqual({
      status: "completed",
      reportMarkdown: "## Deep report",
      costUsd: 2.1,
    });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://api.tinyfish.ai/v1/research/deep");
    expect(JSON.parse(String(init?.body))).toEqual({
      goal: "Chùa Một Cột dimensions",
      escalationReason: "Tier 1 sources lack roof dimensions",
    });
  });

  it("defaults costUsd to the estimate when the response omits it", async () => {
    const fetchImpl = mockFetch({ report: "report" });
    const outcome = await tinyResearchDeep("goal", {
      apiKey: "tf_test_key_123456",
      fetchImpl,
      approveDeepResearch: true,
      escalationReason: "reason",
    });
    expect(outcome).toEqual({
      status: "completed",
      reportMarkdown: "report",
      costUsd: TINYFISH_DEEP_RESEARCH_ESTIMATED_COST_USD,
    });
  });

  it("rejects an empty goal", async () => {
    await expect(
      tinyResearchDeep("  ", { approveDeepResearch: true, escalationReason: "reason" }),
    ).rejects.toThrow(/goal must not be empty/);
  });
});
