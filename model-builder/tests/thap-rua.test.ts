import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadSculta, type ScultaEngine } from "sculta-3d";
import { datumChecks, entryClearanceChecks, reachableParts } from "../src/check";
import { loadHypergraph } from "../src/hypergraph";
import { loadMonumentModel } from "../src/monuments";
import { PROJECT_ROOT } from "../src/paths";
import { SEMANTIC_MATERIAL_IDS } from "../src/semantic";
import {
  loadThapRuaData,
  thapRuaDimensions,
  type ThapRuaData,
} from "../src/thap-rua/data";
import {
  thapRuaEntryClearance,
  thapRuaModel,
  thapRuaPartMaterials,
} from "../src/thap-rua/model";
import { THAP_RUA_PART_NAMES } from "../src/thap-rua/part-names";
import { roofFinialsHeritageScript } from "../src/thap-rua/heritage";

const data = loadThapRuaData();
const d = thapRuaDimensions(data);
const model = thapRuaModel(data);
const scripts = model.scripts();
const hypergraph = loadHypergraph("thap-rua");

function withParam(key: string, value: number): ThapRuaData {
  const entry = data.params[key];
  if (entry === undefined) throw new Error(`missing ${key}`);
  return { ...data, params: { ...data.params, [key]: { ...entry, value } } };
}

let engine: ScultaEngine;

beforeAll(async () => {
  engine = await loadSculta();
});

describe("Tháp Rùa data", () => {
  it("keeps the sourced facts from the Stage 0 research", () => {
    const sourced = (key: string) => data.params[key];
    expect(sourced("islet.length")).toMatchObject({ value: 19, status: "sourced" });
    expect(sourced("islet.width")).toMatchObject({ value: 14.5, status: "sourced" });
    expect(sourced("plinth.height")).toMatchObject({ value: 0.8, status: "sourced" });
    expect(sourced("tier1.length")).toMatchObject({ value: 6.28, status: "sourced" });
    expect(sourced("tier1.width")).toMatchObject({ value: 4.54, status: "sourced" });
    expect(sourced("tier2.length")).toMatchObject({ value: 4.8, status: "sourced" });
    expect(sourced("tier3.oculusDiameter")).toMatchObject({ value: 0.68, status: "sourced" });
    expect(sourced("overall.height")).toMatchObject({ value: 8.8, status: "sourced" });
    expect(sourced("lake.side")?.status).toBe("estimated");
  });

  it("notes every estimate and cites only known sources", () => {
    const sources = JSON.parse(
      readFileSync(path.join(PROJECT_ROOT, "../data/sources.json"), "utf8"),
    ) as { id: string }[];
    const ids = new Set(sources.map((source) => source.id));
    for (const [key, entry] of Object.entries(data.params)) {
      for (const id of entry.sourceIds) {
        expect(ids.has(id), `${key} cites ${id}`).toBe(true);
      }
      if (entry.status === "estimated") {
        expect(entry.note?.vi.length, key).toBeGreaterThan(0);
        expect(entry.note?.en.length, key).toBeGreaterThan(0);
      }
    }
  });

  it("derives the nine datums ending at overall.height", () => {
    expect(d.waterZ).toBeCloseTo(-0.55, 6);
    expect(d.plinthTop).toBeCloseTo(0.8, 6);
    expect(d.tier1.topZ).toBeCloseTo(3.8, 6);
    expect(d.tier2.topZ).toBeCloseTo(6.15, 6);
    expect(d.tier3.topZ).toBeCloseTo(7.7, 6);
    expect(d.roof.ridgeCapTopZ).toBeCloseTo(8.75, 6);
    expect(d.topZ).toBeCloseTo(d.overallHeight, 6);
  });

  it("fails fast on inconsistent data", () => {
    expect(() => thapRuaDimensions(withParam("overall.height", 9.5))).toThrow(/overall.height/);
    expect(() => thapRuaDimensions(withParam("tier2.length", 7))).toThrow(/tier2 must set back/);
    expect(() => thapRuaDimensions(withParam("roof.cornerLift", 0))).toThrow(/cornerLift/);
  });

  it("is registered as the third monument", () => {
    expect(loadMonumentModel("thap-rua").partNames).toEqual(THAP_RUA_PART_NAMES);
    expect(THAP_RUA_PART_NAMES).toHaveLength(10);
  });
});

