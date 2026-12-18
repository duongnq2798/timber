import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { evaluateDetailManifest } from "../src/detail/audit.js";
import { runSilhouetteGate } from "../src/silhouette/gate.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

describe("Tháp Rùa Stage 6.5 detail manifest", () => {
  it("passes every gate D0..D8 with exhaustive 10-part coverage", () => {
    const manifest = JSON.parse(
      readFileSync(join(repoRoot, "data", "monuments", "thap-rua.detail.json"), "utf8"),
    );
    const result = evaluateDetailManifest(manifest, {
      baseDir: repoRoot,
      requireAllAccepted: true,
    });
    expect(result.issues).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.totalTriangles).toBeLessThanOrEqual(25000);
    expect(result.gates.map((gate) => gate.id)).toEqual(
      expect.arrayContaining([
        "D0_exhaustive_part_coverage",
        "D5_criteria_completeness",
        "D7_epistemic_provenance",
        "D8_instance_consistency",
      ]),
    );
    expect(result.gates.every((gate) => gate.passed)).toBe(true);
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
      "gothic-arch-relief-panels",
    ]);
    const reliefs = overlays.overlays[1];
    expect(reliefs?.placements).toHaveLength(20);
    expect(reliefs?.hostPartIds).toEqual(["tier1Arcade", "tier2Arcade"]);
  });
});

describe("Tháp Rùa Stage 3.5 silhouette gate", () => {
  it("passes with zero defects and sub-millimetre bilateral symmetry", async () => {
    const report = await runSilhouetteGate({ monument: "thap-rua", repoRoot });
    expect(report.verdict).toBe("pass");
    expect(report.defects).toEqual([]);
    const roofLift = report.geometryAudits.find(
      (entry) => entry.partId === "curvedRoof" && entry.check === "eave_corner_lift",
    );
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
