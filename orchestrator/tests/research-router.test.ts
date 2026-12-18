import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpanAttributes, TraceRecorder } from "../src/types";
import type { FetchedSourceProof } from "../src/research/types";
import { runTieredDiscovery } from "../src/research/router";

const ORIGINAL_KEY = process.env.TINYFISH_API_KEY;

interface MockConfig {
  viHits?: Array<{ title: string; snippet?: string; pageid?: number }>;
  enHits?: Array<{ title: string; snippet?: string; pageid?: number }>;
  extract?: string;
  externalLinks?: string[];
  externalStatus?: Record<string, number>;
  commonsImages?: Array<{ pageId: number; title: string; url: string; width: number; license: string }>;
  tinyResults?: Array<{ url: string; title: string; snippet: string }>;
  tinyMarkdown?: string;
  deepReport?: string;
  deepCostUsd?: number;
  failViSearch?: boolean;
}

interface RecordedRequest {
  url: string;
  method: string;
  body?: string;
}

interface Harness {
  fetchImpl: ReturnType<typeof vi.fn>;
  requests: RecordedRequest[];
  spans: string[];
  metrics: SpanAttributes[];
  tracer: TraceRecorder;
}

let snapshotDir: string;
let photoDir: string;

beforeEach(() => {
  snapshotDir = mkdtempSync(join(tmpdir(), "timber-router-snap-"));
  photoDir = mkdtempSync(join(tmpdir(), "timber-router-photos-"));
  delete process.env.TINYFISH_API_KEY;
});

