import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  BuildingSchema,
  ChuaMotCotBuildingSchema,
  ParamSchema,
  SourceSchema,
  SourcesSchema,
  TargetParamsSchema,
  classifyProvenance,
  createBuildingSchema,
  summarizeProvenance,
  type Param,
} from "../src/schema";
import { checkCrossReferences, type CandidateBuilding } from "../src/validate";

const validParam = {
  value: 1.2,
  unit: "m",
  sourceIds: ["nhandan-2010"],
  status: "sourced",
};

const validSources = [
  {
    id: "nhandan-2010",
    title: "Tòa sen Một Cột",
    publisher: "Nhân Dân",
    date: "2010-08-04",
    url: "https://nhandan.vn/toa-sen-mot-cot-post498677.html",
  },
  {
    id: "tienphong-2012",
    title: "Kiến trúc Chùa Một Cột độc đáo nhất châu Á",
    publisher: "Tiền Phong",
    url: "https://tienphong.vn/van-nghe/596048/Kien-truc-Chua-Mot-Cot-doc-dao-nhat-chau-A-tpol.html",
  },
];

describe("Zod schema", () => {
  it("accepts a sourced parameter without a note", () => {
    const result = ParamSchema.safeParse(validParam);
    expect(result.success).toBe(true);
  });

  it("requires a bilingual note for estimated parameters", () => {
    const missingNote = ParamSchema.safeParse({
      ...validParam,
      status: "estimated",
    });
    expect(missingNote.success).toBe(false);
    if (!missingNote.success) {
      expect(missingNote.error.issues[0]?.message).toContain(
        "bilingual note",
      );
    }

    const withNote = ParamSchema.safeParse({
      ...validParam,
      status: "estimated",
      note: {
        vi: "Ước tính từ ảnh tư liệu.",
        en: "Estimated from archival photograph.",
      },
    });
    expect(withNote.success).toBe(true);
  });

  it("rejects an empty sourceIds array and invalid unit", () => {
    expect(
      ParamSchema.safeParse({ ...validParam, sourceIds: [] }).success,
    ).toBe(false);
    expect(
      ParamSchema.safeParse({ ...validParam, unit: "cm" }).success,
    ).toBe(false);
  });

  it("validates source URLs and rejects duplicate source ids", () => {
    expect(SourceSchema.safeParse(validSources[0]).success).toBe(true);
    expect(
      SourceSchema.safeParse({
        ...validSources[0],
        url: "not-a-url",
      }).success,
    ).toBe(false);
    expect(SourcesSchema.safeParse(validSources).success).toBe(true);
    expect(
      SourcesSchema.safeParse([validSources[0], validSources[0]]).success,
    ).toBe(false);
  });

  it("validates target-params declarations with unique keys", () => {
    expect(
      TargetParamsSchema.safeParse([
        { key: "pillar.diameter", unit: "m" },
        { key: "roof.slopes", unit: "count" },
      ]).success,
    ).toBe(true);
    expect(
      TargetParamsSchema.safeParse([
        { key: "pillar.diameter", unit: "m" },
        { key: "pillar.diameter", unit: "m" },
      ]).success,
    ).toBe(false);
  });

  it("validates a generic multi-monument building", () => {
    const result = BuildingSchema.safeParse({
      id: "khue-van-cac",
      name: { vi: "Khuê Văn Các", en: "Constellation of Literature Pavilion" },
      params: { "base.side": validParam },
    });
    expect(result.success).toBe(true);
  });

  it("enforces declared param keys with createBuildingSchema", () => {
    const schema = createBuildingSchema(["pillar.diameter", "roof.slopes"]);
    expect(
      schema.safeParse({
        id: "demo",
        name: { vi: "Demo", en: "Demo" },
        params: { "pillar.diameter": validParam },
      }).success,
    ).toBe(false);
    expect(
      schema.safeParse({
        id: "demo",
        name: { vi: "Demo", en: "Demo" },
        params: {
          "pillar.diameter": validParam,
          "roof.slopes": { ...validParam, value: 4, unit: "count" },
        },
      }).success,
    ).toBe(true);
  });

  it("matches the real timber/data fixtures when present", () => {
    const buildingPath = fileURLToPath(
      new URL("../../../timber/data/chua-mot-cot.json", import.meta.url),
    );
    const sourcesPath = fileURLToPath(
      new URL("../../../timber/data/sources.json", import.meta.url),
    );
    if (!existsSync(buildingPath) || !existsSync(sourcesPath)) return;

    const building = JSON.parse(readFileSync(buildingPath, "utf8"));
    const sources = JSON.parse(readFileSync(sourcesPath, "utf8"));

    expect(ChuaMotCotBuildingSchema.safeParse(building).success).toBe(true);
    expect(SourcesSchema.safeParse(sources).success).toBe(true);
  });
});

