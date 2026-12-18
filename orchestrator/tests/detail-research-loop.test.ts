import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  COMPONENT_CRITERIA_IDS,
  evaluateComponentCoverage,
  type ComponentAuditRecord,
  type ComponentCriterionResult,
  type ResearchGapRequest,
} from "../src/detail/checklist";
import {
  DEFAULT_MAX_RERESEARCH_ROUNDS,
  runCoverageReResearchLoop,
  runTargetedPartResearch,
  type ResearchPhotoCandidate,
} from "../src/detail/research-loop";

let tempDir: string;
let photosDir: string;

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), "timber-reresearch-"));
  photosDir = join(tempDir, "ref-photos");
});

afterEach(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

function gap(partId = "roofOrnaments"): ResearchGapRequest {
  return {
    monument: "khue-van-cac",
    partId,
    reason: "missing close-up roof photo",
    requiredAngles: ["roof_detail"],
    queriesVi: [`Khuê Văn Các ${partId} bờ nóc kìm nóc`],
    queriesEn: [`Khue Van Cac ${partId} roof ridge kim noc`],
  };
}

function candidate(overrides: Partial<ResearchPhotoCandidate> = {}): ResearchPhotoCandidate {
  const title = overrides.title ?? "Roof ridge closeup";
  return {
    title,
    url: overrides.url ?? `https://commons.example/${encodeURIComponent(title)}.jpg`,
    width: 1280,
    height: 960,
    mimeType: "image/jpeg",
    license: "CC BY-SA 4.0",
    author: "Tester",
    description: "roof detail",
    bytes: new TextEncoder().encode(`bytes-${title}`),
    ...overrides,
  };
}

function criteria(): ComponentCriterionResult[] {
  return COMPONENT_CRITERIA_IDS.map((criterion) => ({
    criterion,
    status: criterion === "C4_inscriptions_and_motifs" ? "not_applicable" : "pass",
    score: 9,
    evidence: "verified",
  }));
}

describe("runTargetedPartResearch", () => {
  it("dry-run makes zero search calls and writes nothing", async () => {
    let calls = 0;
    const result = await runTargetedPartResearch(gap(), {
      dryRun: true,
      photosDir,
      searchPhotos: async () => {
        calls += 1;
        return [candidate()];
      },
    });
    expect(calls).toBe(0);
    expect(existsSync(photosDir)).toBe(false);
    expect(result.dryRun).toBe(true);
    expect(result.roundsUsed).toBe(0);
    expect(result.acquiredPhotos).toEqual([]);
    expect(result.resolved).toBe(false);
    expect(result.costUsd).toBe(0);
    expect(result.queriesTried).toEqual([
      "Khuê Văn Các roofOrnaments bờ nóc kìm nóc",
      "Khue Van Cac roofOrnaments roof ridge kim noc",
    ]);
  });

  it("live mode filters license and width, dedups, writes SHA-256 verified photos", async () => {
    mkdirSync(photosDir, { recursive: true });
    writeFileSync(join(photosDir, "already-existing-abc12345.jpg"), "old");
    const fresh = candidate({ title: "Dau dao corner finial", url: "https://commons.example/fresh.jpg" });
    const candidates: ResearchPhotoCandidate[] = [
      fresh,
      candidate({ title: "NC licensed", license: "CC BY-NC-SA 4.0" }),
      candidate({ title: "Tiny photo", width: 640, height: 480 }),
      candidate({ title: "Already existing", url: "https://commons.example/old.jpg" }),
      candidate({ title: "Already existing" }),
    ];
    const result = await runTargetedPartResearch(gap(), {
      photosDir,
      existingUrls: ["https://commons.example/old.jpg"],
      maxRounds: 1,
      searchPhotos: async () => candidates,
    });
    expect(result.dryRun).toBe(false);
    expect(result.resolved).toBe(true);
    expect(result.roundsUsed).toBe(1);
    expect(result.acquiredPhotos).toHaveLength(1);
    const proof = result.acquiredPhotos[0]!;
    expect(proof.url).toBe("https://commons.example/fresh.jpg");
    expect(proof.license).toBe("CC BY-SA 4.0");
    const expectedSha = createHash("sha256").update(fresh.bytes!).digest("hex");
    expect(proof.sha256).toBe(expectedSha);
    expect(existsSync(proof.localPath)).toBe(true);
    expect(createHash("sha256").update(readFileSync(proof.localPath)).digest("hex")).toBe(expectedSha);
    expect(readdirSync(photosDir)).toHaveLength(2);
  });

  it("caps acquired photos at maxPhotosPerPart", async () => {
    const result = await runTargetedPartResearch(gap(), {
      photosDir,
      maxPhotosPerPart: 3,
      maxRounds: 1,
      searchPhotos: async () =>
        Array.from({ length: 5 }, (_, i) => candidate({ title: `Roof detail ${i}` })),
    });
    expect(result.acquiredPhotos).toHaveLength(3);
  });

  it("stops after maxRounds even when the searcher keeps returning new photos", async () => {
    let round = 0;
    let calls = 0;
    const result = await runTargetedPartResearch(gap(), {
      photosDir,
      maxPhotosPerPart: 10,
      searchPhotos: async () => {
        calls += 1;
        round += 1;
        return [candidate({ title: `Roof ridge round ${round}` })];
      },
    });
    expect(DEFAULT_MAX_RERESEARCH_ROUNDS).toBe(2);
    expect(calls).toBe(2);
    expect(result.roundsUsed).toBe(2);
    expect(result.acquiredPhotos).toHaveLength(2);
  });

  it("rejects non-positive caps with a clear error", async () => {
    await expect(
      runTargetedPartResearch(gap(), { photosDir, maxRounds: 0 }),
    ).rejects.toThrow(/maxRounds must be a positive integer/);
  });
});

describe("runCoverageReResearchLoop", () => {
  it("re-researches every research gap and aggregates results", async () => {
    const c1Fail = criteria().map((c) =>
      c.criterion === "C1_photo_sufficiency"
        ? { ...c, status: "fail" as const, score: 2, evidence: "no photo" }
        : c,
    );
    const records: ComponentAuditRecord[] = [
      {
        partId: "pillars",
        coverageStatus: "accepted",
        referencePhotoIds: ["p1"],
        criteria: criteria(),
        overallScore: 9,
      },
      {
        partId: "lowerRoof",
        coverageStatus: "needs_research",
        referencePhotoIds: [],
        criteria: c1Fail,
        overallScore: 5,
        researchGap: gap("lowerRoof"),
      },
      {
        partId: "roofOrnaments",
        coverageStatus: "needs_research",
        referencePhotoIds: [],
        criteria: c1Fail,
        overallScore: 5,
        researchGap: gap("roofOrnaments"),
      },
    ];
    const report = evaluateComponentCoverage(
      "khue-van-cac",
      ["pillars", "lowerRoof", "roofOrnaments"],
      records,
    );
    expect(report.researchGaps).toHaveLength(2);

    const dry = await runCoverageReResearchLoop(report, {
      dryRun: true,
      photosDir,
      searchPhotos: async () => [candidate()],
    });
    expect(dry.gapsProcessed).toBe(2);
    expect(dry.results).toHaveLength(2);
    expect(dry.acquiredPhotos).toEqual([]);
    expect(dry.unresolvedPartIds).toEqual(["lowerRoof", "roofOrnaments"]);
    expect(dry.costUsd).toBe(0);

    const live = await runCoverageReResearchLoop(report, {
      photosDir,
      searchPhotos: async (queries) => [
        candidate({
          title: `Photo ${queries[0] ?? "x"}`,
          url: `https://commons.example/${encodeURIComponent(queries[0] ?? "x")}.jpg`,
        }),
      ],
    });
    expect(live.gapsProcessed).toBe(2);
    expect(live.acquiredPhotos).toHaveLength(2);
    expect(live.resolvedPartIds).toEqual(["lowerRoof", "roofOrnaments"]);
    expect(live.unresolvedPartIds).toEqual([]);
    expect(live.costUsd).toBe(0);
  });
});
