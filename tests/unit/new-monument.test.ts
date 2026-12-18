import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { scaffoldMonument } from "../../scripts/new-monument.mjs";
import { MonumentManifestSchema } from "@/lib/monumentManifest";

function tempRoot(): string {
  return mkdtempSync(path.join(tmpdir(), "new-monument-"));
}

describe("scripts/new-monument.mjs", () => {
  it("creates the scaffold directories and template YAML/JSON files", () => {
    const root = tempRoot();
    const result = scaffoldMonument("khue-van-cac", root);
    const expected = [
      "data/monuments/khue-van-cac.json",
      "data/monuments/khue-van-cac.manifest.json",
      "texture-pipeline/SOURCES/khue-van-cac/sculpts.yaml",
      "texture-pipeline/SOURCES/khue-van-cac/raw-sculpts/README.md",
      "texture-pipeline/SOURCES/khue-van-cac/ref-crops/README.md",
    ];
    expect(result.created).toEqual(expected);
    expect(result.skipped).toEqual([]);

    const entry = JSON.parse(
      readFileSync(path.join(root, "data/monuments/khue-van-cac.json"), "utf8"),
    ) as {
      id: string;
      assets: { modelsBase: string };
      manifest: string;
    };
    expect(entry.id).toBe("khue-van-cac");
    expect(entry.assets.modelsBase).toBe("/models/khue-van-cac");
    expect(entry.manifest).toBe("monuments/khue-van-cac.manifest.json");

    const rawManifest = JSON.parse(
      readFileSync(
        path.join(root, "data/monuments/khue-van-cac.manifest.json"),
        "utf8",
      ),
    ) as unknown;
    const manifest = MonumentManifestSchema.parse(rawManifest);
    expect(manifest.id).toBe("khue-van-cac");
    expect(manifest.parts.map((part) => part.id)).toEqual(["pillar"]);
    expect(manifest.cameraPresets[0]?.framingMode).toBe("fixed");
    expect(manifest.cameraPresets[0]?.fixedPose?.position).toHaveLength(3);

    const yaml = readFileSync(
      path.join(root, "texture-pipeline/SOURCES/khue-van-cac/sculpts.yaml"),
      "utf8",
    );
    expect(yaml).toContain("monument: khue-van-cac");
    expect(yaml).toContain("kind: anchor");
    expect(yaml).toContain("mode: text-to-3d");
  });

  it("never overwrites existing files on a second run", () => {
    const root = tempRoot();
    scaffoldMonument("thap-rua", root);
    const yamlPath = path.join(
      root,
      "texture-pipeline/SOURCES/thap-rua/sculpts.yaml",
    );
    writeFileSync(yamlPath, "custom: true\n");
    const second = scaffoldMonument("thap-rua", root);
    expect(second.created).toEqual([]);
    expect(second.skipped).toHaveLength(5);
    expect(readFileSync(yamlPath, "utf8")).toBe("custom: true\n");
  });

  it("rejects invalid monument slugs", () => {
    const root = tempRoot();
    expect(() => scaffoldMonument("Thap_Rua", root)).toThrow(/Invalid monument id/);
    expect(() => scaffoldMonument("", root)).toThrow(/Invalid monument id/);
  });
});
