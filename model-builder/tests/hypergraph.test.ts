import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { datumChecks } from "../src/check";
import { expectedDatums } from "../src/chua-mot-cot";
import {
  HypergraphSchema,
  loadHypergraph,
  pairKey,
} from "../src/hypergraph";
import { loadBuildingData } from "../src/load-data";

const data = loadBuildingData();
const tempDir = mkdtempSync(path.join(os.tmpdir(), "timber-hypergraph-"));

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

function writeTemp(name: string, content: unknown): string {
  const file = path.join(tempDir, name);
  writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
  return file;
}

describe("scene hypergraph spec", () => {
  it("declares the six datums, 14 required contacts and forbidden intersections", () => {
    const graph = loadHypergraph("chua-mot-cot");
    expect(graph.id).toBe("chua-mot-cot");
    expect(graph.root).toBe("pond");
    expect(graph.datums).toEqual({
      waterZ: 0,
      bankTopZ: 1,
      pillarTopZ: 4,
      floorTopZ: 4.2,
      eaveZ: 6.4,
      ridgeZ: 7.9,
    });
    expect(graph.requiredContacts).toHaveLength(14);
    const required = new Set(
      graph.requiredContacts.map((pair) => pairKey(pair.a, pair.b)),
    );
    for (const [a, b] of [
      ["pillar", "pond"],
      ["steps", "pond"],
      ["gate", "pond"],
      ["struts", "pillar"],
      ["struts", "floorFrame"],
      ["floorFrame", "pillar"],
      ["floorFrame", "steps"],
      ["columns", "floorFrame"],
      ["beams", "columns"],
      ["walls", "floorFrame"],
      ["roofFrame", "beams"],
      ["roofTiles", "roofFrame"],
      ["dauDao", "roofTiles"],
      ["ridgeOrnament", "roofTiles"],
    ] as const) {
      expect(required.has(pairKey(a, b)), `${a}<->${b}`).toBe(true);
    }
    const forbidden = new Set(
      graph.forbiddenIntersections.map((pair) => pairKey(pair.a, pair.b)),
    );
    expect(forbidden.has(pairKey("steps", "walls"))).toBe(true);
    expect(forbidden.has(pairKey("gate", "steps"))).toBe(true);
  });

  it("matches its declared datums against the building data", () => {
    const graph = loadHypergraph("chua-mot-cot");
    const checks = datumChecks(graph.datums, expectedDatums(data));
    expect(checks).toHaveLength(6);
    expect(checks.every((check) => check.ok)).toBe(true);
    const drifted = datumChecks({ ...graph.datums, ridgeZ: 7.5 }, expectedDatums(data));
    const ridge = drifted.find((check) => check.name === "ridgeZ");
    expect(ridge?.ok).toBe(false);
  });

  it("rejects malformed hypergraph documents", () => {
    const base = loadHypergraph("chua-mot-cot");
    expect(
      HypergraphSchema.safeParse({ ...base, datums: { waterZ: 0 } }).success,
    ).toBe(false);
    expect(
      HypergraphSchema.safeParse({
        ...base,
        requiredContacts: [...base.requiredContacts, { a: "pond", b: "pillar" }],
      }).success,
    ).toBe(false);
    expect(
      HypergraphSchema.safeParse({
        ...base,
        requiredContacts: [...base.requiredContacts, { a: "pond", b: "pond" }],
      }).success,
    ).toBe(false);
    expect(
      HypergraphSchema.safeParse({
        ...base,
        forbiddenIntersections: [{ a: "pillar", b: "pond" }],
      }).success,
    ).toBe(false);
  });

  it("loads from a custom path and reports invalid files clearly", () => {
    const base = loadHypergraph("chua-mot-cot");
    const good = writeTemp("good.hypergraph.json", base);
    expect(loadHypergraph("chua-mot-cot", good).requiredContacts).toHaveLength(14);

    const unknownPart = writeTemp("unknown.hypergraph.json", {
      ...base,
      forbiddenIntersections: [{ a: "steps", b: "dragon" }],
    });
    expect(() => loadHypergraph("chua-mot-cot", unknownPart)).toThrow(/unknown parts: dragon/);

    const badJson = writeTemp("bad.hypergraph.json", "{ not json");
    expect(() => loadHypergraph("chua-mot-cot", badJson)).toThrow(/Invalid JSON/);

    expect(() => loadHypergraph("chua-mot-cot", path.join(tempDir, "missing.json"))).toThrow(
      /Missing hypergraph spec/,
    );
  });
});