afterEach(() => {
  rmSync(snapshotDir, { recursive: true, force: true });
  rmSync(photoDir, { recursive: true, force: true });
  if (ORIGINAL_KEY === undefined) {
    delete process.env.TINYFISH_API_KEY;
  } else {
    process.env.TINYFISH_API_KEY = ORIGINAL_KEY;
  }
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function htmlResponse(html: string, status = 200): Response {
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

function articleHtml(title: string, body: string): string {
  return [
    "<!doctype html><html><head>",
    `<title>${title}</title>`,
    "<style>.hidden{display:none}</style>",
    "</head><body>",
    "<nav>NAV_MENU_NOISE</nav>",
    `<article><h1>${title}</h1><p>${body}</p></article>`,
    "<script>const TRACKER_NOISE = 1;</script>",
    "<footer>FOOTER_NOISE</footer>",
    "<svg><text>SVG_NOISE</text></svg>",
    "</body></html>",
  ].join("");
}

function createHarness(config: MockConfig): Harness {
  const requests: RecordedRequest[] = [];
  const spans: string[] = [];
  const metrics: SpanAttributes[] = [];
  const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? init.body : undefined;
    requests.push({ url, method, ...(body !== undefined ? { body } : {}) });
    const parsed = new URL(url);

    if (parsed.hostname === "vi.wikipedia.org" || parsed.hostname === "en.wikipedia.org") {
      const isVi = parsed.hostname.startsWith("vi");
      if (parsed.pathname === "/w/api.php" && parsed.searchParams.get("list") === "search") {
        if (isVi && config.failViSearch) return new Response("err", { status: 500 });
        const hits = isVi ? (config.viHits ?? []) : (config.enHits ?? []);
        return jsonResponse({ query: { search: hits } });
      }
      if (parsed.pathname === "/w/api.php") {
        const title = parsed.searchParams.get("titles") ?? "";
        const fullurl = `https://${parsed.hostname}/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
        const extlinks = (config.externalLinks ?? []).map((link) => ({ "*": link }));
        return jsonResponse({
          query: {
            pages: {
              "1": {
                pageid: 1,
                title,
                fullurl,
                extract: config.extract ?? "Chùa Một Cột là ngôi chùa gỗ.",
                extlinks,
              },
            },
          },
        });
      }
      const title = decodeURIComponent(parsed.pathname.replace("/wiki/", "")).replace(/_/g, " ");
      return htmlResponse(articleHtml(title, config.extract ?? "Chùa Một Cột là ngôi chùa gỗ."));
    }

    if (parsed.hostname === "commons.wikimedia.org") {
      const pages: Record<string, unknown> = {};
      for (const image of config.commonsImages ?? []) {
        pages[String(image.pageId)] = {
          pageid: image.pageId,
          title: `File:${image.title}`,
          imageinfo: [
            {
              url: image.url,
              thumburl: image.url,
              width: image.width,
              height: 1200,
              mime: "image/jpeg",
              extmetadata: {
                LicenseShortName: { value: image.license },
                Artist: { value: "Photographer" },
                ImageDescription: { value: "front facade" },
              },
            },
          ],
        };
      }
      return jsonResponse({ query: { pages } });
    }

    if (parsed.hostname === "upload.wikimedia.org") {
      const bytes = new TextEncoder().encode(`img:${parsed.pathname}`);
      return new Response(bytes, { status: 200, headers: { "content-type": "image/jpeg" } });
    }

    if (parsed.hostname === "api.tinyfish.ai") {
      if (parsed.pathname === "/v1/search") {
        return jsonResponse({ results: config.tinyResults ?? [] });
      }
      if (parsed.pathname === "/v1/fetch") {
        return jsonResponse({ markdown: config.tinyMarkdown ?? "# TinyFetch page" });
      }
      if (parsed.pathname === "/v1/research/deep") {
        return jsonResponse({
          reportMarkdown: config.deepReport ?? "## Deep report",
          ...(config.deepCostUsd !== undefined ? { costUsd: config.deepCostUsd } : {}),
        });
      }
    }

    const externalStatus = config.externalStatus?.[url] ?? 200;
    if (externalStatus !== 200) {
      return new Response("not found", { status: externalStatus });
    }
    if (parsed.hostname.endsWith("example.vn")) {
      return htmlResponse(articleHtml(`External ${parsed.hostname}`, "External source body"));
    }
    return new Response("not found", { status: 404 });
  });

  const tracer: TraceRecorder = {
    async withRunSpan(_meta, fn) {
      return fn();
    },
    async withStageSpan(_stage, _attrs, fn) {
      return fn();
    },
    async withToolSpan(toolName, _input, fn) {
      spans.push(toolName);
      const outcome = await fn();
      return outcome.result;
    },
    recordMetrics(attrs) {
      metrics.push(attrs);
    },
    captureError() {},
    async flush() {
      return true;
    },
  };
  return { fetchImpl, requests, spans, metrics, tracer };
}

function baseOptions(harness: Harness) {
  return {
    runId: "run-test-1",
    monument: "chua-mot-cot",
    queries: ["Chùa Một Cột"],
    snapshotDir,
    photoDir,
    fetchImpl: harness.fetchImpl as never,
    tracer: harness.tracer,
  };
}

function cachedSource(): FetchedSourceProof {
  return {
    id: "cached-1",
    url: "https://cached.example.vn/source",
    canonicalUrl: "https://cached.example.vn/source",
    title: "Cached source",
    publisher: "cached.example.vn",
    lang: "vi",
    authorityTier: "A",
    httpStatus: 200,
    fetchedAt: "2026-01-01T00:00:00.000Z",
    sha256: "a".repeat(64),
    byteLength: 100,
    tokenEstimate: 25,
    snapshotPath: join(snapshotDir, "cached-1.txt"),
    discoveryTier: 0,
    discoveryProvider: "cache",
  };
}

describe("runTieredDiscovery — fast mode", () => {
  it("runs Tier 0 + Tier 1 only, archives clean snapshots and photos, never calls TinyFish", async () => {
    const harness = createHarness({
      viHits: [{ title: "Chùa Một Cột" }],
      enHits: [{ title: "One Pillar Pagoda" }],
      extract: "Chùa Một Cột được xây năm 1049.",
      externalLinks: [
        "https://doc.example.vn/reference",
        "https://missing.example.vn/gone",
        "https://vi.wikipedia.org/wiki/Chùa_Một_Cột",
      ],
      externalStatus: { "https://missing.example.vn/gone": 404 },
      commonsImages: [
        {
          pageId: 1,
          title: "ChuaMotCot_front_facade.jpg",
          url: "https://upload.wikimedia.org/front.jpg",
          width: 1600,
          license: "CC BY-SA 4.0",
        },
        {
          pageId: 2,
          title: "ChuaMotCot_roof_detail.jpg",
          url: "https://upload.wikimedia.org/roof.jpg",
          width: 2048,
          license: "CC0",
        },
      ],
    });

    const result = await runTieredDiscovery({
      ...baseOptions(harness),
      mode: "fast",
      cachedSources: [cachedSource()],
      tinyfish: { apiKey: "tf_test_key_123456" },
      budget: { minPhotos: 2 },
    });

    expect(harness.requests.some((r) => r.url.includes("api.tinyfish.ai"))).toBe(false);
    expect(result.sources[0]?.id).toBe("cached-1");
    const wikiSource = result.sources.find((s) => s.discoveryProvider === "wikipedia_vi");
    expect(wikiSource?.title).toBe("Chùa Một Cột");
    expect(wikiSource?.discoveryTier).toBe(1);
    expect(wikiSource?.httpStatus).toBe(200);
    expect(wikiSource?.authorityTier).toBe("B");
    const extSource = result.sources.find((s) => s.discoveryProvider === "wikipedia_extlinks");
    expect(extSource?.url).toBe("https://doc.example.vn/reference");
    expect(harness.requests.some((r) => r.url.includes("missing.example.vn"))).toBe(true);
    expect(result.warnings.some((w) => w.includes("HTTP 404"))).toBe(true);
    expect(harness.requests.some((r) => r.url.includes("vi.wikipedia.org/wiki/Ch"))).toBe(true);

    expect(wikiSource).toBeDefined();
    const snapshotText = readFileSync(wikiSource?.snapshotPath ?? "", "utf8");
    expect(snapshotText).toContain("Chùa Một Cột được xây năm 1049.");
    expect(snapshotText).not.toContain("TRACKER_NOISE");
    expect(snapshotText).not.toContain("NAV_MENU_NOISE");
    expect(snapshotText).not.toContain("FOOTER_NOISE");
    expect(snapshotText).not.toContain("SVG_NOISE");
    expect(snapshotText).not.toContain("display:none");
    const expectedSha = createHash("sha256").update(snapshotText, "utf8").digest("hex");
    expect(wikiSource?.sha256).toBe(expectedSha);
    expect(wikiSource?.byteLength).toBe(Buffer.byteLength(snapshotText, "utf8"));
    expect(wikiSource?.tokenEstimate).toBe(Math.ceil(snapshotText.length / 4));

    expect(result.photos).toHaveLength(2);
    expect(result.photos[0]?.angle).toBe("front_elevation");
    expect(existsSync(result.photos[0]?.localPath ?? "")).toBe(true);
    expect(result.tierMaxUsed).toBe(1);
    expect(result.tier2CallsUsed).toBe(0);
    expect(result.tier3RunsUsed).toBe(0);
    expect(result.totalCostUsd).toBe(0);
    expect(harness.spans).toEqual([
      "research.tier0_cache",
      "research.tier1_wikipedia",
      "research.tier1_wikimedia",
    ]);
    expect(harness.metrics).toHaveLength(1);
    expect(harness.metrics[0]?.["timber.research.tier_max_used"]).toBe(1);
  });

  it("keeps going when one Wikipedia language search fails", async () => {
    const harness = createHarness({
      failViSearch: true,
      enHits: [{ title: "One Pillar Pagoda" }],
    });
    const result = await runTieredDiscovery({ ...baseOptions(harness), mode: "fast" });
    expect(result.warnings.some((w) => w.includes("Wikipedia search failed"))).toBe(true);
    expect(result.sources.some((s) => s.discoveryProvider === "wikipedia_en")).toBe(true);
  });
});

describe("runTieredDiscovery — relevance filter (live off-topic regression)", () => {
  it("drops Wikipedia articles that never name the monument", async () => {
    const harness = createHarness({
      enHits: [{ title: "2003 ASEAN Para Games" }],
      extract: "The emblem of the Games is a stylised athlete.",
    });
    const result = await runTieredDiscovery({
      ...baseOptions(harness),
      mode: "fast",
      relevanceTerms: ["Chùa Một Cột", "One Pillar Pagoda"],
    });
    expect(result.sources.some((s) => s.discoveryProvider === "wikipedia_en")).toBe(false);
    expect(result.warnings.some((w) => w.startsWith("Wikipedia article off-topic"))).toBe(true);
  });

  it("keeps an article that names the monument without accents", async () => {
    const harness = createHarness({
      enHits: [{ title: "Hanoi landmarks" }],
      extract: "Chua Mot Cot is a wooden pagoda on a single pillar.",
    });
    const result = await runTieredDiscovery({
      ...baseOptions(harness),
      mode: "fast",
      relevanceTerms: ["Chùa Một Cột"],
    });
    expect(result.sources.some((s) => s.discoveryProvider === "wikipedia_en")).toBe(true);
  });
});

describe("runTieredDiscovery — Tier 2", () => {
  it("skips Tier 2 with a warning when TINYFISH_API_KEY is unset", async () => {
    const harness = createHarness({ viHits: [{ title: "Chùa Một Cột" }] });
    const result = await runTieredDiscovery({ ...baseOptions(harness), mode: "auto" });
    expect(result.warnings).toContain("Tier 2 skipped: TINYFISH_API_KEY unset");
    expect(result.tier2CallsUsed).toBe(0);
    expect(harness.requests.some((r) => r.url.includes("api.tinyfish.ai"))).toBe(false);
  });

  it("runs TinySearch within budget and falls back to TinyFetch for failed direct fetches", async () => {
    const harness = createHarness({
      viHits: [{ title: "Chùa Một Cột" }],
      tinyResults: [
        { url: "https://good.example.vn/a", title: "Good", snippet: "ok" },
        { url: "https://blocked.example.vn/b", title: "Blocked", snippet: "paywall" },
      ],
      externalStatus: { "https://blocked.example.vn/b": 403 },
      tinyMarkdown: "# TinyFetch markdown body",
    });
    const result = await runTieredDiscovery({
      ...baseOptions(harness),
      mode: "auto",
      queries: ["Chùa Một Cột", "second query"],
      tinyfish: { apiKey: "tf_test_key_123456" },
      budget: { maxTier2Calls: 2 },
    });

    expect(result.tier2CallsUsed).toBe(2);
    expect(result.tierMaxUsed).toBe(2);
    const searchCalls = harness.requests.filter((r) => r.url.endsWith("/v1/search"));
    expect(searchCalls).toHaveLength(1);
    expect(JSON.parse(searchCalls[0]?.body ?? "{}")).toMatchObject({ query: "Chùa Một Cột" });
    const tinySources = result.sources.filter((s) => s.discoveryTier === 2);
    expect(tinySources.map((s) => s.discoveryProvider)).toEqual([
      "tinyfish_search",
      "tinyfish_fetch",
    ]);
    const fetchSource = tinySources[1];
    expect(readFileSync(fetchSource?.snapshotPath ?? "", "utf8")).toBe("# TinyFetch markdown body");
  });

  it("stops Tier 2 calls at budget.maxTier2Calls", async () => {
    const harness = createHarness({
      viHits: [],
      tinyResults: [{ url: "https://good.example.vn/a", title: "Good", snippet: "ok" }],
    });
    const result = await runTieredDiscovery({
      ...baseOptions(harness),
      mode: "auto",
      queries: ["q1", "q2", "q3"],
      tinyfish: { apiKey: "tf_test_key_123456" },
      budget: { maxTier2Calls: 1 },
    });
    expect(result.tier2CallsUsed).toBe(1);
    expect(harness.requests.filter((r) => r.url.endsWith("/v1/search"))).toHaveLength(1);
  });
});

describe("runTieredDiscovery — Tier 3", () => {
  it("does not escalate in auto mode when approval is missing", async () => {
    const harness = createHarness({ viHits: [] });
    const result = await runTieredDiscovery({
      ...baseOptions(harness),
      mode: "auto",
      minSources: 10,
      tinyfish: { apiKey: "tf_test_key_123456" },
      escalationReason: "roof dimensions missing",
    });
    expect(result.deepResearch).toBeNull();
    expect(result.tier3RunsUsed).toBe(0);
    expect(harness.requests.some((r) => r.url.includes("/research/deep"))).toBe(false);
  });

  it("does not escalate in auto mode when coverage is sufficient", async () => {
    const harness = createHarness({ viHits: [{ title: "Chùa Một Cột" }] });
    const result = await runTieredDiscovery({
      ...baseOptions(harness),
      mode: "auto",
      minSources: 1,
      approveDeepResearch: true,
      escalationReason: "roof dimensions missing",
      tinyfish: { apiKey: "tf_test_key_123456" },
    });
    expect(result.deepResearch).toBeNull();
    expect(harness.requests.some((r) => r.url.includes("/research/deep"))).toBe(false);
  });

  it("escalates in auto mode when sources are short and approved", async () => {
    const harness = createHarness({ viHits: [], deepCostUsd: 2.0 });
    const result = await runTieredDiscovery({
      ...baseOptions(harness),
      mode: "auto",
      minSources: 10,
      approveDeepResearch: true,
      escalationReason: "roof dimensions missing",
      tinyfish: { apiKey: "tf_test_key_123456" },
    });
    expect(harness.requests.filter((r) => r.url.includes("/research/deep"))).toHaveLength(1);
    expect(result.deepResearch).toMatchObject({ status: "completed", reportMarkdown: "## Deep report" });
    expect(result.tier3RunsUsed).toBe(1);
    expect(result.totalCostUsd).toBe(2.0);
    expect(result.tierMaxUsed).toBe(3);
    expect(harness.spans).toContain("research.tier3_tinyresearch");
  });

  it("blocks in deep mode without approval and never calls the deep endpoint", async () => {
    const harness = createHarness({ viHits: [] });
    const result = await runTieredDiscovery({
      ...baseOptions(harness),
      mode: "deep",
      escalationReason: "roof dimensions missing",
      tinyfish: { apiKey: "tf_test_key_123456" },
    });
    expect(result.deepResearch).toMatchObject({ status: "awaiting_approval" });
    expect(result.tier3RunsUsed).toBe(0);
    expect(harness.requests.some((r) => r.url.includes("/research/deep"))).toBe(false);
    expect(result.warnings.some((w) => w.includes("Tier 3 awaiting approval"))).toBe(true);
  });

  it("blocks in deep mode when escalationReason is missing", async () => {
    const harness = createHarness({ viHits: [] });
    const result = await runTieredDiscovery({
      ...baseOptions(harness),
      mode: "deep",
      approveDeepResearch: true,
      tinyfish: { apiKey: "tf_test_key_123456" },
    });
    expect(result.deepResearch).toMatchObject({ status: "awaiting_approval" });
    expect(harness.requests.some((r) => r.url.includes("/research/deep"))).toBe(false);
  });

  it("completes Tier 3 in deep mode when approved with a reason", async () => {
    const harness = createHarness({ viHits: [], deepCostUsd: 2.0 });
    const result = await runTieredDiscovery({
      ...baseOptions(harness),
      mode: "deep",
      approveDeepResearch: true,
      escalationReason: "roof dimensions missing",
      tinyfish: { apiKey: "tf_test_key_123456" },
    });
    expect(result.deepResearch).toMatchObject({ status: "completed" });
    expect(result.tier3RunsUsed).toBe(1);
    expect(result.tierMaxUsed).toBe(3);
  });

  it("skips Tier 3 when budget.maxTier3Runs is 0", async () => {
    const harness = createHarness({ viHits: [] });
    const result = await runTieredDiscovery({
      ...baseOptions(harness),
      mode: "deep",
      approveDeepResearch: true,
      escalationReason: "roof dimensions missing",
      tinyfish: { apiKey: "tf_test_key_123456" },
      budget: { maxTier3Runs: 0 },
    });
    expect(result.deepResearch).toBeNull();
    expect(result.warnings.some((w) => w.includes("maxTier3Runs is 0"))).toBe(true);
    expect(harness.requests.some((r) => r.url.includes("/research/deep"))).toBe(false);
  });

  it("blocks Tier 3 when the remaining cost budget is below the estimate", async () => {
    const harness = createHarness({ viHits: [] });
    const result = await runTieredDiscovery({
      ...baseOptions(harness),
      mode: "deep",
      approveDeepResearch: true,
      escalationReason: "roof dimensions missing",
      tinyfish: { apiKey: "tf_test_key_123456" },
      budget: { maxCostUsd: 1.0 },
    });
    expect(result.deepResearch).toMatchObject({ status: "awaiting_approval" });
    expect(result.tier3RunsUsed).toBe(0);
    expect(harness.requests.some((r) => r.url.includes("/research/deep"))).toBe(false);
  });
});

describe("runTieredDiscovery — validation", () => {
  it("rejects an empty monument", async () => {
    const harness = createHarness({});
    await expect(
      runTieredDiscovery({ ...baseOptions(harness), mode: "fast", monument: "  " }),
    ).rejects.toThrow(/monument is required/);
  });

  it("rejects a missing snapshot directory", async () => {
    const harness = createHarness({});
    await expect(
      runTieredDiscovery({ ...baseOptions(harness), mode: "fast", snapshotDir: "" }),
    ).rejects.toThrow(/snapshotDir is required/);
  });
});
