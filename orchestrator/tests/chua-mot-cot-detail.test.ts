import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { evaluateDetailManifest } from "../src/detail/audit.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

describe("Chùa Một Cột Stage 6.5 detail manifest", () => {
  it("passes every gate D0..D8 with exhaustive 13-part coverage", () => {
    const manifest = JSON.parse(
      readFileSync(join(repoRoot, "data", "monuments", "chua-mot-cot.detail.json"), "utf8"),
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
      readFileSync(join(repoRoot, "data", "monuments", "chua-mot-cot.overlays.json"), "utf8"),
    ) as {
      modelRotationY: number;
      overlays: {
        id: string;
        kind: string;
        hostPartIds: string[];
        placements: { id: string; position: number[]; normal: number[] }[];
      }[];
    };
    expect(overlays.modelRotationY).toBeCloseTo(Math.PI, 12);
    expect(overlays.overlays.map((overlay) => overlay.id)).toEqual([
      "pond-hoa-chanh-panels",
      "stair-cheek-reliefs",
      "hoanh-phi-lien-hoa-dai",
      "cau-doi-front-columns",
    ]);
    const pond = overlays.overlays[0];
    expect(pond?.kind).toBe("planar_panels");
    // One textured panel per recessed parapet bay pocket: 9 + 9 + 9 + 8 = 35.
    expect(pond?.placements).toHaveLength(35);
    // Bay pocket glazed plates sit at ±7.765 m; panels 2 mm proud at ±7.767 m.
    for (const placement of pond?.placements ?? []) {
      const axis = placement.normal.findIndex((value) => Math.abs(value) > 0.5);
      expect(Math.abs(placement.position[axis] ?? 0)).toBeCloseTo(7.767, 3);
    }
    const plaque = overlays.overlays.find((overlay) => overlay.id === "hoanh-phi-lien-hoa-dai");
    expect(plaque?.placements).toHaveLength(1);
    expect(plaque?.placements[0]?.position[2]).toBeCloseTo(-1.282, 3);
    const couplets = overlays.overlays.find((overlay) => overlay.id === "cau-doi-front-columns");
    expect(couplets?.placements).toHaveLength(2);
    expect(couplets?.placements.map((placement) => placement.position[0]).sort()).toEqual([
      -0.85, 0.85,
    ]);
  });
});
