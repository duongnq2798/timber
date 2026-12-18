import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  COMPONENT_CRITERIA_IDS,
  DEFAULT_COMPONENT_ACCEPT_SCORE,
  buildComponentChecklistPrompt,
  evaluateComponentCoverage,
  readDetailComponentCoverage,
  readMonumentPartIds,
  type ComponentAuditRecord,
  type ComponentCriterionResult,
  type ResearchGapRequest,
} from "../src/detail/checklist";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..");

const PARTS = [
  "plinth",
  "pillars",
  "lowerBeams",
  "galleryFloor",
  "balustrade",
  "upperWalls",
  "sunWindows",
  "lowerRoof",
  "upperRoof",
  "roofOrnaments",
];

function criteria(overrides: Partial<ComponentCriterionResult> = {}): ComponentCriterionResult[] {
  return COMPONENT_CRITERIA_IDS.map((criterion) => ({
    criterion,
    status: criterion === "C4_inscriptions_and_motifs" ? "not_applicable" : "pass",
    score: 9,
    evidence: `${criterion} verified against reference photos`,
    ...(criterion === overrides.criterion ? overrides : {}),
  }));
}

function gap(partId = "roofOrnaments"): ResearchGapRequest {
  return {
    monument: "khue-van-cac",
    partId,
    reason: "missing close-up roof photo",
    requiredAngles: ["roof_detail"],
    queriesVi: ["Khuê Văn Các bờ nóc"],
    queriesEn: ["Khue Van Cac roof ridge"],
  };
}

function record(partId: string, overrides: Partial<ComponentAuditRecord> = {}): ComponentAuditRecord {
  return {
    partId,
    coverageStatus: "accepted",
    referencePhotoIds: ["photo-1"],
    criteria: criteria(),
    overallScore: 9,
    ...overrides,
  };
}

describe("evaluateComponentCoverage D0_exhaustive_part_coverage", () => {
  it("fails D0 when only 4 of 10 parts are audited", () => {
    const records = PARTS.slice(0, 4).map((partId) => record(partId));
    const report = evaluateComponentCoverage("khue-van-cac", PARTS, records);
    expect(report.ok).toBe(false);
    expect(report.allPartsScanned).toBe(false);
    expect(report.gates.find((g) => g.id === "D0_exhaustive_part_coverage")?.passed).toBe(false);
    expect(report.missingPartIds).toEqual(PARTS.slice(4));
    expect(report.auditedParts).toBe(4);
    expect(report.coverageRatio).toBeCloseTo(0.4);
  });

  it("fails D0 on a duplicated partId even when all parts are present", () => {
    const records = [...PARTS.map((partId) => record(partId)), record("pillars")];
    const report = evaluateComponentCoverage("khue-van-cac", PARTS, records);
    expect(report.ok).toBe(false);
    expect(report.gates.find((g) => g.id === "D0_exhaustive_part_coverage")?.passed).toBe(false);
    expect(report.issues.some((issue) => issue.includes("duplicate"))).toBe(true);
  });

  it("passes D0 when all expected parts are audited once", () => {
    const report = evaluateComponentCoverage(
      "khue-van-cac",
      PARTS,
      PARTS.map((partId) => record(partId)),
    );
    expect(report.ok).toBe(true);
    expect(report.allPartsScanned).toBe(true);
    expect(report.allPartsAccepted).toBe(true);
    expect(report.coverageRatio).toBe(1);
  });
});

