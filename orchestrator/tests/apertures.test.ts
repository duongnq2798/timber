import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { apertureGate } from "../src/silhouette/apertures.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

describe("Tháp Rùa GLB aperture proportions", () => {
  it("matches all 32 photo aperture marks with zero failures", () => {
    const results = apertureGate(repoRoot, "thap-rua");
    expect(results).toHaveLength(32);
    const failed = results.filter((entry) => !entry.ok);
    expect(failed).toEqual([]);
  });
});
