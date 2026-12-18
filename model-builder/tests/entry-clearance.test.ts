import { beforeAll, describe, expect, it } from "vitest";
import { loadSculta, type ScultaEngine } from "sculta-3d";
import { clearanceProbe, entryClearanceChecks } from "../src/check";
import { chuaMotCotModel, expectedEntryClearance } from "../src/chua-mot-cot";
import { HypergraphSchema, loadHypergraph } from "../src/hypergraph";
import { loadBuildingData } from "../src/load-data";

const data = loadBuildingData();
const model = chuaMotCotModel(data);
const hypergraph = loadHypergraph("chua-mot-cot");
const assembly = model.scripts().assembly ?? "";
/** The pre-v4.0 secondary column that stood in the middle of the stair entrance. */
const OLD_ENTRY_COLUMN =
  "columns = columns | add(cyl(0.08, 2.2, segs=24, z0=0) | move(0, -1.2, 4.2))";

let engine: ScultaEngine;

beforeAll(async () => {
  engine = await loadSculta();
});

describe("Chùa Một Cột entry clearance", () => {
  it("declares the stair walkway the data derives", () => {
    expect(hypergraph.entryClearance).toEqual(
      expectedEntryClearance(data).map((zone) => ({
        ...zone,
        min: zone.min.map((v) => Math.round(v * 1e6) / 1e6),
        max: zone.max.map((v) => Math.round(v * 1e6) / 1e6),
      })),
    );
    const [zone] = expectedEntryClearance(data);
    expect(zone?.max[0]).toBeCloseTo(0.7, 6);
    expect(zone?.min[1]).toBeCloseTo(-1.5, 6);
  });

  it("passes with the main columns set back beside the entry", () => {
    const zones = entryClearanceChecks(engine, assembly, model, hypergraph.entryClearance);
    expect(zones).toHaveLength(1);
    expect(zones[0]?.blockers).toEqual([]);
    expect(zones[0]?.ok).toBe(true);
  });

  it("fails when a column stands on the stair axis again", () => {
    const blocked = `${assembly}\n${OLD_ENTRY_COLUMN}\n`;
    const zones = entryClearanceChecks(engine, blocked, model, hypergraph.entryClearance);
    expect(zones[0]?.blockers).toEqual(["columns"]);
    expect(zones[0]?.ok).toBe(false);
  });

  it("fails when the declared walkway drifts from the data", () => {
    const narrowed = hypergraph.entryClearance.map((zone) => ({
      ...zone,
      max: [0.5, zone.max[1], zone.max[2]] as [number, number, number],
    }));
    const zones = entryClearanceChecks(engine, assembly, model, narrowed);
    expect(zones[0]?.matchesData).toBe(false);
    expect(zones[0]?.ok).toBe(false);
  });

  it("names the probe after the zone and rejects inverted zones", () => {
    expect(clearanceProbe({ id: "stair-entry", min: [-1, -2, 0], max: [1, 0, 2] })).toBe(
      "entryClearance__stair_entry = box(2, 2, 2, at=(0, -1, 1))",
    );
    const inverted = { id: "bad", min: [1, 0, 0], max: [-1, 1, 1] };
    expect(HypergraphSchema.safeParse({ ...hypergraph, entryClearance: [inverted] }).success).toBe(
      false,
    );
    expect(HypergraphSchema.safeParse({ ...hypergraph, entryClearance: [] }).success).toBe(false);
  });
});