describe("evaluateComponentCoverage D5_criteria_completeness", () => {
  it("fails D5 when a record omits a criterion from C1..C6", () => {
    const incomplete = {
      ...record("plinth"),
      criteria: criteria().filter((c) => c.criterion !== "C6_budget_and_perf"),
    } as unknown as ComponentAuditRecord;
    const report = evaluateComponentCoverage("khue-van-cac", ["plinth"], [incomplete]);
    expect(report.ok).toBe(false);
    expect(report.gates.find((g) => g.id === "D5_criteria_completeness")?.passed).toBe(false);
    expect(report.issues.some((issue) => issue.includes("C6_budget_and_perf"))).toBe(true);
  });

  it("forces needs_research plus a researchGap when C1_photo_sufficiency fails", () => {
    const c1Fail = criteria({
      criterion: "C1_photo_sufficiency",
      status: "fail",
      score: 3,
      evidence: "no close-up photo",
    });
    const wrongStatus = record("roofOrnaments", {
      coverageStatus: "needs_detail",
      criteria: c1Fail,
      overallScore: 6,
      researchGap: gap(),
    });
    const report = evaluateComponentCoverage("khue-van-cac", ["roofOrnaments"], [wrongStatus]);
    expect(report.ok).toBe(false);
    expect(report.issues.some((issue) => issue.includes("expected \"needs_research\""))).toBe(true);

    const missingGap = record("roofOrnaments", {
      coverageStatus: "needs_research",
      criteria: c1Fail,
      overallScore: 6,
    });
    const gapReport = evaluateComponentCoverage("khue-van-cac", ["roofOrnaments"], [missingGap]);
    expect(gapReport.ok).toBe(false);
    expect(gapReport.issues.some((issue) => issue.includes("without a researchGap"))).toBe(true);

    const valid = record("roofOrnaments", {
      coverageStatus: "needs_research",
      criteria: c1Fail,
      overallScore: 6,
      researchGap: gap(),
    });
    const validReport = evaluateComponentCoverage("khue-van-cac", ["roofOrnaments"], [valid]);
    expect(validReport.ok).toBe(true);
    expect(validReport.needsResearchParts).toBe(1);
    expect(validReport.researchGaps).toHaveLength(1);
  });

  it("rejects an accepted record scoring below 8.0 or carrying a failing criterion", () => {
    const lowScore = record("pillars", { overallScore: 7.5 });
    const lowReport = evaluateComponentCoverage("khue-van-cac", ["pillars"], [lowScore]);
    expect(lowReport.ok).toBe(false);
    expect(lowReport.issues.some((issue) => issue.includes(String(DEFAULT_COMPONENT_ACCEPT_SCORE)))).toBe(true);

    const failing = record("pillars", {
      criteria: criteria({
        criterion: "C2_silhouette_fidelity",
        status: "fail",
        score: 4,
        evidence: "silhouette mismatch",
      }),
    });
    const failReport = evaluateComponentCoverage("khue-van-cac", ["pillars"], [failing]);
    expect(failReport.ok).toBe(false);
    expect(failReport.issues.some((issue) => issue.includes("failing criteria"))).toBe(true);
  });

  it("fails D5 under requireAllAccepted when any component needs detail or research", () => {
    const records = [
      record("pillars"),
      record("lowerRoof", { coverageStatus: "needs_detail", overallScore: 6.5 }),
    ];
    const relaxed = evaluateComponentCoverage("khue-van-cac", ["pillars", "lowerRoof"], records);
    expect(relaxed.ok).toBe(true);
    expect(relaxed.allPartsAccepted).toBe(false);

    const strict = evaluateComponentCoverage("khue-van-cac", ["pillars", "lowerRoof"], records, {
      requireAllAccepted: true,
    });
    expect(strict.ok).toBe(false);
    expect(strict.gates.find((g) => g.id === "D5_criteria_completeness")?.passed).toBe(false);
    expect(strict.issues.some((issue) => issue.includes("requireAllAccepted"))).toBe(true);
  });
});

describe("buildComponentChecklistPrompt", () => {
  it("lists all six criteria, the partId and reference photo labels", () => {
    const prompt = buildComponentChecklistPrompt("khue-van-cac", "roofOrnaments", [
      "kvc-photo-roof-ridge",
    ]);
    for (const id of COMPONENT_CRITERIA_IDS) {
      expect(prompt).toContain(id);
    }
    expect(prompt).toContain("khue-van-cac");
    expect(prompt).toContain("roofOrnaments");
    expect(prompt).toContain("kvc-photo-roof-ridge");
    expect(prompt).toContain("researchGap");
    expect(prompt).toContain("needs_research");
  });
});

describe("khue-van-cac detail manifest coverage", () => {
  it("audits all 10/10 declared parts with D0 and D5 passing", () => {
    const expectedPartIds = readMonumentPartIds(repoRoot, "khue-van-cac");
    expect(expectedPartIds).toEqual(PARTS);
    const records = readDetailComponentCoverage(repoRoot, "khue-van-cac");
    const report = evaluateComponentCoverage("khue-van-cac", expectedPartIds, records);
    expect(report.ok).toBe(true);
    expect(report.totalParts).toBe(10);
    expect(report.auditedParts).toBe(10);
    expect(report.coverageRatio).toBe(1);
    expect(report.allPartsScanned).toBe(true);
    expect(report.allPartsAccepted).toBe(false);
    expect(report.noDetailNeededParts).toBe(1);
    expect(report.acceptedParts).toBe(6);
    expect(report.needsDetailParts).toBe(3);
    expect(report.needsResearchParts).toBe(0);
    const needsDetail = report.records
      .filter((r) => r.coverageStatus === "needs_detail")
      .map((r) => r.partId)
      .sort();
    expect(needsDetail).toEqual(["lowerRoof", "roofOrnaments", "upperRoof"]);
    for (const r of report.records) {
      expect(r.criteria).toHaveLength(6);
    }
  });
});
