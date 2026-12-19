import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { REQUIRED_VLM_VIEWS } from "../src/vlm-critic";
import type { VlmImageInput, VlmVisionClient, VlmVisionRequest } from "../src/vlm-client";
import {
  auditComponentsFor,
  auditProblem,
  DEFAULT_AUDIT_COMPONENTS,
  parseComponentFindingsResponse,
  runLiveVlmReview,
} from "../src/vlm-runner";
import { discoverMonumentVlmInputs, monumentTokens } from "../src/vlm-views";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const PASSING_CRITIQUE = JSON.stringify({
  pass: true,
  score: 8.5,
  summary: "Renders match the reference in all visible views.",
  defects: [],
});

const BLOCKING_CRITIQUE = JSON.stringify({
  pass: false,
  score: 3,
  summary: "Roof gable is open and the doorway is blocked.",
  defects: [
    {
      part: "roofGable",
      severity: "blocker",
      issue: "see-through hollow gable",
      fix: "close the gable end",
    },
  ],
});

const COMPONENT_AUDIT = JSON.stringify({
  componentFindings: [
    { component: "pillars", status: "pass", note: "relief panels present" },
    { component: "upperWalls", status: "minor", note: "plaque slightly small" },
  ],
});

const FULL_VIEW_LABELS = [...REQUIRED_VLM_VIEWS];

function renderImages(labels: string[] = FULL_VIEW_LABELS): VlmImageInput[] {
  return labels.map((label, index) => ({
    label,
    path: `/tmp/render-${index}.png`,
    kind: "render" as const,
  }));
}

function mockClient(
  replies: string[],
): { client: VlmVisionClient; requests: VlmVisionRequest[] } {
  const requests: VlmVisionRequest[] = [];
  const client: VlmVisionClient = {
    async evaluate(request) {
      requests.push(request);
      const reply = replies[Math.min(requests.length - 1, replies.length - 1)];
      if (reply === undefined) throw new Error("No mocked reply left");
      return {
        text: reply,
        model: "deepseek-v4p1-flash-1214-ultrafast",
        inputTokens: 500,
        outputTokens: 120,
      };
    },
  };
  return { client, requests };
}

describe("discoverMonumentVlmInputs on the real repo", () => {
  it("finds the v4.2 Khuê Văn Các renders and reference photos", () => {
    const found = discoverMonumentVlmInputs(REPO_ROOT, "khue-van-cac");
    expect(found.renders.length).toBeGreaterThanOrEqual(4);
    expect(found.renders.every((image) => image.path.includes("docs/shots/v4.2"))).toBe(true);
    expect(found.renderedLabels).toContain("hero_3_4");
    expect(found.renderedLabels).toContain("heritage_pbr");
    expect(found.renderedLabels).toContain("front_doorway");
    expect(found.renderedLabels).toContain("roof_gable_closeup");
    expect(found.renderedLabels).toContain("wooden_cad");
    expect(found.missingViews).toEqual(["topdown_shadow"]);
    expect(found.references.length).toBeGreaterThan(0);
    expect(found.references.length).toBeLessThanOrEqual(3);
    expect(found.images).toHaveLength(found.renders.length + found.references.length);
    const paths = new Set(found.renders.map((image) => image.path));
    expect(paths.size).toBe(found.renders.length);
  });

  it("finds the Chùa Một Cột render by its slug", () => {
    const found = discoverMonumentVlmInputs(REPO_ROOT, "chua-mot-cot");
    expect(found.renders.length).toBeGreaterThanOrEqual(1);
    expect(found.renders.some((image) => image.path.includes("02-chua-mot-cot-front-clear.png"))).toBe(
      true,
    );
    expect(found.renderedLabels).toContain("front_doorway");
    expect(found.renderedLabels).toContain("roof_gable_closeup");
    expect(found.missingViews).toContain("hero_3_4");
    expect(found.missingViews).toContain("topdown_shadow");
  });

  it("derives the initials token from the monument slug", () => {
    expect(monumentTokens("khue-van-cac")).toEqual(["khue-van-cac", "kvc"]);
    expect(monumentTokens("chua-mot-cot")).toEqual(["chua-mot-cot", "cmc"]);
  });
});

