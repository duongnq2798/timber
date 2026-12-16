import { describe, expect, it } from "vitest";
import { getBuilding } from "@/lib/data/load";
import { PARTS, type PartId } from "@/geometry/parts";
import { partProvenance, provenanceCounts } from "@/lib/provenance";

const ALL_PARTS = Object.keys(PARTS) as PartId[];

describe("provenance derivation", () => {
  it("matches the 5/5/3 split from the data", () => {
    const building = getBuilding();
    const groups = {
      sourced: ALL_PARTS.filter((id) => partProvenance(id, building) === "sourced"),
      partial: ALL_PARTS.filter((id) => partProvenance(id, building) === "partial"),
      estimated: ALL_PARTS.filter((id) => partProvenance(id, building) === "estimated"),
    };
    expect(groups.sourced.sort()).toEqual(
      ["beams", "columns", "pillar", "steps", "walls"].sort(),
    );
    expect(groups.partial.sort()).toEqual(
      ["dauDao", "pond", "roofFrame", "roofTiles", "struts"].sort(),
    );
    expect(groups.estimated.sort()).toEqual(
      ["floorFrame", "gate", "ridgeOrnament"].sort(),
    );
  });

  it("counts 5 sourced, 5 partial and 3 estimated", () => {
    expect(provenanceCounts()).toEqual({
      sourced: 5,
      partial: 5,
      estimated: 3,
    });
  });

  it("is derived from parameter statuses, not a hard-coded part list", () => {
    const building = structuredClone(getBuilding());
    // Flip every estimated parameter of a partial part to sourced: struts
    // becomes sourced.
    for (const key of PARTS.struts.paramKeys) {
      if (building.params[key].status === "estimated") {
        building.params[key].status = "sourced";
      }
    }
    expect(partProvenance("struts", building)).toBe("sourced");

    // Flip every pillar parameter to estimated: pillar becomes estimated.
    for (const key of PARTS.pillar.paramKeys) {
      building.params[key].status = "estimated";
    }
    expect(partProvenance("pillar", building)).toBe("estimated");

    // Mixing one sourced back in makes it partial.
    building.params["pillar.height"].status = "sourced";
    expect(partProvenance("pillar", building)).toBe("partial");
  });
});
