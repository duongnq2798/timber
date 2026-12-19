import { applyThapRuaRoofUv, stripUnwrapOps } from "../src/thap-rua/roof-uv";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadSculta, type ScultaEngine } from "sculta-3d";
import { datumChecks, entryClearanceChecks, reachableParts } from "../src/check";
import { loadHypergraph } from "../src/hypergraph";
import { loadMonumentModel } from "../src/monuments";
import { fmt } from "../src/load-data";
import { PROJECT_ROOT } from "../src/paths";
import { SEMANTIC_MATERIAL_IDS } from "../src/semantic";
import {
  DRUM_HEIGHT,
  DRUM_SIDE,
  FINIAL_PEDESTAL_RISE,
  FINIAL_PEDESTAL_SIZE,
  loadThapRuaData,
  thapRuaDimensions,
  type ThapRuaData,
} from "../src/thap-rua/data";
import {
  TIER1_CENTRAL_ARCH,
  TIER1_LONG_SPACING,
  TIER1_SHORT_ARCH,
  TIER1_SHORT_SPACING,
  TIER1_SIDE_ARCH,
  TIER2_CENTRAL_ARCH,
  TIER2_LONG_SPACING,
  TIER2_SHORT_ARCH,
  TIER2_SHORT_SPACING,
  TIER2_SIDE_ARCH,
  archSpecFor,
  gothicArchPolygon,
} from "../src/thap-rua/parts/arcade";
import {
  CHAMBER_ROOF_EAVE_HALF_Y,
  CHAMBER_ROOF_HALF_X,
  OCULUS_CENTRE_Z,
} from "../src/thap-rua/parts/chamber";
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
    expect(sourced("tier2.length")).toMatchObject({ value: 5.74, status: "estimated" });
    expect(sourced("tier2.width")).toMatchObject({ value: 4.04, status: "estimated" });
    expect(sourced("tier3.oculusDiameter")).toMatchObject({ value: 0.68, status: "sourced" });
    expect(sourced("overall.height")).toMatchObject({ value: 8.8, status: "sourced" });
    expect(sourced("lake.side")?.status).toBe("estimated");
  });

  it("marks the traced storey and roof heights estimated with honest notes", () => {
    for (const [key, value] of [
      ["tier1.height", 2.2],
      ["tier2.height", 2.16],
      ["tier3.height", 2.38],
      ["roof.height", 0.68],
    ] as const) {
      const entry = data.params[key];
      expect(entry, key).toMatchObject({ value, status: "estimated" });
      expect(entry?.note?.vi, key).toContain("tr-front");
      expect(entry?.note?.en, key).toContain("tr-side");
      expect(entry?.note?.en.toLowerCase(), key).toContain("estimated");
    }
    expect(data.params["roof.eaveLength"]?.value).toBe(2.85);
    expect(data.params["roof.eaveWidth"]?.value).toBe(2.45);
    expect(data.params["roof.cornerLift"]?.value).toBe(0.22);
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
    expect(d.tier1.topZ).toBeCloseTo(3.0, 6);
    expect(d.tier2.topZ).toBeCloseTo(5.16, 6);
    expect(d.tier3.topZ).toBeCloseTo(7.54, 6);
    expect(d.tier3.drumBaseZ).toBeCloseTo(6.79, 6);
    expect(d.roof.ridgeCapTopZ).toBeCloseTo(8.22, 6);
    expect(d.overallHeight - d.roof.ridgeCapTopZ).toBeCloseTo(0.58, 6);
    expect(d.topZ).toBeCloseTo(d.overallHeight, 6);
  });

  it("matches tr-front / tr-side aperture and pitch fractions against each facade span", () => {
    expect(DRUM_HEIGHT).toBe(0.75);
    expect(DRUM_SIDE).toBe(2.0);
    expect(FINIAL_PEDESTAL_SIZE).toBe(0.14);
    expect(FINIAL_PEDESTAL_RISE).toBe(0.05);

    // tr-front @604x660: tier1 exterior long edges x173..532 (359 px), openings
    // [213..255, 315..389, 447..489] -> 0.117 / 0.206 / 0.117, centres pitch 0.326.
    const tier1Long = d.tier1.length;
    expect(TIER1_SIDE_ARCH.width / tier1Long).toBeCloseTo(0.117, 2);
    expect(TIER1_CENTRAL_ARCH.width / tier1Long).toBeCloseTo(0.206, 2);
    expect(TIER1_LONG_SPACING / tier1Long).toBeCloseTo(0.326, 2);

    // tr-front tier2 exterior long edges x175..515 (340 px), openings
    // [216..252, 314..376, 438..474] -> 0.106 / 0.182 / 0.106, pitch 0.326.
    const tier2Long = d.tier2.length;
    expect(TIER2_SIDE_ARCH.width / tier2Long).toBeCloseTo(0.106, 2);
    expect(TIER2_CENTRAL_ARCH.width / tier2Long).toBeCloseTo(0.182, 2);
    expect(TIER2_LONG_SPACING / tier2Long).toBeCloseTo(0.326, 2);

    // tr-side short faces carry independent apertures: 0.21 and 0.16 of the
    // short facade span, with their own pitches (2.02 m and 1.84 m).
    expect(TIER1_SHORT_ARCH.width / d.tier1.width).toBeCloseTo(0.21, 1);
    expect(TIER2_SHORT_ARCH.width / d.tier2.width).toBeCloseTo(0.16, 2);
    expect(TIER1_SHORT_SPACING / d.tier1.width).toBeCloseTo(2.02 / 4.54, 2);
    expect(TIER2_SHORT_SPACING / d.tier2.width).toBeCloseTo(1.84 / 4.04, 2);

    // Lower, rounder crowns per the tr-front springing/apex evidence.
    expect(TIER1_CENTRAL_ARCH.rise).toBeCloseTo(0.77, 2);
    expect(TIER1_SIDE_ARCH.rise).toBeCloseTo(0.65, 2);
    expect(TIER1_SHORT_ARCH.rise).toBeCloseTo(0.65, 2);
    expect(TIER2_CENTRAL_ARCH.rise).toBeCloseTo(0.64, 2);
    expect(TIER2_SIDE_ARCH.rise).toBeCloseTo(0.58, 2);
    expect(TIER2_SHORT_ARCH.rise).toBeCloseTo(0.58, 2);

    // Floors and apex datums stay fixed; every target solves to its exact apex.
    expect(TIER1_CENTRAL_ARCH.apexZ).toBe(2.7);
    expect(TIER2_CENTRAL_ARCH.apexZ).toBe(4.88);
    for (const [target, baseZ, apexZ] of [
      [TIER1_CENTRAL_ARCH, d.tier1.baseZ, 2.7],
      [TIER1_SIDE_ARCH, d.tier1.baseZ, 2.7],
      [TIER1_SHORT_ARCH, d.tier1.baseZ, 2.7],
      [TIER2_CENTRAL_ARCH, d.tier2.baseZ, 4.88],
      [TIER2_SIDE_ARCH, d.tier2.baseZ, 4.88],
      [TIER2_SHORT_ARCH, d.tier2.baseZ, 4.88],
    ] as const) {
      const spec = archSpecFor(target, baseZ);
      const arch = gothicArchPolygon(spec, baseZ + spec.bottomRise);
      expect(arch.apexZ).toBeCloseTo(apexZ, 9);
      expect(spec.bottomRise).toBeLessThanOrEqual(0.12);
      expect(spec.springHeight).toBeGreaterThan(0);
    }
  });

  it("sets tier2 back 0.27 m on the long sides and 0.25 m on the short sides", () => {
    expect((d.tier1.length - d.tier2.length) / 2).toBeCloseTo(0.27, 6);
    expect((d.tier1.width - d.tier2.width) / 2).toBeCloseTo(0.25, 6);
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
      tier1Balustrade: ["lime_plaster"],
      tier2Arcade: ["lime_plaster"],
      tier2Balustrade: ["lime_plaster"],
      tier3Chamber: ["lime_plaster", "terracotta_tile"],
      curvedRoof: ["terracotta_tile", "lime_plaster"],
      roofFinials: ["limestone"],
    });
    for (const slots of Object.values(materials)) {
      for (const slot of slots) expect(SEMANTIC_MATERIAL_IDS).toContain(slot);
    }
  });

  it("builds the higher-detail heritage roofFinials sculpt", () => {
    const source = stripUnwrapOps(roofFinialsHeritageScript(data));
    const session = engine.createSession();
    const observation = session.eval(source, { strict: true });
    expect(observation.ok).toBe(true);
    expect(observation.parts.roofFinials?.watertight).toBe(true);
    expect(observation.parts.roofFinials?.components).toBe(1);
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
    expect(OCULUS_CENTRE_Z).toBe(5.84);
    expect(CHAMBER_ROOF_HALF_X).toBe(d.tier3.length / 2);
    expect(2 * CHAMBER_ROOF_EAVE_HALF_Y).toBeGreaterThan(DRUM_SIDE);
  });

  it("keeps the lower tiled roof, oculus, doorway and medallions in their contract positions", () => {
    const chamber = scripts.tier3Chamber ?? "";
    const semanticChamber = model.semanticScripts().tier3Chamber ?? "";
    expect(semanticChamber).toContain("terracotta_tile");
    expect(chamber).toContain("tube(");
    expect(chamber).toContain("extrude2d(");
    // Oculus cutter centred on -Y, doorway offset on +X.
    expect(chamber).toContain(`move(0, ${fmt(-(d.tier3.width / 2 - 0.06 - 0.12))}, ${fmt(5.84)})`);
    expect(chamber).toContain(`move(${fmt(d.tier3.length / 2 - 0.06 - 0.12)}, 0.3, 0)`);
  });

  it("exports semantic GLBs with one UV-mapped mesh per material slot", () => {
    const semantic = model.semanticScripts();
    for (const name of THAP_RUA_PART_NAMES) {
      const session = engine.createSession();
      const observation = session.eval(semantic[name] ?? "", { strict: true });
      expect(observation.ok, name).toBe(true);
      const glb = Buffer.from(applyThapRuaRoofUv("thap-rua",name,session.exportSceneBytes("glb")));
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
