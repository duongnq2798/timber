import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SourceWithText } from "../src/research/authority.js";
import {
  createFireworksLlmClient,
  generateResearchPlan,
  parseLlmJson,
} from "../src/research/planner.js";
import {
  ResearchBundleSchema,
  ProvenanceSchema,
  runStage0Research,
  type DiscoveryOutput,
  type DiscoveryRequest,
  type EvalRequest,
  type Stage0ResearchOptions,
} from "../src/research/pipeline.js";
import type {
  FetchedSourceProof,
  PhotoProof,
  ResearchEvalReport,
  ResearchLlmClient,
  ResearchLlmRequest,
  ResearchPlan,
  SourceAuthorityTier,
} from "../src/research/types.js";
import type { SpanAttributes, StageName, TraceRecorder } from "../src/types.js";

const NOW = new Date("2026-12-18T08:00:00.000Z");

const PLAN_JSON = {
  monument: "ignored-by-input",
  nameVi: "ignored",
  nameEn: "ignored",
  buildingTypology: "pavilion_on_pillar",
  structuralParts: ["pillar", "pavilion", "roof", "lotus"],
  subQuestions: [
    { id: "Q1", question: "Pillar diameter?", priority: "critical", expectedType: "number" },
  ],
  searchQueries: ["Chùa Một Cột đường kính cột", "One Pillar Pagoda pillar diameter"],
  targetParams: [
    { key: "pillar.diameter", unit: "m", description: "Diameter", critical: true },
    { key: "pillar.height", unit: "m", description: "Height", critical: true },
    { key: "pavilion.side", unit: "m", description: "Pavilion side", critical: true },
  ],
};

const PLAN: ResearchPlan = {
  monument: "chua-mot-cot",
  nameVi: "Chùa Một Cột",
  nameEn: "One Pillar Pagoda",
  buildingTypology: PLAN_JSON.buildingTypology,
  structuralParts: PLAN_JSON.structuralParts,
  subQuestions: [
    { id: "Q1", question: "Pillar diameter?", priority: "critical", expectedType: "number" },
  ],
  searchQueries: PLAN_JSON.searchQueries,
  targetParams: PLAN_JSON.targetParams,
};

const SHARED_TEXT =
  "Cột đá của chùa Một Cột cao 1,25 m và nặng 4 tấn, dựng giữa hồ Linh Chiểu. " +
  "Phương đình gỗ lim rộng 3 m nằm trên cột đá, " +
  "mái ngói đỏ cong bốn góc với đầu đao rồng.";

function makeSource(
  id: string,
  url: string,
  authorityTier: SourceAuthorityTier = "B",
): FetchedSourceProof {
  return {
    id,
    url,
    canonicalUrl: url,
    title: `Tài liệu ${id}: kiến trúc`,
    publisher: "Publisher",
    lang: "vi",
    authorityTier,
    httpStatus: 200,
    fetchedAt: NOW.toISOString(),
    sha256: "c".repeat(64),
    byteLength: 300,
    tokenEstimate: 75,
    snapshotPath: `snapshots/${id}.txt`,
    discoveryTier: 1,
    discoveryProvider: "wikipedia",
  };
}

function makePhotos(): PhotoProof[] {
  return [
    {
      id: "p1",
      title: "One Pillar Pagoda hero",
      url: "https://commons.wikimedia.org/wiki/File:p1.jpg",
      localPath: "ref-photos/p1.jpg",
      angle: "hero_3_4",
      width: 1600,
      height: 1200,
      mimeType: "image/jpeg",
      license: "CC BY-SA 4.0",
      author: "Photographer",
      sha256: "d".repeat(64),
    },
    {
      id: "p2",
      title: "Roof detail",
      url: "https://commons.wikimedia.org/wiki/File:p2.jpg",
      localPath: "ref-photos/p2.jpg",
      angle: "roof_detail",
      width: 1200,
      height: 900,
      mimeType: "image/jpeg",
      license: "CC0",
      author: "Photographer",
      sha256: "e".repeat(64),
    },
  ];
}