describe("provenance classification", () => {
  const param = (status: Param["status"], sourceIds: string[]): Param => ({
    value: 1,
    unit: "m",
    sourceIds,
    status,
    ...(status === "estimated"
      ? { note: { vi: "Ước tính", en: "Estimated" } }
      : {}),
  });

  it("classifies sourced / partial / estimated", () => {
    expect(classifyProvenance(param("sourced", ["a", "b"]))).toBe("sourced");
    expect(classifyProvenance(param("sourced", ["a"]))).toBe("partial");
    expect(classifyProvenance(param("estimated", ["a"]))).toBe("estimated");
  });

  it("summarizes percentages across parameters", () => {
    const summary = summarizeProvenance({
      params: {
        a: param("sourced", ["a", "b"]),
        b: param("sourced", ["a"]),
        c: param("estimated", ["a"]),
        d: param("estimated", ["a"]),
      },
    });
    expect(summary.total).toBe(4);
    expect(summary.sourced).toBe(1);
    expect(summary.partial).toBe(1);
    expect(summary.estimated).toBe(2);
    expect(summary.sourcedPercent).toBe(25);
    expect(summary.partialPercent).toBe(25);
    expect(summary.estimatedPercent).toBe(50);
  });
});

describe("cross-reference checks", () => {
  const targetParams = [
    { key: "pillar.diameter", unit: "m" as const },
    { key: "roof.slopes", unit: "count" as const },
  ];

  const building: CandidateBuilding = {
    id: "demo",
    name: { vi: "Demo", en: "Demo" },
    params: {
      "pillar.diameter": {
        value: 1.2,
        unit: "m",
        sourceIds: ["nhandan-2010"],
        status: "sourced",
      },
      "roof.slopes": {
        value: 4,
        unit: "count",
        sourceIds: ["nhandan-2010"],
        status: "sourced",
      },
    },
  };

  it("accepts a valid building", () => {
    expect(
      checkCrossReferences({
        monumentId: "demo",
        targetParams,
        sources: validSources,
        building,
      }),
    ).toEqual([]);
  });

  it("flags unknown sourceIds and missing bilingual notes", () => {
    const broken: CandidateBuilding = {
      ...building,
      params: {
        ...building.params,
        "pillar.diameter": {
          ...building.params["pillar.diameter"],
          sourceIds: ["does-not-exist"],
        },
        "roof.slopes": {
          ...building.params["roof.slopes"],
          status: "estimated",
        },
      },
    };
    const errors = checkCrossReferences({
      monumentId: "demo",
      targetParams,
      sources: validSources,
      building: broken,
    });
    expect(
      errors.some(
        (error) =>
          error.path === "params.pillar.diameter.sourceIds[0]" &&
          error.message.includes("unknown sourceId"),
      ),
    ).toBe(true);
    expect(
      errors.some(
        (error) =>
          error.path === "params.roof.slopes.note" &&
          error.message.includes("bilingual note"),
      ),
    ).toBe(true);
  });

  it("flags duplicate source ids and missing/unexpected target keys", () => {
    const errors = checkCrossReferences({
      monumentId: "demo",
      targetParams,
      sources: [validSources[0], validSources[0]],
      building: {
        ...building,
        params: {
          "pillar.diameter": building.params["pillar.diameter"],
          "extra.param": building.params["roof.slopes"],
        },
      },
    });
    expect(
      errors.some(
        (error) =>
          error.path === "sources[1].id" &&
          error.message.includes("duplicate source id"),
      ),
    ).toBe(true);
    expect(
      errors.some(
        (error) =>
          error.path === "params.roof.slopes" &&
          error.message.includes("missing target parameter"),
      ),
    ).toBe(true);
    expect(
      errors.some(
        (error) =>
          error.path === "params.extra.param" &&
          error.message.includes("unexpected parameter"),
      ),
    ).toBe(true);
  });
});
