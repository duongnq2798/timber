import { describe, expect, it } from "vitest";
import { countLintDefects, formatLintFeedback } from "../src/feedback";
import type { LintReportSummary } from "../src/types";

function cleanReport(): LintReportSummary {
  return {
    monument: "chua-mot-cot",
    ok: true,
    datums: [
      { name: "waterZ", declared: 0, expected: 0, tolerance: 1e-6, ok: true },
      { name: "ridgeZ", declared: 7.9, expected: 7.9, tolerance: 1e-6, ok: true },
    ],
    contactGraph: {
      required: [{ a: "beams", b: "columns", kind: "FlushContact", ok: true }],
      forbidden: [{ a: "steps", b: "walls", kind: null, ok: true }],
      intersecting: [],
      nearGaps: [],
      connectivity: { connected: true, reached: ["beams", "columns"], missing: [] },
      ok: true,
    },
    strict: {
      ok: true,
      parts: {
        beams: {
          watertight: true,
          nonManifoldEdges: 0,
          boundaryEdges: 0,
          components: 1,
          verts: 10,
          tris: 12,
          size: [1, 1, 1],
          bboxMin: [0, 0, 0],
          bboxMax: [1, 1, 1],
        },
      },
    },
    dimensions: [{ name: "pillar.height", expected: 4, actual: 4, tolerance: 0.001, ok: true }],
  };
}

function failingReport(): LintReportSummary {
  return {
    ...cleanReport(),
    ok: false,
    datums: [
      { name: "waterZ", declared: 0, expected: 0, tolerance: 1e-6, ok: true },
      { name: "ridgeZ", declared: 7.1, expected: 7.9, tolerance: 0.01, ok: false },
    ],
    contactGraph: {
      required: [
        { a: "beams", b: "columns", kind: "FlushContact", ok: true },
        { a: "columns", b: "floorFrame", kind: "FlushContact", ok: false },
      ],
      forbidden: [{ a: "steps", b: "walls", kind: null, ok: false }],
      intersecting: [{ a: "gate", b: "steps", kind: "FlushContact", ok: false }],
      nearGaps: [],
      connectivity: { connected: false, reached: ["pond"], missing: ["roofTiles"] },
      ok: false,
    },
    strict: {
      ok: false,
      parts: {
        beams: {
          watertight: true,
          nonManifoldEdges: 0,
          boundaryEdges: 0,
          components: 1,
          verts: 10,
          tris: 12,
          size: [1, 1, 1],
          bboxMin: [0, 0, 0],
          bboxMax: [1, 1, 1],
        },
        dauDao: {
          watertight: false,
          nonManifoldEdges: 2,
          boundaryEdges: 4,
          components: 4,
          verts: 8,
          tris: 9,
          size: [1, 1, 1],
          bboxMin: [0, 0, 0],
          bboxMax: [1, 1, 1],
        },
      },
    },
    dimensions: [
      { name: "pillar.height", expected: 4, actual: 4, tolerance: 0.001, ok: true },
      { name: "ridge.height", expected: 7.9, actual: 7.1, tolerance: 0.01, ok: false },
    ],
    budget: { meshes: { count: 30, max: 20, ok: false } },
    totalGlbBytes: 250000,
    maxGlbBytes: 200000,
  };
}