function makeEvalReport(): ResearchEvalReport {
  return {
    ok: true,
    mode: "auto",
    monument: "chua-mot-cot",
    runId: "run-20261218T080000Z",
    citationPrecision: 0.95,
    criticalSourcedRatio: 1,
    raceScore: 8.5,
    totalCostUsd: 0,
    tierMaxUsed: 1,
    gates: [{ gate: "G1_url_liveness", ok: true, detail: "all 200" }],
    judgeSummary: "Claims grounded.",
    recommendations: [],
  };
}

function sourceIdFromPrompt(request: ResearchLlmRequest): string {
  const content = request.messages[0]?.content ?? "";
  const match = /Source id: ([^.]+)\./u.exec(content);
  return match?.[1] ?? "";
}

interface MockLlmOptions {
  plan?: unknown;
  extractBySource?: Record<string, unknown>;
}

function mockLlm(options: MockLlmOptions = {}): ResearchLlmClient & { calls: number } {
  const client = {
    calls: 0,
    async complete(request: ResearchLlmRequest) {
      client.calls += 1;
      const system = request.system ?? "";
      if (system.includes("Lead Planner")) {
        return { text: JSON.stringify(options.plan ?? PLAN_JSON) };
      }
      const sourceId = sourceIdFromPrompt(request);
      const payload = options.extractBySource?.[sourceId] ?? {
        claims: [],
        materials: [],
        sculpts: [],
      };
      return { text: JSON.stringify(payload) };
    },
  };
  return client;
}

function makeDiscoveryOutput(): DiscoveryOutput {
  const sources: SourceWithText[] = [
    { source: makeSource("s1", "https://vanmieu.gov.vn/vi/chua-mot-cot", "A"), text: SHARED_TEXT },
    {
      source: makeSource("s2", "https://vi.wikipedia.org/wiki/Chua_Mot_Cot", "B"),
      text: SHARED_TEXT,
    },
    {
      source: makeSource("s3", "https://vinwonders.com/vi/chua-mot-cot", "C"),
      text: "Bài blog du lịch giới thiệu chùa Một Cột như một điểm check-in nổi tiếng.",
    },
    {
      source: makeSource("s4", "https://vnexpress.net/chua-mot-cot", "B"),
      text: "Theo tư liệu, cột đá của chùa Một Cột cao 1,40 m và được ghép từ nhiều khối đá.",
    },
  ];
  return {
    sources,
    photos: makePhotos(),
    tierMaxUsed: 1,
    tier3Runs: 0,
    totalCostUsd: 0,
    escalationReasons: [],
    rejectedSources: [{ url: "https://example.com/404", reason: "http_404", httpStatus: 404 }],
    urlAttempts: [
      { url: "https://vanmieu.gov.vn/vi/chua-mot-cot", httpStatus: 200, discoveryTier: 1 },
    ],
  };
}

function extractionPayloads(): Record<string, unknown> {
  return {
    s1: {
      claims: [
        {
          paramKey: "pillar.height",
          value: 1.25,
          unit: "m",
          statementVi: "Cột đá cao 1,25 m",
          statementEn: "Stone pillar is 1.25 m tall",
          status: "sourced",
          exactQuote: "Cột đá của chùa Một Cột cao 1,25 m",
        },
      ],
      materials: [
        {
          part: "pillar",
          material: "đá xanh",
          statementVi: "Cột bằng đá",
          statementEn: "Stone pillar",
          status: "sourced",
          exactQuote: "Cột đá của chùa Một Cột cao 1,25 m",
        },
      ],
      sculpts: [],
    },
    s4: {
      claims: [
        {
          paramKey: "pillar.height",
          value: 1.4,
          unit: "m",
          statementVi: "Cột đá cao 1,40 m",
          statementEn: "Stone pillar is 1.40 m tall",
          status: "sourced",
          exactQuote: "cột đá của chùa Một Cột cao 1,40 m",
        },
      ],
      materials: [],
      sculpts: [],
    },
  };
}

