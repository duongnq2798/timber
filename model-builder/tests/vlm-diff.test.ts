import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  RUBRIC_CRITERIA,
  VLM_ENDPOINT,
  VLM_MODEL,
  buildRubricPrompt,
  buildVlmRequestBody,
  parseRubricResult,
  runVlmDiff,
  type VlmImageInput,
} from "../src/vlm-diff";

const tempDir = mkdtempSync(path.join(os.tmpdir(), "timber-vlm-diff-"));
afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

const sampleImages: VlmImageInput[] = [
  {
    role: "reference",
    label: "Image 1: reference",
    path: "/tmp/reference.jpg",
    bytes: 3,
    dataUrl: "data:image/jpeg;base64,AAA=",
  },
  {
    role: "assembly-quad",
    label: "Image 2: quad",
    path: "/tmp/quad.png",
    bytes: 4,
    dataUrl: "data:image/png;base64,BBBB",
  },
];

const goodContent = JSON.stringify({
  overall: 7.5,
  criteria: RUBRIC_CRITERIA.map((criterion) => ({
    id: criterion.id,
    score: 7,
    rationale: "close envelope",
    differences: ["eave slightly shallow"],
  })),
  summary: "Good match on envelope and proportions.",
});

function fakeResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("vlm-diff request and parsing", () => {
  it("builds an OpenAI-compatible request for the Fireworks Nexus auto model", () => {
    const body = buildVlmRequestBody(sampleImages);
    expect(VLM_ENDPOINT).toBe("https://api.fireworks.ai/inference/v1");
    expect(body.model).toBe(VLM_MODEL);
    expect(body.model).toBe("auto");
    const content = body.messages[0]?.content ?? [];
    const text = content.find((part) => part.type === "text");
    expect(text && "text" in text ? text.text : "").toBe(buildRubricPrompt());
    for (const criterion of RUBRIC_CRITERIA) {
      expect(buildRubricPrompt()).toContain(criterion.id);
    }
    const images = content.filter((part) => part.type === "image_url");
    expect(images).toHaveLength(2);
    expect(JSON.stringify(images)).toContain("data:image/jpeg;base64,AAA=");
    expect(JSON.stringify(images)).toContain("data:image/png;base64,BBBB");
  });

  it("parses plain and fenced rubric JSON", () => {
    const plain = parseRubricResult(goodContent);
    expect(plain.parseError).toBeNull();
    expect(plain.result?.overall).toBe(7.5);
    expect(plain.result?.criteria).toHaveLength(RUBRIC_CRITERIA.length);
    const fenced = parseRubricResult(`Here is the grade:\n\`\`\`json\n${goodContent}\n\`\`\``);
    expect(fenced.parseError).toBeNull();
    expect(fenced.result?.overall).toBe(7.5);
  });

  it("reports unparsable or schema-invalid content", () => {
    expect(parseRubricResult("no json here").result).toBeNull();
    expect(parseRubricResult("{ broken }").parseError).toMatch(/Invalid JSON/);
    const bad = parseRubricResult(JSON.stringify({ overall: 99, criteria: [] }));
    expect(bad.result).toBeNull();
    expect(bad.parseError).toMatch(/Schema mismatch/);
  });
});

describe("runVlmDiff", () => {
  it("fails fast with a clear message when NEXUS_API_KEY is missing", async () => {
    await expect(
      runVlmDiff({
        monument: "chua-mot-cot",
        apiKey: "",
        reportPath: path.join(tempDir, "missing-key.json"),
      }),
    ).rejects.toThrow(/NEXUS_API_KEY is not set/);
  });

  it("sends the previews and reference photo and writes a clean report", async () => {
    let capturedUrl = "";
    let capturedInit: RequestInit | undefined;
    const reportPath = path.join(tempDir, "report.json");
    const report = await runVlmDiff({
      monument: "chua-mot-cot",
      apiKey: "test-key-not-a-secret",
      reportPath,
      now: () => 1_700_000_000_000,
      fetchFn: (async (url: string | URL | Request, init?: RequestInit) => {
        capturedUrl = String(url);
        capturedInit = init;
        return fakeResponse({
          choices: [{ message: { content: goodContent } }],
          usage: { prompt_tokens: 1200, completion_tokens: 180, total_tokens: 1380 },
        });
      }) as typeof fetch,
    });
    expect(capturedUrl).toBe(`${VLM_ENDPOINT}/chat/completions`);
    expect(capturedInit?.method).toBe("POST");
    const headers = capturedInit?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer test-key-not-a-secret");
    const sent = JSON.parse(String(capturedInit?.body)) as {
      model: string;
      messages: { content: unknown[] }[];
    };
    expect(sent.model).toBe("auto");
    const images = sent.messages[0]?.content.filter(
      (part): part is { type: "image_url" } =>
        typeof part === "object" && part !== null && "type" in part && part.type === "image_url",
    );
    expect(images).toHaveLength(3);
    expect(report.ok).toBe(true);
    expect(report.usage).toEqual({ promptTokens: 1200, completionTokens: 180, totalTokens: 1380 });
    expect(report.latencyMs).toBe(0);
    expect(report.images.map((image) => image.role)).toEqual([
      "reference",
      "assembly-quad",
      "closeup-pavilion",
    ]);
    expect(report.result?.overall).toBe(7.5);
    const written = readFileSync(reportPath, "utf8");
    expect(written).not.toContain("test-key-not-a-secret");
    expect(JSON.parse(written).usage.totalTokens).toBe(1380);
  });

  it("throws with the HTTP status on an API error", async () => {
    await expect(
      runVlmDiff({
        monument: "chua-mot-cot",
        apiKey: "test-key-not-a-secret",
        reportPath: path.join(tempDir, "http-error.json"),
        fetchFn: (async () => new Response("upstream exploded", { status: 502 })) as typeof fetch,
      }),
    ).rejects.toThrow(/HTTP 502/);
  });
});
