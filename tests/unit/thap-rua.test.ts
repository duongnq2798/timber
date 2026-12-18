import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { getBuilding } from "@/lib/data/load";
import { getMonument, listMonuments } from "@/lib/monument";
import { getMonumentManifest, MonumentManifestSchema } from "@/lib/monumentManifest";
import { presetFraming } from "@/scene/camera";

const expectedParts = {
  lakeWater: 1,
  turtleIslet: 1,
  basePlinth: 1,
  tier1Arcade: 1,
  tier1Balustrade: 1,
  tier2Arcade: 1,
  tier2Balustrade: 1,
  tier3Chamber: 1,
  curvedRoof: 1,
  roofFinials: 1,
};

const root = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "..");

function parseGlb(file: string): {
  json: {
    materials?: { name?: string }[];
    nodes?: unknown[];
    meshes?: { primitives: { attributes: Record<string, number> }[] }[];
  };
} {
  const buffer = readFileSync(file);
  expect(buffer.readUInt32LE(0), file).toBe(0x46546c67);
  expect(buffer.readUInt32LE(4), file).toBe(2);
  const jsonLength = buffer.readUInt32LE(12);
  return {
    json: JSON.parse(buffer.subarray(20, 20 + jsonLength).toString("utf8")),
  };
}

describe("Tháp Rùa integration", () => {
  it("parses its building data and manifest against the shared schemas", () => {
    const building = getBuilding("thap-rua");
    expect(building.id).toBe("thap-rua");
    expect(building.params["tier1.length"].value).toBe(6.28);
    expect(building.params["overall.height"].value).toBe(8.8);

    const manifest = getMonumentManifest("thap-rua");
    expect(manifest.parts).toHaveLength(10);
    expect(manifest.parts.map((part) => part.id)).toEqual([
      "lakeWater",
      "turtleIslet",
      "basePlinth",
      "tier1Arcade",
      "tier1Balustrade",
      "tier2Arcade",
      "tier2Balustrade",
      "tier3Chamber",
      "curvedRoof",
      "roofFinials",
    ]);
    expect(manifest.cameraPresets.map((preset) => preset.id)).toEqual([
      "hero",
      "roof",
      "tier1Arcade",
      "tier3Chamber",
    ]);
    for (const preset of manifest.cameraPresets) {
      if (preset.id === "hero") {
        expect(preset.label).toEqual({ vi: "Toàn cảnh", en: "Overview" });
        continue;
      }
      const part = manifest.parts.find((candidate) => candidate.id === preset.partId);
      expect(part, preset.id).toBeDefined();
      expect(preset.label).toEqual(part?.label);
    }
  });

  it("gives every part 3-tier epistemic provenance and a contiguous assembly", () => {
    const manifest = getMonumentManifest("thap-rua");
    for (const part of manifest.parts) {
      expect(part.epistemicProvenance, part.id).toBeDefined();
    }
    const stageIds = manifest.assembly.stages.map((stage) => stage.id);
    expect(stageIds).toEqual(manifest.parts.map((part) => part.id));
    for (const stage of manifest.assembly.stages) {
      expect(stage.parts).toEqual([stage.id]);
      expect(stage.label.vi).not.toBe(stage.label.en);
      expect(stage.caption.vi).not.toBe(stage.caption.en);
    }
  });

  it("registers Tháp Rùa as the third live monument and frames its presets", () => {
    expect(listMonuments().map((monument) => monument.id)).toEqual([
      "chua-mot-cot",
      "khue-van-cac",
      "thap-rua",
    ]);
    const entry = getMonument("thap-rua");
    expect(entry.partIds).toHaveLength(10);
    expect(entry.heritageSculptPartIds).toEqual(["roofFinials"]);
    for (const preset of ["hero", "roof", "tier1Arcade", "tier3Chamber"]) {
      for (const aspect of [1440 / 900, 375 / 667]) {
        const framing = presetFraming(preset, aspect, { monumentId: "thap-rua" });
        expect(framing.position).toHaveLength(3);
        expect(framing.target).toHaveLength(3);
        expect(framing.fov).toBeGreaterThan(0);
      }
    }
    const portrait = presetFraming("hero", 375 / 667, { monumentId: "thap-rua" });
    const landscape = presetFraming("hero", 1440 / 900, { monumentId: "thap-rua" });
    const target = landscape.target;
    const dist = (p: number[]) => Math.hypot(p[0] - target[0], p[1] - target[1], p[2] - target[2]);
    expect(dist(portrait.position)).toBeGreaterThan(dist(landscape.position));
  });

  it("ships all ten CAD GLBs, the blueprint, the heritage sculpt and PBR maps", () => {
    const modelsDir = path.join(root, "public", "models", "thap-rua");
    const builderOut = path.join(root, "model-builder", "out", "thap-rua");
    const expected: Record<string, string[]> = {
      lakeWater: ["pond_water"],
      turtleIslet: ["glazed_green"],
      basePlinth: ["limestone"],
      tier1Arcade: ["lime_plaster"],
      tier1Balustrade: ["brick_tread"],
      tier2Arcade: ["lime_plaster"],
      tier2Balustrade: ["lime_plaster"],
      tier3Chamber: ["lime_plaster"],
      curvedRoof: ["lime_plaster", "terracotta_tile"],
      roofFinials: ["limestone"],
    };
    for (const [id, materials] of Object.entries(expected)) {
      const file = path.join(modelsDir, `${id}.glb`);
      expect(existsSync(file), id).toBe(true);
      expect(statSync(file).size).toBe(
        statSync(path.join(builderOut, "parts", `${id}.glb`)).size,
      );
      const { json } = parseGlb(file);
      expect((json.materials ?? []).map((m) => m.name).sort(), id).toEqual([...materials].sort());
      for (const mesh of json.meshes ?? []) {
        const attributes = mesh.primitives[0]?.attributes ?? {};
        expect(attributes.POSITION, id).toBeTypeOf("number");
        expect(attributes.NORMAL, id).toBeTypeOf("number");
        expect(attributes.TEXCOORD_0, id).toBeTypeOf("number");
        expect(attributes.TANGENT, id).toBeTypeOf("number");
      }
    }
    expect(readFileSync(path.join(modelsDir, "blueprint.svg"), "utf8")).toContain("<svg");
    const heritage = path.join(modelsDir, "heritage", "roofFinials.glb");
    expect(existsSync(heritage)).toBe(true);
    expect(statSync(heritage).size).toBeLessThanOrEqual(500 * 1024);
    const heritageJson = parseGlb(heritage).json;
    expect((heritageJson.materials ?? []).map((m) => m.name)).toEqual(["limestone"]);
  });

  it("keeps the total Tháp Rùa heritage payload within 5.0 MB", () => {
    const modelsDir = path.join(root, "public", "models", "thap-rua");
    const textureDir = path.join(root, "public", "textures", "heritage", "thap-rua");
    let total = 0;
    for (const entry of ["lakeWater", "turtleIslet", "basePlinth", "tier1Arcade", "tier1Balustrade", "tier2Arcade", "tier2Balustrade", "tier3Chamber", "curvedRoof", "roofFinials"]) {
      total += statSync(path.join(modelsDir, `${entry}.glb`)).size;
    }
    total += statSync(path.join(modelsDir, "heritage", "roofFinials.glb")).size;
    for (const name of readdirSync(textureDir)) {
      if (name.endsWith(".webp")) total += statSync(path.join(textureDir, name)).size;
    }
    for (const name of readdirSync(path.join(textureDir, "details"))) {
      if (name.endsWith(".webp")) total += statSync(path.join(textureDir, "details", name)).size;
    }
    expect(total).toBeLessThanOrEqual(5_000_000);
    expect(total).toBeGreaterThan(500_000);
  });

  it("ships the detail manifest and declarative overlays for the plaque and reliefs", () => {
    const detail = JSON.parse(
      readFileSync(path.join(root, "data", "monuments", "thap-rua.detail.json"), "utf8"),
    ) as {
      monument: string;
      finishTab: string;
      items: { id: string; partId: string; tier: string }[];
      componentCoverage: { partId: string }[];
    };
    expect(detail.monument).toBe("thap-rua");
    expect(detail.finishTab).toBe("heritage");
    expect(detail.componentCoverage.map((record) => record.partId).sort()).toEqual(
      Object.keys(expectedParts).sort(),
    );
    expect(detail.items.map((item) => item.id)).toContain("quy-son-thap-plaque");

    const overlays = JSON.parse(
      readFileSync(path.join(root, "data", "monuments", "thap-rua.overlays.json"), "utf8"),
    ) as {
      monument: string;
      overlays: { id: string; placements: { id: string; position: number[] }[] }[];
    };
    expect(overlays.monument).toBe("thap-rua");
    const plaque = overlays.overlays.find((overlay) => overlay.id === "quy-son-thap-plaque");
    expect(plaque?.placements).toHaveLength(1);
    expect(plaque?.placements[0]?.position[0]).toBeCloseTo(-1.002, 3);
    const reliefs = overlays.overlays.find((overlay) => overlay.id === "gothic-arch-relief-panels");
    expect(reliefs?.placements).toHaveLength(20);
  });
});

describe("Tháp Rùa manifest schema", () => {
  it("rejects invented camera preset labels", () => {
    const raw = JSON.parse(
      readFileSync(path.join(root, "data", "monuments", "thap-rua.manifest.json"), "utf8"),
    ) as { cameraPresets: Record<string, unknown>[] };
    const presets = raw.cameraPresets.map((preset) =>
      preset.id === "roof"
        ? { ...preset, label: { vi: "Nóc rồng", en: "Dragon roof" } }
        : preset,
    );
    expect(() => MonumentManifestSchema.parse({ ...raw, cameraPresets: presets })).toThrow(
      /label must match part/,
    );
  });
});
