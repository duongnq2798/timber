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
    images?: { mimeType?: string }[];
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
    expect(building.params["tier1.height"].value).toBe(2.2);
    expect(building.params["tier2.height"].value).toBe(2.16);
    expect(building.params["tier3.height"].value).toBe(2.38);
    expect(building.params["roof.height"].value).toBe(0.68);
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

    // Hero frames the -Z long face (plaque + oculus) with the -X side door in view.
    const hero = presetFraming("hero", 1440 / 900, { monumentId: "thap-rua" });
    expect(hero.position[0]).toBeLessThan(0);
    expect(hero.position[2]).toBeLessThan(-1);
    expect(Math.abs(hero.target[0])).toBeLessThan(0.5);
    expect(Math.abs(hero.target[2])).toBeLessThan(0.5);
    const heroViewAngleFromMinusZ = Math.atan2(
      hero.target[0] - hero.position[0],
      hero.target[2] - hero.position[2],
    );
    expect(Math.abs(heroViewAngleFromMinusZ)).toBeLessThan(Math.PI / 4);
  });

  it("ships all ten CAD GLBs, the blueprint, the heritage sculpt and PBR maps", () => {
    const modelsDir = path.join(root, "public", "models", "thap-rua");
    const builderOut = path.join(root, "model-builder", "out", "thap-rua");
    const expected: Record<string, string[]> = {
      lakeWater: ["pond_water"],
      turtleIslet: ["glazed_green"],
      basePlinth: ["limestone"],
      tier1Arcade: ["lime_plaster"],
      tier1Balustrade: ["lime_plaster"],
      tier2Arcade: ["lime_plaster"],
      tier2Balustrade: ["lime_plaster"],
      tier3Chamber: ["lime_plaster", "terracotta_tile"],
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
    expect(statSync(heritage).size).toBeLessThanOrEqual(120 * 1024);
    const heritageJson = parseGlb(heritage).json;
    expect((heritageJson.materials ?? []).map((m) => m.name)).toEqual(["limestone"]);
    const dragon = path.join(modelsDir, "heritage", "roofDragon.glb");
    expect(existsSync(dragon)).toBe(true);
    expect(statSync(dragon).size).toBeLessThanOrEqual(450 * 1024);
    const dragonJson = parseGlb(dragon).json;
    expect((dragonJson.materials ?? []).map((m) => m.name)).toEqual(["Material_0"]);
    expect(dragonJson.images?.map((image) => image.mimeType)).toEqual([
      "image/jpeg",
      "image/jpeg",
      "image/jpeg",
    ]);
  });

  it("keeps the total Tháp Rùa heritage payload within 5.0 MB", () => {
    const modelsDir = path.join(root, "public", "models", "thap-rua");
    const textureDir = path.join(root, "public", "textures", "heritage", "thap-rua");
    let total = 0;
    for (const entry of ["lakeWater", "turtleIslet", "basePlinth", "tier1Arcade", "tier1Balustrade", "tier2Arcade", "tier2Balustrade", "tier3Chamber", "curvedRoof", "roofFinials"]) {
      total += statSync(path.join(modelsDir, `${entry}.glb`)).size;
    }
    total += statSync(path.join(modelsDir, "heritage", "roofFinials.glb")).size;
    total += statSync(path.join(modelsDir, "heritage", "roofDragon.glb")).size;
    for (const name of readdirSync(textureDir)) {
      if (name.endsWith(".webp")) total += statSync(path.join(textureDir, name)).size;
    }
    for (const name of readdirSync(path.join(textureDir, "details"))) {
      if (name.endsWith(".webp")) total += statSync(path.join(textureDir, "details", name)).size;
    }
    expect(total).toBeLessThanOrEqual(5_000_000);
    expect(total).toBeGreaterThan(500_000);
  });

  it("ships the detail manifest and declarative overlay for the -Z plaque only", () => {
    const photos = JSON.parse(
      readFileSync(path.join(root, "data", "research", "thap-rua", "photos.json"), "utf8"),
    ) as { photos: { id: string }[] };
    const photoIds = new Set(photos.photos.map((photo) => photo.id));

    const detail = JSON.parse(
      readFileSync(path.join(root, "data", "monuments", "thap-rua.detail.json"), "utf8"),
    ) as {
      monument: string;
      finishTab: string;
      items: { id: string; partId: string; tier: string; referencePhotoIds: string[] }[];
      componentCoverage: {
        partId: string;
        referencePhotoIds: string[];
        coverageStatus: string;
        criteria: { criterion: string; status: string; score: number }[];
      }[];
    };
    expect(detail.monument).toBe("thap-rua");
    expect(detail.finishTab).toBe("heritage");
    expect(detail.componentCoverage.map((record) => record.partId).sort()).toEqual(
      Object.keys(expectedParts).sort(),
    );
    expect(detail.items.map((item) => item.id)).toEqual([
      "quy-son-thap-plaque",
      "roof-finials-ceramic-dragons",
    ]);
    for (const item of detail.items) {
      expect(item.referencePhotoIds.length).toBeGreaterThan(0);
      for (const id of item.referencePhotoIds) expect(photoIds.has(id), id).toBe(true);
    }
    for (const record of detail.componentCoverage) {
      expect(record.referencePhotoIds.length, record.partId).toBeGreaterThan(0);
      for (const id of record.referencePhotoIds) expect(photoIds.has(id), id).toBe(true);
      expect(record.criteria).toHaveLength(6);
    }

    const manifest = getMonumentManifest("thap-rua");
    for (const part of manifest.parts) {
      for (const id of part.epistemicProvenance?.evidencePhotoIds ?? []) {
        expect(photoIds.has(id), `${part.id}: ${id}`).toBe(true);
      }
    }
    const serialized = JSON.stringify({ detail, manifest });
    for (const stale of ["tr-1", "tr-3", "tr-4", "gothic-arch-relief"]) {
      expect(serialized, stale).not.toContain(stale);
    }

    const overlays = JSON.parse(
      readFileSync(path.join(root, "data", "monuments", "thap-rua.overlays.json"), "utf8"),
    ) as {
      monument: string;
      overlays: {
        id: string;
        placements: {
          id: string;
          position: number[];
          rotation: number[];
          normal: number[];
          width: number;
          height: number;
        }[];
      }[];
    };
    expect(overlays.monument).toBe("thap-rua");
    expect(overlays.overlays.map((overlay) => overlay.id)).toEqual([
      "quy-son-thap-plaque",
      "roof-finials-ceramic-dragons",
    ]);
    const plaque = overlays.overlays[0];
    expect(plaque?.placements).toHaveLength(1);
    const placement = plaque?.placements[0];
    expect(placement?.position).toEqual([0, 7.165, -1.002]);
    expect(placement?.normal).toEqual([0, 0, -1]);
    expect(placement?.rotation[0]).toBeCloseTo(0, 9);
    expect(placement?.rotation[1]).toBeCloseTo(Math.PI, 5);
    expect(placement?.rotation[2]).toBeCloseTo(0, 9);
    // Centred on the -Z belvedere drum face (2.00 m wide, y 6.79–7.54), 2 mm proud,
    // directly above the oculus at y = 5.84.
    expect(Math.abs(placement?.position[0] ?? 1)).toBeLessThan(0.01);
    expect(placement?.position[1] ?? 0).toBeGreaterThan(6.79);
    expect(placement?.position[1] ?? 0).toBeLessThan(7.54);
    expect(placement?.position[1] ?? 0).toBeGreaterThan(5.84);
    expect(placement?.position[2] ?? 0).toBeCloseTo(-1.002, 3);
    expect(placement?.width ?? 0).toBeLessThanOrEqual(2);
    expect((placement?.height ?? 0) <= 7.54 - 6.79).toBe(true);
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