describe("Tháp Rùa scripts", () => {
  it("generates the ten parts and the assembly", () => {
    expect(Object.keys(scripts).sort()).toEqual([...THAP_RUA_PART_NAMES, "assembly"].sort());
    expect(scripts.tier1Arcade).toContain("extrude2d(");
    expect(scripts.tier1Arcade).toContain("cut(");
    expect(scripts.tier3Chamber).toContain("cyl(");
    expect(scripts.curvedRoof).toContain("sheet(");
  });

  it("gives every part its semantic slots", () => {
    const materials = thapRuaPartMaterials(d);
    expect(materials).toEqual({
      lakeWater: ["pond_water"],
      turtleIslet: ["glazed_green"],
      basePlinth: ["limestone"],
      tier1Arcade: ["lime_plaster"],
      tier1Balustrade: ["brick_tread"],
      tier2Arcade: ["lime_plaster"],
      tier2Balustrade: ["lime_plaster"],
      tier3Chamber: ["lime_plaster"],
      curvedRoof: ["terracotta_tile", "lime_plaster"],
      roofFinials: ["limestone"],
    });
    for (const slots of Object.values(materials)) {
      for (const slot of slots) expect(SEMANTIC_MATERIAL_IDS).toContain(slot);
    }
  });

  it("builds the higher-detail heritage roofFinials sculpt", () => {
    const source = roofFinialsHeritageScript(data);
    const session = engine.createSession();
    const observation = session.eval(source, { strict: true });
    expect(observation.ok).toBe(true);
    expect(observation.parts.roofFinials?.watertight).toBe(true);
    expect(observation.parts.roofFinials?.non_manifold_edges).toBe(0);
    session.free();
    const file = path.join(PROJECT_ROOT, "../public/models/thap-rua/heritage/roofFinials.glb");
    expect(existsSync(file)).toBe(true);
    expect(statSync(file).size).toBeLessThanOrEqual(500 * 1024);
  });
});

describe("Tháp Rùa geometry", () => {
  it("evaluates every part strictly, watertight, with the expected shells", () => {
    for (const name of THAP_RUA_PART_NAMES) {
      const session = engine.createSession();
      const observation = session.eval(scripts[name] ?? "", { strict: true });
      expect(observation.ok, name).toBe(true);
      expect(observation.boolean_approximate, name).toBe(false);
      const part = observation.parts[name];
      expect(part?.watertight, name).toBe(true);
      expect(part?.non_manifold_edges, name).toBe(0);
      expect(part?.components, name).toBe(model.expectedComponents(name));
      session.free();
    }
  });

  it("assembles with every required contact flush and nothing interpenetrating", () => {
    const session = engine.createSession();
    session.eval(scripts.assembly ?? "", { strict: true });
    const lint = session.lint();
    session.free();
    const blocking = lint.findings.filter(
      (finding) =>
        !(finding.code === "FLOATING_SHELL" && model.multiShellParts.includes(finding.part)),
    );
    expect(blocking).toEqual([]);
    for (const { a, b } of hypergraph.requiredContacts) {
      const contact = lint.contacts.find(
        (entry) => (entry.a === a && entry.b === b) || (entry.a === b && entry.b === a),
      );
      expect(contact?.kind, `${a}<->${b}`).toBe("FlushContact");
    }
    expect(lint.contacts.filter((c) => c.kind === "Intersecting")).toEqual([]);
    expect(reachableParts(lint.contacts, hypergraph.root, THAP_RUA_PART_NAMES).missing).toEqual([]);
  });

  it("declares datums and vaulted arcade halls that match the data", () => {
    expect(datumChecks(hypergraph.datums, model.expectedDatums()).every((c) => c.ok)).toBe(true);
    const assembly = scripts.assembly ?? "";
    const zones = entryClearanceChecks(engine, assembly, model, hypergraph.entryClearance);
    expect(zones.map((zone) => zone.id)).toEqual(["tier1-arcade-hall", "tier2-arcade-hall"]);
    expect(zones.every((zone) => zone.ok)).toBe(true);
    expect(thapRuaEntryClearance(d)).toHaveLength(2);
  });

  it("exports semantic GLBs with one UV-mapped mesh per material slot", () => {
    const semantic = model.semanticScripts();
    for (const name of THAP_RUA_PART_NAMES) {
      const session = engine.createSession();
      const observation = session.eval(semantic[name] ?? "", { strict: true });
      expect(observation.ok, name).toBe(true);
      const glb = Buffer.from(session.exportSceneBytes("glb"));
      session.free();
      const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString("utf8")) as {
        materials: { name: string }[];
        meshes: { primitives: { attributes: Record<string, number> }[] }[];
      };
      const names = json.materials.map((m) => m.name).sort();
      expect(names, name).toEqual([...(thapRuaPartMaterials(d)[name] ?? [])].sort());
      for (const mesh of json.meshes) {
        expect(mesh.primitives[0]?.attributes.TEXCOORD_0, name).toBeTypeOf("number");
      }
    }
  });
});