interface RecordingTracer extends TraceRecorder {
  steps: string[];
  runSpans: number;
}

function recordingTracer(): RecordingTracer {
  const steps: string[] = [];
  const tracer: RecordingTracer = {
    steps,
    runSpans: 0,
    async withRunSpan(_meta, fn) {
      tracer.runSpans += 1;
      return fn();
    },
    async withStageSpan<T>(_stage: StageName, attrs: SpanAttributes, fn: () => Promise<T>) {
      steps.push(String(attrs["step"]));
      return fn();
    },
    async withToolSpan(_tool, _input, fn) {
      const outcome = await fn();
      return outcome.result;
    },
    recordMetrics() {},
    captureError() {},
    async flush() {
      return true;
    },
  };
  return tracer;
}

function baseOptions(
  repoRoot: string,
  overrides: Partial<Stage0ResearchOptions> = {},
): Stage0ResearchOptions {
  const discoveryRunner = vi.fn(async (_request: DiscoveryRequest) => makeDiscoveryOutput());
  const evalRunner = vi.fn(async (request: EvalRequest) => ({
    ...makeEvalReport(),
    runId: request.bundle.runId,
  }));
  return {
    monument: "chua-mot-cot",
    nameVi: "Chùa Một Cột",
    nameEn: "One Pillar Pagoda",
    repoRoot,
    runId: "run-20261218T080000Z",
    llmClient: mockLlm({ extractBySource: extractionPayloads() }),
    discoveryRunner,
    evalRunner,
    now: () => NOW,
    ...overrides,
  };
}

async function readJson<T>(target: string): Promise<T> {
  return JSON.parse(await readFile(target, "utf8")) as T;
}