describe("formatLintFeedback v3_anchored", () => {
  it("is the default mode", () => {
    const report = failingReport();
    expect(formatLintFeedback(report)).toBe(formatLintFeedback(report, "v3_anchored"));
  });

  it("states fixed target and current value with signed delta for every datum", () => {
    const text = formatLintFeedback(failingReport(), "v3_anchored");
    expect(text).toContain("Datum chain, bottom to top (ok = matches target):");
    expect(text).toContain(
      "[ok] waterZ: target 0 m (fixed spec, do not chase the other number); " +
        "current parameters give 0 m (off by 0 m)",
    );
    expect(text).toContain(
      "[FAIL] ridgeZ: target 7.9 m (fixed spec, do not chase the other number); " +
        "current parameters give 7.1 m (off by -0.8 m, tolerance 0.01 m)",
    );
  });

  it("formats positive deltas with a plus sign", () => {
    const report = cleanReport();
    report.datums = [
      { name: "eaveZ", declared: 6.75, expected: 6.4, tolerance: 0.01, ok: false },
    ];
    report.ok = false;
    const text = formatLintFeedback(report, "v3_anchored");
    expect(text).toContain("current parameters give 6.75 m (off by +0.35 m, tolerance 0.01 m)");
  });

  it("lists contact graph failures, watertight parts, dimensions and budget", () => {
    const text = formatLintFeedback(failingReport(), "v3_anchored");
    expect(text).toContain("Contact graph: FAIL");
    expect(text).toContain("[FAIL] required contact missing: columns -> floorFrame (FlushContact)");
    expect(text).toContain("[FAIL] forbidden contact present: steps -> walls (no-contact)");
    expect(text).toContain("[FAIL] parts intersect: gate -> steps (FlushContact)");
    expect(text).toContain("[FAIL] connectivity: parts not connected to root: roofTiles");
    expect(text).toContain("Watertight parts: FAIL (1/2 parts)");
    expect(text).toContain(
      "[FAIL] dauDao: watertight=false, nonManifoldEdges=2, boundaryEdges=4, components=4",
    );
    expect(text).toContain("Dimensions: FAIL (1/2 failing)");
    expect(text).toContain(
      "[FAIL] ridge.height: target 7.9 m, actual 7.1 m (off by -0.8 m, tolerance 0.01 m)",
    );
    expect(text).toContain("Budget: FAIL (glb 250000/200000 bytes)");
    expect(text).toContain("[FAIL] meshes: over budget");
    expect(text).toContain("[FAIL] glb bytes 250000 > max 200000");
  });

  it("reports a clean report as PASS with every section ok", () => {
    const text = formatLintFeedback(cleanReport(), "v3_anchored");
    expect(text).toContain("status: PASS (0 defects)");
    expect(text).toContain("Contact graph: ok (1 required, 1 forbidden)");
    expect(text).toContain("Watertight parts: ok (1 parts)");
    expect(text).toContain("Dimensions: ok (1/1)");
    expect(text).toContain("Budget: ok (no glb size reported)");
    expect(text).not.toContain("[FAIL]");
  });

  it("appends raw output truncated to the limit", () => {
    const raw = "x".repeat(5000);
    const text = formatLintFeedback(cleanReport(), "v3_anchored", raw);
    expect(text).toContain("Raw output (truncated):");
    expect(text).toContain("[truncated]");
    expect(text.length).toBeLessThan(5000);
  });

  it("lists blocking lint findings and ignores warnings", () => {
    const report = cleanReport();
    report.lint = {
      ok: true,
      findings: [
        { code: "FLOATING_SHELL", message: "warn only", part: "dauDao", severity: "warn" },
      ],
    };
    expect(formatLintFeedback(report, "v3_anchored")).not.toContain("Lint findings");
    report.lint = {
      ok: false,
      findings: [
        { code: "BAD_CONTACT", message: "gap is too wide", part: "gate", severity: "error" },
      ],
    };
    const text = formatLintFeedback(report, "v3_anchored");
    expect(text).toContain("Lint findings: 1 blocking");
    expect(text).toContain("[error] BAD_CONTACT (gate): gap is too wide");
  });

  it("reminds the CAD agent to keep the entry axis clear when entryClearance fails", () => {
    const report = cleanReport();
    report.ok = false;
    (report as unknown as { entryClearance: unknown }).entryClearance = {
      ok: false,
      zones: [
        {
          id: "stair-entry",
          declared: { id: "stair-entry", min: [0, 0, 0], max: [1, 1, 1] },
          expected: { id: "stair-entry", min: [0, 0, 0], max: [1, 1, 1] },
          matchesData: true,
          blockers: ["pillar"],
          ok: false,
        },
      ],
    };
    const text = formatLintFeedback(report, "v3_anchored");
    expect(text).toContain("Entry clearance: FAIL");
    expect(text).toContain("[FAIL] stair-entry blocked: pillar");
    expect(text).toContain("Do not place a pillar, wall or prop on the entry axis");
  });

  it("reminds the CAD agent to trim beams flush inside the gable when parts intersect", () => {
    const text = formatLintFeedback(failingReport(), "v3_anchored");
    expect(text).toContain("Trim beams flush inside the gable face");
  });

  it("omits the CAD guidance when entry clearance passes and nothing intersects", () => {
    const report = cleanReport();
    (report as unknown as { entryClearance: unknown }).entryClearance = {
      ok: true,
      zones: [{ id: "stair-entry", ok: true, blockers: [] }],
    };
    const text = formatLintFeedback(report, "v3_anchored");
    expect(text).not.toContain("Entry clearance");
    expect(text).not.toContain("Trim beams flush inside the gable face");
  });
});

