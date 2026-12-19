import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  COMPONENT_CATEGORIES,
  COMPONENT_CATEGORY_CHECKLISTS,
  COMPONENT_CRITERIA_IDS,
  DEFAULT_COMPONENT_ACCEPT_SCORE,
  buildComponentChecklistPrompt,
  evaluateComponentCoverage,
  readDetailComponentCoverage,
  readMonumentPartIds,
  type CategoryCheckResult,
  type ComponentAuditRecord,
  type ComponentCategory,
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

  it("prevents no_detail_needed from bypassing the minimum score", () => {
    const skipped=record("pillars",{coverageStatus:"no_detail_needed",overallScore:4});
    expect(evaluateComponentCoverage("khue-van-cac",["pillars"],[skipped]).ok).toBe(false);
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

  it("injects every mandatory checklist item for the requested category", () => {
    for (const category of COMPONENT_CATEGORIES) {
      const prompt = buildComponentChecklistPrompt(
        "khue-van-cac",
        "lowerRoof",
        ["kvc-photo-roof"],
        category,
      );
      expect(prompt).toContain(`Component category: "${category}"`);
      expect(prompt).toContain('"categoryChecks"');
      for (const item of COMPONENT_CATEGORY_CHECKLISTS[category]) {
        expect(prompt).toContain(item);
      }
    }
  });

  it("omits the category section when no category is passed", () => {
    const prompt = buildComponentChecklistPrompt("khue-van-cac", "plinth", []);
    expect(prompt).not.toContain("Component category");
    expect(prompt).not.toContain("categoryChecks");
  });
});

function categoryChecks(
  category: ComponentCategory,
  overrides: Partial<CategoryCheckResult> = {},
): CategoryCheckResult[] {
  return COMPONENT_CATEGORY_CHECKLISTS[category].map((item) => ({
    item,
    status: "pass",
    note: `${item} verified against reference photos`,
    ...(item === overrides.item ? overrides : {}),
  }));
}

describe("evaluateComponentCoverage category-specific checklists", () => {
  it("passes D5 when a roof record grades all six mandatory roof items", () => {
    const roof = record("lowerRoof", {
      category: "roof",
      categoryChecks: categoryChecks("roof"),
    });
    const report = evaluateComponentCoverage("khue-van-cac", ["lowerRoof"], [roof]);
    expect(report.ok).toBe(true);
    expect(report.gates.find((g) => g.id === "D5_criteria_completeness")?.passed).toBe(true);
    expect(report.records[0].category).toBe("roof");
    expect(report.records[0].categoryChecks).toHaveLength(6);
  });

  it("fails D5 when a roof record omits roof_curvature_concavity", () => {
    const missing = categoryChecks("roof").filter(
      (check) => check.item !== "roof_curvature_concavity",
    );
    const roof = record("lowerRoof", { category: "roof", categoryChecks: missing });
    const report = evaluateComponentCoverage("khue-van-cac", ["lowerRoof"], [roof]);
    expect(report.ok).toBe(false);
    expect(report.gates.find((g) => g.id === "D5_criteria_completeness")?.passed).toBe(false);
    expect(report.issues.some((issue) => issue.includes("roof_curvature_concavity"))).toBe(true);
  });

  it("fails D5 when a roof record omits tile_type_and_laying_pattern", () => {
    const missing = categoryChecks("roof").filter(
      (check) => check.item !== "tile_type_and_laying_pattern",
    );
    const roof = record("upperRoof", { category: "roof", categoryChecks: missing });
    const report = evaluateComponentCoverage("khue-van-cac", ["upperRoof"], [roof]);
    expect(report.ok).toBe(false);
    expect(report.issues.some((issue) => issue.includes("tile_type_and_laying_pattern"))).toBe(true);
  });

  it("fails D5 when a category record has no categoryChecks at all", () => {
    const roof = record("lowerRoof", { category: "roof" });
    const report = evaluateComponentCoverage("khue-van-cac", ["lowerRoof"], [roof]);
    expect(report.ok).toBe(false);
    expect(report.issues.some((issue) => issue.includes('category "roof" missing checklist items'))).toBe(
      true,
    );
  });

  it("fails D5 when an accepted record carries a failing category check", () => {
    const checks = categoryChecks("roof", {
      item: "tile_type_and_laying_pattern",
      status: "fail",
      note: "tile pattern is flat instead of tubular",
    });
    const roof = record("lowerRoof", { category: "roof", categoryChecks: checks });
    const report = evaluateComponentCoverage("khue-van-cac", ["lowerRoof"], [roof]);
    expect(report.ok).toBe(false);
    expect(report.gates.find((g) => g.id === "D5_criteria_completeness")?.passed).toBe(false);
    expect(report.issues.some((issue) => issue.includes("failing categoryChecks"))).toBe(true);
    expect(report.issues.some((issue) => issue.includes("tile_type_and_laying_pattern"))).toBe(true);
  });

  it("allows a failing non-structural category check when the record is not accepted", () => {
    const checks = categoryChecks("base", {
      item: "water_edge_or_ground_contact",
      status: "fail",
      note: "plinth edge shows a 3 mm gap against the paving",
    });
    const plinth = record("plinth", {
      coverageStatus: "needs_detail",
      overallScore: 6.5,
      category: "base",
      categoryChecks: checks,
    });
    const report = evaluateComponentCoverage("khue-van-cac", ["plinth"], [plinth]);
    expect(report.ok).toBe(true);
    expect(report.needsDetailParts).toBe(1);
  });

  it("routes a failing structural category check to needs_cad_rebuild, never needs_detail", () => {
    const checks = categoryChecks("roof", {
      item: "roof_curvature_concavity",
      status: "fail",
      note: "roof sides are straight, no concave sag",
    });
    const routed = record("lowerRoof", {
      coverageStatus: "needs_cad_rebuild",
      overallScore: 6.5,
      category: "roof",
      categoryChecks: checks,
    });
    const report = evaluateComponentCoverage("khue-van-cac", ["lowerRoof"], [routed]);
    expect(report.ok).toBe(true);
    expect(report.needsCadRebuildParts).toBe(1);

    const misrouted = record("lowerRoof", {
      coverageStatus: "needs_detail",
      overallScore: 6.5,
      category: "roof",
      categoryChecks: checks,
    });
    const rejected = evaluateComponentCoverage("khue-van-cac", ["lowerRoof"], [misrouted]);
    expect(rejected.ok).toBe(false);
    expect(
      rejected.issues.some((issue) => issue.includes('(expected "needs_cad_rebuild")')),
    ).toBe(true);
  });

  it("keeps records without a category fully backward compatible", () => {
    const legacy = record("plinth");
    const report = evaluateComponentCoverage("khue-van-cac", ["plinth"], [legacy]);
    expect(report.ok).toBe(true);
    expect(report.records[0].category).toBeUndefined();
    expect(report.records[0].categoryChecks).toBeUndefined();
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
    expect(report.allPartsAccepted).toBe(true);
    expect(report.noDetailNeededParts).toBe(1);
    expect(report.acceptedParts).toBe(9);
    expect(report.needsDetailParts).toBe(0);
    expect(report.needsResearchParts).toBe(0);
    const needsDetail = report.records
      .filter((r) => r.coverageStatus === "needs_detail")
      .map((r) => r.partId)
      .sort();
    expect(needsDetail).toEqual([]);
    for (const r of report.records) {
      expect(r.criteria).toHaveLength(6);
    }
  });
});