describe("Fireworks Nexus LLM client", () => {
  it("sends an Anthropic-format request to the messages endpoint", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          content: [{ type: "text", text: "hello" }],
          usage: { input_tokens: 12, output_tokens: 7 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    const client = createFireworksLlmClient({
      apiKey: "fw_test_key_123456",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const response = await client.complete({
      system: "sys",
      messages: [{ role: "user", content: "hi" }],
      maxTokens: 100,
      temperature: 0.2,
    });

    expect(response).toEqual({ text: "hello", inputTokens: 12, outputTokens: 7 });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.fireworks.ai/inference/v1/messages");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("fw_test_key_123456");
    expect(headers["anthropic-version"]).toBe("2023-06-01");
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body["model"]).toBe("auto");
    expect(body["max_tokens"]).toBe(100);
    expect(body["temperature"]).toBe(0.2);
    expect(body["system"]).toBe("sys");
    expect(body["messages"]).toEqual([{ role: "user", content: "hi" }]);
  });

  it("reads NEXUS_API_KEY from the environment when no explicit key is given", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }] }), { status: 200 }),
    );
    const client = createFireworksLlmClient({
      env: { NEXUS_API_KEY: "fw_env_key_123456" },
      settingsPath: "/nonexistent/settings.local.json",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await client.complete({ messages: [{ role: "user", content: "hi" }] });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("fw_env_key_123456");
  });

  it("falls back to X-Fireworks-Api-Key in .claude/settings.local.json", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "timber-settings-"));
    const settingsPath = path.join(dir, "settings.local.json");
    await writeFile(
      settingsPath,
      JSON.stringify({
        env: { ANTHROPIC_CUSTOM_HEADERS: "X-Fireworks-Api-Key: fw_header_key_987654" },
      }),
    );
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }] }), { status: 200 }),
    );
    try {
      const client = createFireworksLlmClient({
        env: {},
        settingsPath,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      await client.complete({ messages: [{ role: "user", content: "hi" }] });
      const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
      expect((init.headers as Record<string, string>)["x-api-key"]).toBe("fw_header_key_987654");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("reads a top-level X-Fireworks-Api-Key from settings.local.json", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "timber-settings-"));
    const settingsPath = path.join(dir, "settings.local.json");
    await writeFile(settingsPath, JSON.stringify({ "X-Fireworks-Api-Key": "fw_top_key_123456" }));
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }] }), { status: 200 }),
    );
    try {
      const client = createFireworksLlmClient({
        env: {},
        settingsPath,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      await client.complete({ messages: [{ role: "user", content: "hi" }] });
      const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
      expect((init.headers as Record<string, string>)["x-api-key"]).toBe("fw_top_key_123456");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("throws a clear error when no key is available anywhere", () => {
    expect(() =>
      createFireworksLlmClient({
        env: {},
        settingsPath: "/nonexistent/settings.local.json",
      }),
    ).toThrow(/NEXUS_API_KEY/);
  });

  it("scrubs credentials from error messages and never logs the key", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchImpl = vi.fn(async () =>
      new Response("denied for key fw_secret_key_abcdef and fw_leak_12345678", { status: 401 }),
    );
    try {
      const client = createFireworksLlmClient({
        apiKey: "fw_secret_key_abcdef",
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      await expect(
        client.complete({ messages: [{ role: "user", content: "hi" }] }),
      ).rejects.toThrow(/HTTP 401/);
      await client.complete({ messages: [{ role: "user", content: "hi" }] }).catch((error) => {
        const message = error instanceof Error ? error.message : String(error);
        expect(message).not.toContain("fw_secret_key_abcdef");
        expect(message).not.toContain("fw_leak_12345678");
      });
      expect(logSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});

describe("generateResearchPlan", () => {
  it("asks the planner for spatial topology, gable closure and WGS-84 geo", async () => {
    const requests: ResearchLlmRequest[] = [];
    const client: ResearchLlmClient = {
      async complete(request: ResearchLlmRequest) {
        requests.push(request);
        return { text: JSON.stringify(PLAN_JSON) };
      },
    };
    await generateResearchPlan(
      { monument: "chua-mot-cot", nameVi: "Chùa Một Cột", nameEn: "One Pillar Pagoda" },
      client,
    );
    const system = requests[0]?.system ?? "";
    const user = requests[0]?.messages[0]?.content ?? "";
    for (const text of [system, user]) {
      expect(text).toMatch(/entryAxis/);
      expect(text).toMatch(/columnLayout/);
      expect(text).toMatch(/entryClearance/);
      expect(text).toMatch(/gableClosure/);
      expect(text).toMatch(/WGS-84/);
      expect(text).toMatch(/\(lat, lon\)|lat, lon/);
    }
    expect(system).toContain("spatialTopology");
    expect(system).toContain("geo");
    expect(system).toContain("Never ask only 'how many columns'");
  });

  it("accepts a plan carrying spatialTopology and geo", async () => {
    const withTopology = {
      ...PLAN_JSON,
      spatialTopology: {
        entryAxis: "east-west",
        columnLayout: "two rows of four",
        clearanceNotes: "stair entry clear",
        gableClosure: "plastered gable",
      },
      geo: { lat: 21.0359, lon: 105.8336 },
    };
    const client: ResearchLlmClient = {
      async complete() {
        return { text: JSON.stringify(withTopology) };
      },
    };
    const plan = await generateResearchPlan(
      { monument: "chua-mot-cot", nameVi: "Chùa Một Cột", nameEn: "One Pillar Pagoda" },
      client,
    );
    expect(plan.spatialTopology?.entryAxis).toBe("east-west");
    expect(plan.geo).toEqual({ lat: 21.0359, lon: 105.8336 });
  });

  it("validates the plan and overrides monument identity with caller input", async () => {
    const plan = await generateResearchPlan(
      { monument: "chua-mot-cot", nameVi: "Chùa Một Cột", nameEn: "One Pillar Pagoda" },
      mockLlm(),
    );
    expect(plan.monument).toBe("chua-mot-cot");
    expect(plan.nameVi).toBe("Chùa Một Cột");
    expect(plan.nameEn).toBe("One Pillar Pagoda");
    expect(plan.targetParams).toHaveLength(3);
    expect(plan.structuralParts).toContain("pillar");
  });

  it("parses fenced JSON replies", async () => {
    const client: ResearchLlmClient = {
      async complete() {
        return { text: "```json\n" + JSON.stringify(PLAN_JSON) + "\n```" };
      },
    };
    const plan = await generateResearchPlan(
      { monument: "chua-mot-cot", nameVi: "Chùa Một Cột", nameEn: "One Pillar Pagoda" },
      client,
    );
    expect(plan.buildingTypology).toBe("pavilion_on_pillar");
  });

  it("throws when the plan fails schema validation", async () => {
    const client: ResearchLlmClient = {
      async complete() {
        return { text: JSON.stringify({ monument: "x", structuralParts: "not-an-array" }) };
      },
    };
    await expect(
      generateResearchPlan(
        { monument: "chua-mot-cot", nameVi: "A", nameEn: "B" },
        client,
      ),
    ).rejects.toThrow(/schema validation/);
  });

  it("throws when the reply is not JSON", async () => {
    const client: ResearchLlmClient = {
      async complete() {
        return { text: "no json here" };
      },
    };
    await expect(
      generateResearchPlan({ monument: "chua-mot-cot", nameVi: "A", nameEn: "B" }, client),
    ).rejects.toThrow(/valid JSON/);
  });

  it("parseLlmJson extracts an object embedded in prose", () => {
    expect(parseLlmJson('Here you go: {"a": 1} thanks')).toEqual({ a: 1 });
  });
});

describe("runStage0Research", () => {
  let tmpRoot: string;

  beforeEach(async () => {
    tmpRoot = await mkdtemp(path.join(os.tmpdir(), "timber-stage0-"));
  });

  afterEach(async () => {
    await rm(tmpRoot, { recursive: true, force: true });
  });

  it("runs steps 0.1 to 0.7 and writes all artifacts", async () => {
    const tracer = recordingTracer();
    const options = baseOptions(tmpRoot, { tracer });
    const result = await runStage0Research(options);

    expect(tracer.runSpans).toBe(1);
    expect(tracer.steps).toEqual(expect.arrayContaining(["0.1", "0.2", "0.5", "0.7"]));

    expect(result.bundle.runId).toBe("run-20261218T080000Z");
    expect(result.bundle.monument).toBe("chua-mot-cot");
    expect(result.bundle.plan.monument).toBe("chua-mot-cot");
    expect(result.bundle.sources.map((source) => source.id)).toEqual(["s1", "s4"]);
    expect(result.bundle.sources[0]?.authorityTier).toBe("A");
    expect(result.bundle.claims).toHaveLength(2);
    expect(result.bundle.contradictions).toHaveLength(1);
    expect(result.bundle.contradictions[0]?.paramKey).toBe("pillar.height");
    expect(result.bundle.materials).toHaveLength(1);
    expect(result.bundle.photos).toHaveLength(2);
    expect(result.bundle.eval?.ok).toBe(true);
    expect(result.bundle.eval?.runId).toBe("run-20261218T080000Z");

    const sourcesYaml = await readFile(result.artifacts.sourcesYaml, "utf8");
    expect(sourcesYaml).toContain("id: chua-mot-cot");
    expect(sourcesYaml).toContain("  - id: s1");
    expect(sourcesYaml).toContain("  - id: s4");
    expect(sourcesYaml).toContain("authority_tier: A");
    expect(sourcesYaml).toContain('title: "Tài liệu s1: kiến trúc"');
    expect(sourcesYaml).not.toContain("s2");
    expect(sourcesYaml).not.toContain("s3");

    const targetParams = await readJson<unknown[]>(result.artifacts.targetParamsJson);
    expect(targetParams).toEqual(PLAN.targetParams);

    const provenance = ProvenanceSchema.parse(
      await readJson<unknown>(result.artifacts.provenanceJson),
    );
    expect(provenance.sources).toHaveLength(4);
    const byId = new Map(provenance.sources.map((source) => [source.id, source]));
    expect(byId.get("s1")?.kept).toBe(true);
    expect(byId.get("s4")?.kept).toBe(true);
    expect(byId.get("s2")?.kept).toBe(false);
    expect(byId.get("s2")?.duplicateOf).toBe("s1");
    expect(byId.get("s2")?.exclusionReason).toBe("duplicate_of:s1");
    expect(byId.get("s3")?.kept).toBe(false);
    expect(byId.get("s3")?.exclusionReason).toBe("low_authority");
    expect(provenance.rejectedSources).toHaveLength(1);
    expect(provenance.urlAttempts).toHaveLength(1);

    const manifest = await readJson<{
      monument: string;
      photos: PhotoProof[];
      minPhotoWidthPx: number;
    }>(result.artifacts.photoManifestJson);
    expect(manifest.monument).toBe("chua-mot-cot");
    expect(manifest.photos).toHaveLength(2);
    expect(manifest.minPhotoWidthPx).toBe(1024);

    const bundle = ResearchBundleSchema.parse(await readJson<unknown>(result.artifacts.bundleJson));
    expect(bundle.claims).toHaveLength(2);
    expect(result.artifacts.evalJson).toBeDefined();
    const evalReport = await readJson<ResearchEvalReport>(result.artifacts.evalJson as string);
    expect(evalReport.gates[0]?.gate).toBe("G1_url_liveness");
  });

  it("skips eval and research-eval.json when no eval runner is provided", async () => {
    const options = baseOptions(tmpRoot, { evalRunner: undefined });
    const result = await runStage0Research(options);
    expect(result.bundle.eval).toBeUndefined();
    expect(result.artifacts.evalJson).toBeUndefined();
    await expect(readFile(result.artifacts.bundleJson, "utf8")).resolves.toContain(
      '"monument": "chua-mot-cot"',
    );
  });

  it("preserves older sources.yaml entries when mergeExisting is set", async () => {
    const sourcesDir = path.join(tmpRoot, "source-scraper", "SOURCES", "chua-mot-cot");
    await mkdir(sourcesDir, { recursive: true });
    const legacy = [
      "monument:",
      "  id: chua-mot-cot",
      "  name:",
      "    vi: Chùa Một Cột",
      "    en: One Pillar Pagoda",
      "",
      "sources:",
      "  - id: legacy-2010",
      "    title: Tòa sen Một Cột",
      "    publisher: Nhân Dân",
      "    url: https://nhandan.vn/toa-sen-mot-cot-post498677.html",
      "  - id: wiki-en-old-run",
      "    url: https://en.wikipedia.org/wiki/Old_off_topic",
      "    discovery_provider: wikipedia_en",
      "  - id: s1",
      "    title: curated title replaced by the fetched proof",
      '    date: "2013-11-01"',
      "    note: hand-written note",
      "    url: https://old.example/s1",
      "",
    ].join("\n");
    await writeFile(path.join(sourcesDir, "sources.yaml"), legacy);

    const merged = await runStage0Research(baseOptions(tmpRoot, { mergeExisting: true }));
    const mergedYaml = await readFile(merged.artifacts.sourcesYaml, "utf8");
    expect(mergedYaml).toContain("id: legacy-2010");
    expect(mergedYaml).toContain("https://nhandan.vn/toa-sen-mot-cot-post498677.html");
    expect(mergedYaml).toContain("id: s1");
    expect(mergedYaml).toContain("id: s4");
    const s1Block = mergedYaml.slice(mergedYaml.indexOf("- id: s1"), mergedYaml.indexOf("- id: s2"));
    expect(s1Block).toContain('date: "2013-11-01"');
    expect(s1Block).toContain("note: hand-written note");
    expect(s1Block).not.toContain("curated title replaced");
    expect(mergedYaml.match(/- id: s1\b/g)).toHaveLength(1);
    expect(mergedYaml).not.toContain("wiki-en-old-run");

    const overwritten = await runStage0Research(baseOptions(tmpRoot, { mergeExisting: false }));
    const overwrittenYaml = await readFile(overwritten.artifacts.sourcesYaml, "utf8");
    expect(overwrittenYaml).not.toContain("legacy-2010");
    expect(overwrittenYaml).toContain("id: s1");
  });

  it("keeps Tier C sources when no Tier A/B source exists", async () => {
    const discoveryRunner = vi.fn(async (): Promise<DiscoveryOutput> => ({
      sources: [
        {
          source: makeSource("blog1", "https://vinwonders.com/a", "C"),
          text: "Một bài blog du lịch về chùa Một Cột với mô tả chung chung.",
        },
      ],
      photos: [],
      tierMaxUsed: 1,
    }));
    const result = await runStage0Research(
      baseOptions(tmpRoot, {
        discoveryRunner,
        evalRunner: undefined,
        llmClient: mockLlm(),
      }),
    );
    expect(result.bundle.sources.map((source) => source.id)).toEqual(["blog1"]);
    expect(result.provenance.sources[0]?.kept).toBe(true);
  });

  it("rejects an unsafe monument slug before calling discovery", async () => {
    const discoveryRunner = vi.fn();
    await expect(
      runStage0Research(baseOptions(tmpRoot, { monument: "../evil", discoveryRunner })),
    ).rejects.toThrow(/Invalid monument slug/);
    expect(discoveryRunner).not.toHaveBeenCalled();
  });

  it("records escalation reasons and tier 3 usage in the bundle and provenance", async () => {
    const discoveryRunner = vi.fn(async (): Promise<DiscoveryOutput> => ({
      ...makeDiscoveryOutput(),
      tierMaxUsed: 3,
      tier3Runs: 1,
      totalCostUsd: 2,
      escalationReasons: ["missing pillar diameter after tier 2"],
    }));
    const result = await runStage0Research(
      baseOptions(tmpRoot, {
        mode: "deep",
        discoveryRunner,
        evalRunner: undefined,
      }),
    );
    expect(result.bundle.mode).toBe("deep");
    expect(result.bundle.tierMaxUsed).toBe(3);
    expect(result.bundle.tier3Runs).toBe(1);
    expect(result.bundle.totalCostUsd).toBe(2);
    expect(result.provenance.escalationReasons).toEqual(["missing pillar diameter after tier 2"]);
  });

  it("passes the plan, mode, budget and approval flag to the discovery runner", async () => {
    const discoveryRunner = vi.fn(async (_request: DiscoveryRequest) => makeDiscoveryOutput());
    await runStage0Research(
      baseOptions(tmpRoot, {
        mode: "deep",
        approveDeepResearch: true,
        budget: { maxTier2Calls: 4, maxCostUsd: 1.5 },
        discoveryRunner,
        evalRunner: undefined,
      }),
    );
    const request = discoveryRunner.mock.calls[0]?.[0];
    expect(request?.plan.monument).toBe("chua-mot-cot");
    expect(request?.mode).toBe("deep");
    expect(request?.approveDeepResearch).toBe(true);
    expect(request?.budget.maxTier2Calls).toBe(4);
    expect(request?.budget.maxCostUsd).toBe(1.5);
    expect(request?.budget.minPhotos).toBe(4);
  });
});