describe("formatLintFeedback other modes", () => {
  it("v1_raw returns rawOutput verbatim when given", () => {
    const raw = "RAW LINT OUTPUT {\"ok\":false}";
    expect(formatLintFeedback(failingReport(), "v1_raw", raw)).toBe(raw);
  });

  it("v1_raw falls back to pretty JSON of the report", () => {
    const report = failingReport();
    const text = formatLintFeedback(report, "v1_raw");
    expect(JSON.parse(text)).toEqual(report);
  });

  it("v2_compact produces a short failure-only summary", () => {
    const text = formatLintFeedback(failingReport(), "v2_compact");
    expect(text.split("\n")[0]).toBe("lint FAIL (9 defects) monument=chua-mot-cot");
    expect(text).toContain("ridgeZ target 7.9 got 7.1 (off -0.8)");
    expect(text).toContain("required columns -> floorFrame (FlushContact)");
    expect(text).toContain("forbidden steps -> walls (no-contact)");
    expect(text).toContain("watertight: FAIL dauDao(nm=2,be=4)");
    expect(text).toContain("ridge.height target 7.9 got 7.1");
    expect(text).toContain("budget: FAIL");
    expect(text).not.toContain("fixed spec, do not chase the other number");
  });

  it("v2_compact says PASS for a clean report", () => {
    const text = formatLintFeedback(cleanReport(), "v2_compact");
    expect(text.split("\n")[0]).toBe("lint PASS (0 defects) monument=chua-mot-cot");
    expect(text).toContain("datums: 2/2 ok");
    expect(text).toContain("contacts: ok");
    expect(text).toContain("watertight: ok");
    expect(text).toContain("dimensions: 1/1 ok");
    expect(text).toContain("budget: ok");
  });
});

describe("countLintDefects", () => {
  it("returns 0 for a clean report", () => {
    expect(countLintDefects(cleanReport())).toBe(0);
  });

  it("counts every failure category of the failing report", () => {
    // 1 datum + 1 dimension + 1 required + 1 forbidden + 1 intersecting + 1 missing part
    // + 1 non-watertight part + 2 budget issues = 9
    expect(countLintDefects(failingReport())).toBe(9);
  });

  it("does not count warn or info lint findings", () => {
    const report = cleanReport();
    report.lint = {
      ok: true,
      findings: [
        { code: "W", message: "warn", severity: "warn" },
        { code: "I", message: "info", severity: "info" },
      ],
    };
    expect(countLintDefects(report)).toBe(0);
  });

  it("counts error findings and a lint.ok=false with no blocking findings", () => {
    const report = cleanReport();
    report.lint = {
      ok: false,
      findings: [{ code: "E", message: "err", severity: "error" }],
    };
    expect(countLintDefects(report)).toBe(1);
    report.lint = {
      ok: false,
      findings: [{ code: "W", message: "warn", severity: "warn" }],
    };
    expect(countLintDefects(report)).toBe(1);
  });

  it("counts near gaps and a disconnected graph without missing list", () => {
    const report = cleanReport();
    report.contactGraph = {
      ...report.contactGraph,
      nearGaps: [{ a: "a", b: "b", kind: "FlushContact", ok: false }],
      connectivity: { connected: false, reached: [], missing: [] },
      ok: false,
    };
    expect(countLintDefects(report)).toBe(2);
  });

  it("counts a failing report with no countable sub-defect as one", () => {
    const report = cleanReport();
    report.ok = false;
    expect(countLintDefects(report)).toBe(1);
  });

  it("counts glb size overrun and boolean budget flags", () => {
    const report = cleanReport();
    report.totalGlbBytes = 100;
    report.maxGlbBytes = 50;
    expect(countLintDefects(report)).toBe(1);
    report.totalGlbBytes = 50;
    report.budget = { ok: false };
    expect(countLintDefects(report)).toBe(1);
    report.budget = { ok: true };
    expect(countLintDefects(report)).toBe(0);
  });
});
