import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  fetchPolyHavenMaterial,
  pickPolyHavenUrls,
  shouldDownloadArm,
  type FetchLike,
  type PolyHavenFiles,
} from "../src/fetch-cc0";
import { loadMaterialsManifest } from "../src/schema";
import { materialsYamlPath } from "../src/paths";
import type { MaterialSpec } from "../src/schema";

const manifest = loadMaterialsManifest(materialsYamlPath("chua-mot-cot"));
const baseSpec = manifest.materials[0]!;

function specWithAsset(assetId: string): MaterialSpec {
  return {
    ...baseSpec,
    source: { kind: "polyhaven", assetId },
  };
}

function mapVariants(file: string) {
  return {
    "1k": {
      jpg: { url: `https://dl.test/${file}.jpg`, size: 3 },
    },
  };
}

const ARM_ONLY_FILES: PolyHavenFiles = {
  Diffuse: mapVariants("albedo"),
  nor_gl: mapVariants("normal"),
  arm: mapVariants("arm"),
};

const FULL_FILES: PolyHavenFiles = {
  Diffuse: mapVariants("albedo"),
  nor_gl: mapVariants("normal"),
  AO: mapVariants("ao"),
  Rough: mapVariants("rough"),
  arm: mapVariants("arm"),
};

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function fakeFetch(files: PolyHavenFiles): FetchLike {
  return async (input) => {
    const url = String(input);
    if (url.includes("/files/")) return jsonResponse(files);
    if (url.includes("/info/")) {
      return jsonResponse({ name: "Test Asset", authors: { Tester: "Tester" } });
    }
    return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
  };
}

describe("Poly Haven URL picking with ARM-only assets", () => {
  it("picks the arm url when ao and roughness maps are absent", () => {
    const urls = pickPolyHavenUrls(ARM_ONLY_FILES);
    expect(urls.albedo).toBe("https://dl.test/albedo.jpg");
    expect(urls.normal).toBe("https://dl.test/normal.jpg");
    expect(urls.normalConvention).toBe("opengl");
    expect(urls.ao).toBeNull();
    expect(urls.roughness).toBeNull();
    expect(urls.arm).toBe("https://dl.test/arm.jpg");
    expect(shouldDownloadArm(urls)).toBe(true);
  });

  it("does not request arm when both ao and roughness are present", () => {
    const urls = pickPolyHavenUrls(FULL_FILES);
    expect(urls.ao).toBe("https://dl.test/ao.jpg");
    expect(urls.roughness).toBe("https://dl.test/rough.jpg");
    expect(shouldDownloadArm(urls)).toBe(false);
  });

  it("still requests arm when only one of ao or roughness is missing", () => {
    const partial: PolyHavenFiles = {
      Diffuse: mapVariants("albedo"),
      nor_gl: mapVariants("normal"),
      AO: mapVariants("ao"),
      arm: mapVariants("arm"),
    };
    const urls = pickPolyHavenUrls(partial);
    expect(urls.ao).not.toBeNull();
    expect(urls.roughness).toBeNull();
    expect(shouldDownloadArm(urls)).toBe(true);
  });
});

describe("fetchPolyHavenMaterial downloads the combined ARM map", () => {
  it("writes arm.jpg when the asset only offers arm", async () => {
    const rawDir = mkdtempSync(path.join(os.tmpdir(), "timber-arm-"));
    try {
      const result = await fetchPolyHavenMaterial(
        "chua-mot-cot",
        specWithAsset("arm_only_asset"),
        fakeFetch(ARM_ONLY_FILES),
        { rawDir },
      );
      const files = readdirSync(rawDir).sort();
      expect(files).toEqual(["albedo.jpg", "arm.jpg", "normal.jpg"]);
      expect(existsSync(path.join(rawDir, "arm.jpg"))).toBe(true);
      expect(existsSync(path.join(rawDir, "ao.jpg"))).toBe(false);
      expect(existsSync(path.join(rawDir, "roughness.jpg"))).toBe(false);
      expect(result.files.some((file) => file.endsWith("arm.jpg"))).toBe(true);
      expect(result.credit).toMatchObject({
        assetId: "arm_only_asset",
        name: "Test Asset",
        authors: "Tester",
        license: "CC0",
      });
    } finally {
      rmSync(rawDir, { recursive: true, force: true });
    }
  });

  it("skips arm when separate ao and roughness maps exist", async () => {
    const rawDir = mkdtempSync(path.join(os.tmpdir(), "timber-full-"));
    try {
      await fetchPolyHavenMaterial(
        "chua-mot-cot",
        specWithAsset("full_asset"),
        fakeFetch(FULL_FILES),
        { rawDir },
      );
      const files = readdirSync(rawDir).sort();
      expect(files).toEqual(["albedo.jpg", "ao.jpg", "normal.jpg", "roughness.jpg"]);
      expect(existsSync(path.join(rawDir, "arm.jpg"))).toBe(false);
    } finally {
      rmSync(rawDir, { recursive: true, force: true });
    }
  });
});
