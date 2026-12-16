import { describe, expect, it } from "vitest";
import type { Chunk } from "../src/clean";
import {
  classifyProvenance,
  type Param,
  type Source,
  type TargetParam,
} from "../src/schema";
import { validateExtracted } from "../src/validate";

const sources: Source[] = [
  {
    id: "nhandan-2010",
    title: "Tòa sen Một Cột",
    publisher: "Nhân Dân",
    date: "2010-08-04",
    url: "https://nhandan.vn/toa-sen-mot-cot-post498677.html",
  },
  {
    id: "bpl-2021",
    title: "Ngôi chùa mang khát vọng hạnh phúc dài lâu",
    publisher: "Báo Pháp Luật",
    date: "2021-10-10",
    url: "https://baophapluat.vn/ngoi-chua-mang-khat-vong-hanh-phuc-dai-lau-post416440.html",
  },
];

const targetParams: TargetParam[] = [
  { key: "pillar.diameter", unit: "m" },
  { key: "roof.slopes", unit: "count" },
];

const chunks: Chunk[] = [
  {
    sourceId: "nhandan-2010",
    chunkIndex: 0,
    text: "Cột đá trung tâm có đường kính 1,2 m. Phương đình có 8 cột gỗ và bốn mái. Ngôi chùa có bốn mái cong.",
  },
];

const validExtractedParams: Record<string, unknown> = {
  "pillar.diameter": {
    value: 1.2,
    unit: "m",
    sourceIds: ["nhandan-2010"],
    status: "sourced",
    evidenceQuotes: [
      {
        sourceId: "nhandan-2010",
        quote: "Cột đá trung tâm có đường kính 1,2 m",
      },
    ],
  },
  "roof.slopes": {
    value: 4,
    unit: "count",
    sourceIds: ["nhandan-2010", "bpl-2021"],
    status: "estimated",
    note: {
      vi: "Ước tính từ mô tả bốn mái trong bài báo.",
      en: "Estimated from the four-roof description in the article.",
    },
  },
};

function validate(
  extractedParams: Record<string, unknown> = validExtractedParams,
  inputChunks: Chunk[] | undefined = chunks,
) {
  return validateExtracted({
    monument: { id: "demo", name: { vi: "Demo", en: "Demo" } },
    targetParams,
    sources,
    extractedParams,
    chunks: inputChunks,
  });
}

describe("provenance tiers", () => {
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
});

describe("validateExtracted", () => {
  it("passes a valid extracted payload and strips audit quotes", () => {
    const result = validate();
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.building?.params["pillar.diameter"]).toEqual({
      value: 1.2,
      unit: "m",
      sourceIds: ["nhandan-2010"],
      status: "sourced",
    });
    expect(result.building?.params["pillar.diameter"]).not.toHaveProperty(
      "evidenceQuotes",
    );
    expect(result.building?.params["roof.slopes"].note).toEqual(
      validExtractedParams["roof.slopes"] &&
        (validExtractedParams["roof.slopes"] as { note: unknown }).note,
    );
  });

  it("fails on unknown sourceIds", () => {
    const result = validate({
      ...validExtractedParams,
      "pillar.diameter": {
        ...(validExtractedParams["pillar.diameter"] as Record<string, unknown>),
        sourceIds: ["missing-source"],
      },
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some(
        (error) =>
          error.path === "params.pillar.diameter.sourceIds[0]" &&
          error.message.includes("unknown sourceId"),
      ),
    ).toBe(true);
  });

  it("fails when an estimated parameter lacks a bilingual note", () => {
    const result = validate({
      ...validExtractedParams,
      "roof.slopes": {
        value: 4,
        unit: "count",
        sourceIds: ["nhandan-2010"],
        status: "estimated",
      },
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some(
        (error) =>
          error.path === "params.roof.slopes.note" &&
          error.message.includes("bilingual note"),
      ),
    ).toBe(true);
  });

  it("fails when a target parameter is missing", () => {
    const { "roof.slopes": _omit, ...partial } = validExtractedParams;
    const result = validate(partial);
    expect(result.ok).toBe(false);
    expect(
      result.errors.some((error) => error.path.includes("roof.slopes")),
    ).toBe(true);
  });

  it("fails when a sourced parameter has no evidence quote", () => {
    const result = validate({
      ...validExtractedParams,
      "pillar.diameter": {
        value: 1.2,
        unit: "m",
        sourceIds: ["nhandan-2010"],
        status: "sourced",
      },
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some(
        (error) =>
          error.path === "params.pillar.diameter.evidenceQuotes" &&
          error.message.includes("evidence quote"),
      ),
    ).toBe(true);
  });

  it("passes when a sourced parameter has a numeric quote plus a contextual quote", () => {
    const result = validate({
      ...validExtractedParams,
      "pillar.diameter": {
        ...(validExtractedParams["pillar.diameter"] as Record<string, unknown>),
        evidenceQuotes: [
          {
            sourceId: "nhandan-2010",
            quote: "Cột đá trung tâm có đường kính 1,2 m",
          },
          {
            sourceId: "nhandan-2010",
            quote: "Ngôi chùa có bốn mái cong.",
          },
        ],
      },
    });
    expect(result.ok).toBe(true);
  });

  it("fails when all evidence quotes lack a numeric value", () => {
    const result = validate({
      ...validExtractedParams,
      "pillar.diameter": {
        ...(validExtractedParams["pillar.diameter"] as Record<string, unknown>),
        evidenceQuotes: [
          {
            sourceId: "nhandan-2010",
            quote: "Ngôi chùa có bốn mái cong.",
          },
        ],
      },
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some(
        (error) =>
          error.path === "params.pillar.diameter.evidenceQuotes" &&
          error.message.includes("numeric value"),
      ),
    ).toBe(true);
  });

  it("fails when an evidence quote is not verbatim in the chunk", () => {
    const result = validate({
      ...validExtractedParams,
      "pillar.diameter": {
        ...(validExtractedParams["pillar.diameter"] as Record<string, unknown>),
        evidenceQuotes: [
          {
            sourceId: "nhandan-2010",
            quote: "Cột đá có đường kính 99 m",
          },
        ],
      },
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some(
        (error) =>
          error.path === "params.pillar.diameter.evidenceQuotes[0].quote" &&
          error.message.includes("not found verbatim"),
      ),
    ).toBe(true);
  });

  it("fails on unexpected parameter keys", () => {
    const result = validate({
      ...validExtractedParams,
      "extra.param": {
        value: 1,
        unit: "m",
        sourceIds: ["nhandan-2010"],
        status: "sourced",
        evidenceQuotes: [
          { sourceId: "nhandan-2010", quote: "Cột đá trung tâm có đường kính 1,2 m" },
        ],
      },
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some(
        (error) =>
          error.path === "params.extra.param" &&
          error.message.includes("unexpected parameter"),
      ),
    ).toBe(true);
  });

  it("fails when sources.json has an invalid URL", () => {
    const result = validateExtracted({
      monument: { id: "demo", name: { vi: "Demo", en: "Demo" } },
      targetParams,
      sources: [
        ...sources,
        {
          id: "bad-url",
          title: "Bad",
          publisher: "Bad",
          url: "not-a-url",
        },
      ],
      extractedParams: validExtractedParams,
      chunks,
    });
    expect(result.ok).toBe(false);
    expect(
      result.errors.some((error) => error.path.startsWith("sources.")),
    ).toBe(true);
  });
});
