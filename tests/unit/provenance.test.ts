import { describe, expect, it } from "vitest";
import { getBuilding } from "@/lib/data/load";
import { getPartsForMonument, PARTS, type PartId, type PartInfo } from "@/geometry/parts";
import {
  getMonumentManifest,
  MonumentManifestSchema,
} from "@/lib/monumentManifest";
import { epistemicTierCounts, partEpistemicDetails } from "@/lib/epistemicProvenance";
import { partProvenance, provenanceCounts } from "@/lib/provenance";

const ALL_PARTS = Object.keys(PARTS) as PartId[];

describe("provenance derivation", () => {
  it("matches the 2/8/3 split from the data for Chùa Một Cột", () => {
    const building = getBuilding();
    const groups = {
      sourced: ALL_PARTS.filter((id) => partProvenance(id, building) === "sourced"),
      partial: ALL_PARTS.filter((id) => partProvenance(id, building) === "partial"),
      estimated: ALL_PARTS.filter((id) => partProvenance(id, building) === "estimated"),
    };
    expect(groups.sourced.sort()).toEqual(["beams", "steps"].sort());
    expect(groups.partial.sort()).toEqual(
      ["columns", "dauDao", "pillar", "pond", "roofFrame", "roofTiles", "struts", "walls"].sort(),
    );
    expect(groups.estimated.sort()).toEqual(
      ["floorFrame", "gate", "ridgeOrnament"].sort(),
    );
  });

  it("counts 2 sourced, 8 partial and 3 estimated", () => {
    expect(provenanceCounts()).toEqual({
      sourced: 2,
      partial: 8,
      estimated: 3,
    });
  });

  it("is derived from the union of paramKeys and extraParamKeys, not a hard-coded part list", () => {
    const building = structuredClone(getBuilding());
    // Flip every estimated parameter of a partial part to sourced: struts
    // becomes sourced.
    for (const key of [...PARTS.struts.paramKeys, ...(PARTS.struts.extraParamKeys ?? [])]) {
      if (building.params[key].status === "estimated") {
        building.params[key].status = "sourced";
      }
    }
    expect(partProvenance("struts", building)).toBe("sourced");

    // Flip every pillar parameter (including extraParamKeys) to estimated:
    // pillar becomes estimated.
    for (const key of [...PARTS.pillar.paramKeys, ...(PARTS.pillar.extraParamKeys ?? [])]) {
      building.params[key].status = "estimated";
    }
    expect(partProvenance("pillar", building)).toBe("estimated");

    // Mixing one sourced back in makes it partial.
    building.params["pillar.height"].status = "sourced";
    expect(partProvenance("pillar", building)).toBe("partial");
  });
});

describe("vacuous sourced bug (Khuê Văn Các)", () => {
  const kvcParts = getPartsForMonument("khue-van-cac") as unknown as Record<string, PartInfo>;
  const building = getBuilding("khue-van-cac");
  const kvcId = (id: string): PartId => id as unknown as PartId;

  it("never returns sourced for a part whose paramKeys list is empty", () => {
    expect(kvcParts.lowerBeams?.paramKeys).toEqual([]);
    expect(kvcParts.galleryFloor?.paramKeys).toEqual([]);
    expect(kvcParts.sunWindows?.paramKeys).toEqual([]);
    expect(partProvenance(kvcId("lowerBeams"), building, kvcParts)).toBe("estimated");
    expect(partProvenance(kvcId("galleryFloor"), building, kvcParts)).toBe("estimated");
    expect(partProvenance(kvcId("sunWindows"), building, kvcParts)).toBe("partial");
  });

  it("returns estimated when both paramKeys and extraParamKeys are empty", () => {
    const lowerBeams = kvcParts.lowerBeams;
    expect(lowerBeams).toBeDefined();
    const emptyParts = {
      ...kvcParts,
      lowerBeams: {
        ...(lowerBeams as PartInfo),
        paramKeys: [],
        extraParamKeys: [],
      },
    };
    expect(partProvenance(kvcId("lowerBeams"), building, emptyParts)).toBe("estimated");
  });

  it("has no Khuê Văn Các part vacuously sourced", () => {
    for (const id of Object.keys(kvcParts)) {
      const tier = partProvenance(kvcId(id), building, kvcParts);
      if (tier === "sourced") {
        const info = kvcParts[id] as PartInfo;
        const keys = [...info.paramKeys, ...(info.extraParamKeys ?? [])];
        expect(keys.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("3-tier epistemic provenance", () => {
  it("populates Extended Matrix + CRMdig paradata on every Khuê Văn Các part", () => {
    const manifest = getMonumentManifest("khue-van-cac");
    for (const part of manifest.parts) {
      const provenance = part.epistemicProvenance;
      expect(provenance, `part ${part.id}`).toBeDefined();
      if (provenance === undefined) continue;
      if (provenance.tier === "observed_geometry") {
        expect(provenance.extendedMatrix).toBe("US");
        expect(provenance.crmDig).toBe("D11");
        expect(provenance.evidencePhotoIds.length).toBeGreaterThan(0);
      } else if (provenance.tier === "architectural_inference") {
        expect(provenance.extendedMatrix).toBe("USVs");
        expect(provenance.crmDig).toBe("D3");
      } else {
        expect(provenance.extendedMatrix).toBe("USVn");
        expect(provenance.crmDig).toBe("D10");
      }
    }
  });

  it("rejects a tier / Extended Matrix mismatch in the manifest schema", () => {
    const raw = structuredClone(getMonumentManifest("khue-van-cac"));
    const first = raw.parts[0];
    if (first?.epistemicProvenance !== undefined) {
      first.epistemicProvenance = {
        ...first.epistemicProvenance,
        tier: "observed_geometry",
        extendedMatrix: "USVn",
        crmDig: "D10",
      };
    }
    expect(() => MonumentManifestSchema.parse(raw)).toThrow(/must map to US\/D11/);
  });

  it("rejects observed_geometry without an evidence photo in the manifest schema", () => {
    const raw = structuredClone(getMonumentManifest("khue-van-cac"));
    const first = raw.parts[0];
    if (first?.epistemicProvenance !== undefined) {
      first.epistemicProvenance = { ...first.epistemicProvenance, evidencePhotoIds: [] };
    }
    expect(() => MonumentManifestSchema.parse(raw)).toThrow(/evidence photo/);
  });

  it("counts detail epistemic tiers and exposes per-part detail paradata", () => {
    const counts = epistemicTierCounts("khue-van-cac");
    expect(counts.observed_geometry).toBeGreaterThanOrEqual(2);
    expect(counts.architectural_inference).toBeGreaterThanOrEqual(1);
    expect(counts.ai_detail).toBeGreaterThanOrEqual(4);
    const wallDetails = partEpistemicDetails("khue-van-cac", "upperWalls");
    expect(wallDetails.map((detail) => detail.id)).toEqual(
      expect.arrayContaining(["hoanh-phi-plaques", "cau-doi-couplets"]),
    );
    for (const detail of wallDetails) {
      if (detail.tier === "plaque_decal") {
        expect(detail.epistemicProvenance?.tier).not.toBe("ai_detail");
      }
    }
  });
});