describe("runLiveVlmReview", () => {
  let tmp: string | undefined;

  afterEach(async () => {
    if (tmp !== undefined) {
      await rm(tmp, { recursive: true, force: true });
      tmp = undefined;
    }
  });

  it("reports discovered views in dry-run mode with zero API calls", async () => {
    const { client, requests } = mockClient([PASSING_CRITIQUE]);
    const result = await runLiveVlmReview({
      monument: "khue-van-cac",
      baseDir: REPO_ROOT,
      dryRun: true,
      vlmClient: client,
    });
    expect(result.passed).toBe(true);
    expect(result.dryRun).toBe(true);
    expect(result.calls).toBe(0);
    expect(requests).toHaveLength(0);
    expect(result.renders.length).toBeGreaterThanOrEqual(4);
    expect(result.references.length).toBeGreaterThan(0);
    expect(result.missingViews).toEqual(["topdown_shadow"]);
    expect(result.views).toContain("hero_3_4");
  });

  it("passes when the critic returns a clean pass", async () => {
    const { client, requests } = mockClient([PASSING_CRITIQUE]);
    const result = await runLiveVlmReview({
      monument: "khue-van-cac",
      baseDir: REPO_ROOT,
      images: renderImages(),
      vlmClient: client,
      includeComponentAudit: false,
    });
    expect(result.passed).toBe(true);
    expect(result.critique?.score).toBe(8.5);
    expect(result.calls).toBe(1);
    expect(result.model).toBe("deepseek-v4p1-flash-1214-ultrafast");
    expect(result.inputTokens).toBe(500);
    expect(result.outputTokens).toBe(120);
    expect(result.missingViews).toEqual([]);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.prompt).toContain("khue-van-cac");
    expect(requests[0]?.images).toHaveLength(FULL_VIEW_LABELS.length);
  });

  it("fails on a blocker defect", async () => {
    const { client } = mockClient([BLOCKING_CRITIQUE]);
    const result = await runLiveVlmReview({
      monument: "khue-van-cac",
      baseDir: REPO_ROOT,
      images: renderImages(),
      vlmClient: client,
      includeComponentAudit: false,
    });
    expect(result.passed).toBe(false);
    expect(result.critique?.defects[0]?.severity).toBe("blocker");
  });

  it("fails on missing required views only when strictViews is true", async () => {
    const labels = FULL_VIEW_LABELS.filter((label) => label !== "topdown_shadow");
    const relaxed = mockClient([PASSING_CRITIQUE]);
    const relaxedResult = await runLiveVlmReview({
      monument: "khue-van-cac",
      baseDir: REPO_ROOT,
      images: renderImages(labels),
      vlmClient: relaxed.client,
      includeComponentAudit: false,
    });
    expect(relaxedResult.missingViews).toEqual(["topdown_shadow"]);
    expect(relaxedResult.passed).toBe(true);

    const strict = mockClient([PASSING_CRITIQUE]);
    const strictResult = await runLiveVlmReview({
      monument: "khue-van-cac",
      baseDir: REPO_ROOT,
      images: renderImages(labels),
      vlmClient: strict.client,
      includeComponentAudit: false,
      strictViews: true,
    });
    expect(strictResult.passed).toBe(false);
  });

  it("rejects an incomplete Pass 2 despite a passing overview", async () => {
    const { client, requests } = mockClient([PASSING_CRITIQUE, COMPONENT_AUDIT]);
    const result = await runLiveVlmReview({
      monument: "khue-van-cac",
      baseDir: REPO_ROOT,
      images: [{kind:"reference",path:"photo.jpg",label:"photo"},...renderImages(["hero_3_4", "heritage_pbr", "roof_gable_closeup"])],
      vlmClient: client,
    });
    expect(requests).toHaveLength(2);
    expect(requests[1]?.prompt).toContain("pillars");
    expect(result.calls).toBe(2);
    expect(result.passed).toBe(false);
    expect(result.componentFindings).toEqual([
      { component: "pillars", status: "pass", note: "relief panels present" },
      { component: "upperWalls", status: "minor", note: "plaque slightly small" },
    ]);
    expect(result.warnings[0]).toContain("Missing findings");
  });

  it("blocks release when Pass 2 parsing fails", async () => {
    const { client } = mockClient([PASSING_CRITIQUE, "not json at all"]);
    const result = await runLiveVlmReview({
      monument: "khue-van-cac",
      baseDir: REPO_ROOT,
      images: [{kind:"reference",path:"photo.jpg",label:"photo"},...renderImages(["hero_3_4", "heritage_pbr"])],
      vlmClient: client,
    });
    expect(result.passed).toBe(false);
    expect(result.componentFindings).toEqual([]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatch(/Pass 2 component audit failed/);
  });

  it("skips the Pass 2 audit when includeComponentAudit is false", async () => {
    const { client, requests } = mockClient([PASSING_CRITIQUE, COMPONENT_AUDIT]);
    const result = await runLiveVlmReview({
      monument: "khue-van-cac",
      baseDir: REPO_ROOT,
      images: renderImages(["hero_3_4", "heritage_pbr"]),
      vlmClient: client,
      includeComponentAudit: false,
    });
    expect(requests).toHaveLength(1);
    expect(result.componentFindings).toEqual([]);
  });

  it("writes a clean vlm-report.json when outPath is set", async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), "timber-vlm-report-"));
    const outPath = path.join(tmp, "nested", "vlm-report.json");
    const { client } = mockClient([PASSING_CRITIQUE]);
    const result = await runLiveVlmReview({
      monument: "khue-van-cac",
      baseDir: REPO_ROOT,
      images: renderImages(),
      vlmClient: client,
      includeComponentAudit: false,
      outPath,
    });
    expect(result.reportPath).toBe(path.resolve(outPath));
    const written = JSON.parse(await readFile(outPath, "utf8")) as Record<string, unknown>;
    expect(written["passed"]).toBe(true);
    expect(written["monument"]).toBe("khue-van-cac");
    expect(written["model"]).toBe("deepseek-v4p1-flash-1214-ultrafast");
    expect((written["critique"] as Record<string, unknown>)["score"]).toBe(8.5);
    expect(Array.isArray(written["componentFindings"])).toBe(true);
  });

  it("throws when a live run finds no rendered views", async () => {
    const { client } = mockClient([PASSING_CRITIQUE]);
    await expect(
      runLiveVlmReview({
        monument: "khong-ton-tai",
        baseDir: REPO_ROOT,
        vlmClient: client,
      }),
    ).rejects.toThrow(/No rendered GPU views found/);
  });
});

