import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ACTIVE_MONUMENT,
  MONUMENT_REGISTRY,
  MonumentEntrySchema,
  MonumentRegistrySchema,
  getHeritageModelUrl,
  getHeritageTextureDir,
  getModelUrl,
  getMonument,
  listMonuments,
} from "@/lib/monument";
import { BuildingSchema, MonumentIdSchema } from "@/lib/data/schema";

const root = path.resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "..",
  "..",
);
const registryFile = path.join(root, "data", "monuments.json");

function rawRegistry(): unknown {
  return JSON.parse(readFileSync(registryFile, "utf8"));
}

describe("monument manifest", () => {
  it("validates data/monuments.json against MonumentRegistrySchema", () => {
    const parsed = MonumentRegistrySchema.parse(rawRegistry());
    expect(parsed.activeMonument).toBe("chua-mot-cot");
    expect(parsed.monuments.map((monument) => monument.id)).toEqual([
      "chua-mot-cot",
      "khue-van-cac",
      "thap-rua",
    ]);
    expect(MONUMENT_REGISTRY).toEqual(parsed);
  });

  it("exposes the active monument from the registry", () => {
    expect(ACTIVE_MONUMENT.id).toBe("chua-mot-cot");
    expect(ACTIVE_MONUMENT.slug).toBe("chua-mot-cot");
    expect(ACTIVE_MONUMENT.name).toEqual({
      vi: "Chùa Một Cột",
      en: "One Pillar Pagoda",
    });
    expect(ACTIVE_MONUMENT.location.vi).toBe("Hà Nội");
    expect(ACTIVE_MONUMENT.partIds).toHaveLength(13);
    expect(ACTIVE_MONUMENT.heritageSculptPartIds).toEqual([
      "ridgeOrnament",
      "dauDao",
    ]);
    expect(ACTIVE_MONUMENT.modelRotationY).toBeCloseTo(Math.PI, 12);
    expect(listMonuments()[0]).toEqual(ACTIVE_MONUMENT);
    expect(listMonuments()).toHaveLength(3);
  });

  it("registers Khue Van Cac with its ten parts and roof sculpt", () => {
    const khue = getMonument("khue-van-cac");
    expect(khue.slug).toBe("khue-van-cac");
    expect(khue.name).toEqual({
      vi: "Khuê Văn Các",
      en: "Constellation of Literature Pavilion",
    });
    expect(khue.partIds).toHaveLength(10);
    expect(khue.heritageSculptPartIds).toEqual(["roofOrnaments"]);
    expect(khue.modelRotationY).toBeCloseTo(Math.PI, 12);
    expect(khue.manifest).toBe("monuments/khue-van-cac.manifest.json");
    expect(khue.groundY).toBe(0);
    expect(getModelUrl(khue, "plinth")).toBe("/models/khue-van-cac/plinth.glb");
    expect(getHeritageModelUrl(khue, "roofOrnaments")).toBe(
      "/models/khue-van-cac/heritage/roofOrnaments.glb",
    );
  });

  it("builds model, heritage model and heritage texture paths", () => {
    expect(getModelUrl(ACTIVE_MONUMENT, "pillar")).toBe(
      "/models/chua-mot-cot/pillar.glb",
    );
    expect(getHeritageModelUrl(ACTIVE_MONUMENT, "dauDao")).toBe(
      "/models/chua-mot-cot/heritage/dauDao.glb",
    );
    expect(getHeritageTextureDir(ACTIVE_MONUMENT)).toBe(
      "/textures/heritage/chua-mot-cot",
    );
  });

  it("registers Thap Rua with its ten parts and roof finial sculpt", () => {
    const thapRua = getMonument("thap-rua");
    expect(thapRua.slug).toBe("thap-rua");
    expect(thapRua.name).toEqual({ vi: "Tháp Rùa", en: "Turtle Tower" });
    expect(thapRua.partIds).toHaveLength(10);
    expect(thapRua.heritageSculptPartIds).toEqual(["roofFinials"]);
    expect(thapRua.modelRotationY).toBeCloseTo(Math.PI, 12);
    expect(thapRua.manifest).toBe("monuments/thap-rua.manifest.json");
    expect(getModelUrl(thapRua, "curvedRoof")).toBe("/models/thap-rua/curvedRoof.glb");
    expect(getHeritageModelUrl(thapRua, "roofFinials")).toBe(
      "/models/thap-rua/heritage/roofFinials.glb",
    );
    expect(getHeritageTextureDir(thapRua)).toBe("/textures/heritage/thap-rua");
  });

  it("getMonument returns a known entry and throws for an unknown id", () => {
    expect(getMonument("chua-mot-cot")).toBe(ACTIVE_MONUMENT);
    expect(getMonument("khue-van-cac").id).toBe("khue-van-cac");
    expect(getMonument("thap-rua").id).toBe("thap-rua");
    expect(() => getMonument("not-a-monument")).toThrow(
      /Unknown monument "not-a-monument"/,
    );
    expect(() => getMonument("not-a-monument")).toThrow(/chua-mot-cot/);
  });

  it("accepts valid kebab-case slugs and rejects invalid ones", () => {
    for (const slug of ["chua-mot-cot", "khue-van-cac", "thap-rua", "a1"]) {
      expect(MonumentIdSchema.parse(slug)).toBe(slug);
    }
    for (const bad of ["Chua-Mot-Cot", "chua_mot_cot", "-chua", "chua-", "a--b", ""]) {
      expect(() => MonumentIdSchema.parse(bad)).toThrow();
    }
  });

  it("BuildingSchema accepts any valid monument slug id", () => {
    const building = JSON.parse(
      readFileSync(path.join(root, "data", "chua-mot-cot.json"), "utf8"),
    ) as Record<string, unknown>;
    expect(BuildingSchema.parse({ ...building, id: "khue-van-cac" }).id).toBe(
      "khue-van-cac",
    );
    expect(() => BuildingSchema.parse({ ...building, id: "Bad_Id" })).toThrow();
  });

  it("rejects a registry whose activeMonument is missing or ids collide", () => {
    const base = rawRegistry() as {
      activeMonument: string;
      monuments: Record<string, unknown>[];
    };
    expect(() =>
      MonumentRegistrySchema.parse({ ...base, activeMonument: "not-a-monument" }),
    ).toThrow(/activeMonument/);
    expect(() =>
      MonumentRegistrySchema.parse({
        ...base,
        monuments: [...base.monuments, ...base.monuments],
      }),
    ).toThrow(/duplicate monument id/);
  });

  it("rejects a monument entry with duplicate parts or unknown heritage sculpt", () => {
    const entry = ACTIVE_MONUMENT;
    expect(() =>
      MonumentEntrySchema.parse({ ...entry, partIds: ["pillar", "pillar"] }),
    ).toThrow(/duplicate part id/);
    expect(() =>
      MonumentEntrySchema.parse({
        ...entry,
        heritageSculptPartIds: ["notAPart"],
      }),
    ).toThrow(/not listed in partIds/);
  });
});
