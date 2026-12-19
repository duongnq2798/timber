import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { evaluateDetailManifest } from "../src/detail/audit.js";
import { runSilhouetteGate } from "../src/silhouette/gate.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

describe("Tháp Rùa Stage 6.5 detail manifest", () => {
  it("validates every D0..D8 gate with exhaustive 10-part coverage and honest scan grades", () => {
    const manifest = JSON.parse(
      readFileSync(join(repoRoot, "data", "monuments", "thap-rua.detail.json"), "utf8"),
    );
    const result = evaluateDetailManifest(manifest, {
      baseDir: repoRoot,
      requireAllAccepted: false,
    });
    expect(manifest.componentCoverage).toHaveLength(10);
    expect(result.totalTriangles).toBeLessThanOrEqual(25000);
    expect(result.gates.map((gate) => gate.id)).toEqual(
      expect.arrayContaining([
        "D0_exhaustive_part_coverage",
        "D1_triangle_budget",
        "D2_instancing_and_shadow",
        "D3_reference_grounding",
        "D4_asset_paths",
        "D5_criteria_completeness",
        "D6_no_base_geometry_blocker",
        "D7_epistemic_provenance",
        "D8_instance_consistency",
      ]),
    );
    const gates = new Map(result.gates.map((gate) => [gate.id, gate]));
    for (const id of [
      "D0_exhaustive_part_coverage",
      "D5_criteria_completeness",
      "D7_epistemic_provenance",
      "D8_instance_consistency",
    ]) {
      expect(gates.get(id)?.passed, id).toBe(true);
    }
    expect(gates.get("D0_exhaustive_part_coverage")?.detail).toContain("10/10 parts audited");
    expect(gates.get("D6_no_base_geometry_blocker")?.passed).toBe(false);
    expect(
      result.issues.every((issue) => issue.includes("needs_cad_rebuild")),
    ).toBe(true);
  });

  it("ships declarative overlays grounded in the modelRotationY = PI world frame", () => {
    const overlays = JSON.parse(
      readFileSync(join(repoRoot, "data", "monuments", "thap-rua.overlays.json"), "utf8"),
    ) as {
      modelRotationY: number;
      overlays: { id: string; hostPartIds: string[]; placements: { position: number[] }[] }[];
    };
    expect(overlays.modelRotationY).toBeCloseTo(Math.PI, 12);
    expect(overlays.overlays.map((overlay) => overlay.id)).toEqual([
      "quy-son-thap-plaque",
      "roof-finials-ceramic-dragons",
    ]);
    const plaque = overlays.overlays[0]?.placements[0];
    expect(plaque?.position).toEqual([0, 7.165, -1.002]);
  });
});

describe("Tháp Rùa Stage 3.5 silhouette gate", () => {
  it("checks both photo profiles, symmetric walls and sub-millimetre roof seating", async () => {
    const report = await runSilhouetteGate({ monument: "thap-rua", repoRoot });
    expect(report.referenceAvailable).toBe(true);
    expect(report.poses.map(p => p.pose)).toEqual(["front", "side"]);
    expect(report.verdict).toBe("pass");
    expect(report.defects).toEqual([]);
    const roofLift = report.geometryAudits.find(
      (entry) => entry.partId === "curvedRoof" && entry.check === "eave_corner_lift",
    );
    expect(report.geometryAudits.some(a=>a.partId==="basePlinth"&&a.check==="symmetry_x"&&a.ok)).toBe(true);
    expect(roofLift?.ok).toBe(true);
    expect(roofLift?.value).toBeGreaterThan(0);
    const concavity = report.geometryAudits.find(
      (entry) => entry.partId === "curvedRoof" && entry.check === "slope_concavity",
    );
    expect(concavity?.ok).toBe(true);
    for (const entry of report.geometryAudits) {
      if (entry.check === "symmetry_x" || entry.check === "symmetry_z") {
        expect(entry.value, `${entry.partId}/${entry.check}`).toBeLessThan(0.001);
      }
    }
  });
});