describe("component audit helpers", () => {
  it("scans every registered component even when only the plaque has an overlay", () => {
    const ids=auditComponentsFor(REPO_ROOT,"thap-rua");
    expect(ids).toHaveLength(10);
    expect(ids).toContain("roofFinials");
    const findings=ids.map(component=>({component,status:"pass" as const,note:"fixture observation"}));
    expect(auditProblem(ids,findings)).toBeUndefined();
    expect(auditProblem(ids,findings.slice(0,-1))).toContain("roofFinials");
    expect(auditProblem(ids,[...findings,findings[0]!])).toContain("duplicate");
    for(const status of ["major","blocker"] as const){
      expect(auditProblem(ids,[...findings.slice(0,-1),{component:"roofFinials",status,note:"missing jaws"}])).toContain(status);
    }
  });

  it("reads component partIds from the detail manifest", () => {
    const components = auditComponentsFor(REPO_ROOT, "khue-van-cac");
    expect(components).toContain("pillars");
    expect(components).toContain("upperWalls");
  });

  it("falls back to the default components when no manifest exists", () => {
    expect(auditComponentsFor(REPO_ROOT, "khong-ton-tai")).toEqual([
      ...DEFAULT_AUDIT_COMPONENTS,
    ]);
  });

  it("parses both object and bare-array audit replies", () => {
    expect(parseComponentFindingsResponse(COMPONENT_AUDIT)).toHaveLength(2);
    expect(
      parseComponentFindingsResponse(
        '[{"component":"roofOrnaments","status":"pass","note":"ok"}]',
      ),
    ).toHaveLength(1);
  });

  it("rejects replies without component findings", () => {
    expect(() => parseComponentFindingsResponse('{"foo": 1}')).toThrow(
      /no componentFindings array/,
    );
  });
});
