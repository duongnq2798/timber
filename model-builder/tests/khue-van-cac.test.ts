import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadSculta, type ScultaEngine } from "sculta-3d";
import { datumChecks, entryClearanceChecks, reachableParts } from "../src/check";
import { loadHypergraph } from "../src/hypergraph";
import { kvcDimensions, loadKvcData, type KvcData } from "../src/khue-van-cac/data";
import {
  khueVanCacModel,
  kvcEntryClearance,
  kvcPartMaterials,
} from "../src/khue-van-cac/model";
import { KVC_PART_NAMES } from "../src/khue-van-cac/part-names";
import { loadMonumentModel } from "../src/monuments";
import { PROJECT_ROOT } from "../src/paths";
import { SEMANTIC_MATERIAL_IDS } from "../src/semantic";

const data = loadKvcData();
const d = kvcDimensions(data);
const model = khueVanCacModel(data);
const scripts = model.scripts();
const hypergraph = loadHypergraph("khue-van-cac");

function withParam(key: string, value: number): KvcData {
  const entry = data.params[key];
  if (entry === undefined) throw new Error(`missing ${key}`);
  return { ...data, params: { ...data.params, [key]: { ...entry, value } } };
}

let engine: ScultaEngine;

beforeAll(async () => {
  engine = await loadSculta();
});

describe("Khuê Văn Các data", () => {
  it("keeps the sourced facts from the v3.1 research", () => {
    const sourced = (key: string) => data.params[key];
    expect(sourced("plan.side")).toMatchObject({ value: 6.8, status: "sourced" });
    expect(sourced("pillar.width")).toMatchObject({ value: 0.85, status: "sourced" });
    expect(sourced("pillar.width")?.note?.en).toMatch(/one metre/);
    expect(sourced("pillar.count")).toMatchObject({ value: 4, status: "sourced" });
    expect(sourced("sunWindow.count")).toMatchObject({ value: 4, status: "sourced" });
    expect(sourced("roof.slopes")).toMatchObject({ value: 8, status: "sourced" });
    expect(sourced("storey.count")).toMatchObject({ value: 2, status: "sourced" });
    expect(sourced("overall.height")?.status).toBe("estimated");
  });

  it("cites only research source ids and notes every estimate", () => {
    const yaml = readFileSync(
      path.join(PROJECT_ROOT, "../source-scraper/SOURCES/khue-van-cac/sources.yaml"),
      "utf8",
    );
    for (const [key, entry] of Object.entries(data.params)) {
      for (const id of entry.sourceIds) {
        expect(yaml, `${key} cites ${id}`).toContain(`id: ${id}`);
      }
      if (entry.status === "estimated") {
        expect(entry.note, key).toBeDefined();
      }
    }
  });

  it("derives a stack of heights that sums to overall.height", () => {
    expect(d.plinthTop).toBeCloseTo(0.6, 6);
    expect(d.pillarTop).toBeCloseTo(3.5, 6);
    expect(d.galleryTop).toBeCloseTo(4.05, 6);
    expect(d.topZ).toBeCloseTo(d.overallHeight, 6);
    expect(d.stepRiser * (d.stepsCount + 1)).toBeCloseTo(d.plinthTop, 6);
  });

  it("fails fast on inconsistent data", () => {
    expect(() => kvcDimensions(withParam("overall.height", 10))).toThrow(/overall.height/);
    expect(() => kvcDimensions(withParam("pillar.count", 6))).toThrow(/pillar.count must be 4/);
    expect(() => kvcDimensions(withParam("sunWindow.ringDiameter", 1.7))).toThrow(
      /no room for the rays/,
    );
    const { ["plan.side"]: _removed, ...rest } = data.params;
    expect(() => kvcDimensions({ ...data, params: rest })).toThrow(/Missing parameter "plan.side"/);
  });

  it("is registered next to the default monument", () => {
    expect(loadMonumentModel("khue-van-cac").partNames).toEqual(KVC_PART_NAMES);
    expect(loadMonumentModel("chua-mot-cot").partNames).toHaveLength(13);
    expect(loadMonumentModel("thap-rua").partNames).toHaveLength(10);
    expect(() => loadMonumentModel("not-a-monument")).toThrow(/Unknown monument "not-a-monument"/);
  });
});

describe("Khuê Văn Các scripts", () => {
  it("generates the ten parts and the assembly", () => {
    expect(Object.keys(scripts).sort()).toEqual([...KVC_PART_NAMES, "assembly"].sort());
    expect(scripts.sunWindows).toContain("pipe(0.65, 0.57");
    expect(scripts.plinth).toContain("box(6.8, 6.8,");
  });

  it("follows the data when a sourced parameter changes", () => {
    const wider = khueVanCacModel(withParam("pillar.width", 1)).scripts();
    expect(wider.pillars).not.toBe(scripts.pillars);
    expect(wider.pillars).toContain("box(1, 1,");
  });

  it("gives every part its semantic slots, lacquer_red on the timber storey", () => {
    const materials = kvcPartMaterials(d);
    expect(materials).toEqual({
      plinth: ["limestone", "brick_tread"],
      pillars: ["limestone", "lime_plaster"],
      lowerBeams: ["lime_plaster", "lacquer_red"],
      galleryFloor: ["lim_wood"],
      balustrade: ["lacquer_red"],
      upperWalls: ["lacquer_red"],
      sunWindows: ["lacquer_red"],
      lowerRoof: ["terracotta_tile", "lacquer_red", "lime_plaster"],
      upperRoof: ["lacquer_red", "terracotta_tile", "lime_plaster", "lim_wood"],
      roofOrnaments: ["lime_plaster"],
    });
    for (const slots of Object.values(materials)) {
      for (const slot of slots) expect(SEMANTIC_MATERIAL_IDS).toContain(slot);
    }
    const semantic = model.semanticScripts();
    expect(semantic.upperRoof).toContain("upperRoof__lacquer_red =");
    expect(semantic.upperRoof).toContain('mat("lacquer_red"');
  });

  it("keeps the balustrade to rails and posts; the viewer instances the spindles", () => {
    const balustrade = scripts.balustrade ?? "";
    expect(balustrade).not.toContain("revolve(");
    const boxes = balustrade.match(/box\(/g) ?? [];
    expect(boxes).toHaveLength(8 + 4);
  });

  it("puts eight rays in every sun window", () => {
    const rays = scripts.sunWindows?.match(/box\([\d.]+, 0\.05, 0\.05\)/g) ?? [];
    expect(rays).toHaveLength(d.windowSpokes);
    expect(d.windowSpokes).toBe(8);
  });
});

describe("Khuê Văn Các geometry", () => {
  it("evaluates every part strictly, watertight, with the expected shells", () => {
    for (const name of KVC_PART_NAMES) {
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
    expect(lint.contacts.filter((c) => c.kind === "NearGap")).toEqual([]);
    expect(reachableParts(lint.contacts, hypergraph.root, KVC_PART_NAMES).missing).toEqual([]);
  });

  it("declares datums and open ground-floor passages that match the data", () => {
    expect(datumChecks(hypergraph.datums, model.expectedDatums()).every((c) => c.ok)).toBe(true);
    const assembly = scripts.assembly ?? "";
    const zones = entryClearanceChecks(engine, assembly, model, hypergraph.entryClearance);
    expect(zones.map((zone) => zone.id)).toEqual(["axis-north-south", "axis-east-west"]);
    expect(zones.every((zone) => zone.ok)).toBe(true);
    const passageHalf = d.pillarCentre - d.pillarWidth / 2 - 0.1;
    expect(kvcEntryClearance(d)[0]?.max[0]).toBeCloseTo(passageHalf, 6);
  });

  it("exports semantic GLBs with one UV-mapped mesh per material slot", () => {
    const semantic = model.semanticScripts();
    const materials = kvcPartMaterials(d);
    for (const name of KVC_PART_NAMES) {
      const session = engine.createSession();
      const observation = session.eval(semantic[name] ?? "", { strict: true });
      expect(observation.ok, name).toBe(true);
      for (const [sub, inv] of Object.entries(observation.parts)) {
        expect(inv.watertight, `${name}:${sub}`).toBe(true);
      }
      const glb = Buffer.from(session.exportSceneBytes("glb"));
      session.free();
      const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString("utf8")) as {
        materials: { name: string }[];
        meshes: { primitives: { attributes: Record<string, number> }[] }[];
      };
      const names = json.materials.map((m) => m.name).sort();
      expect(names, name).toEqual([...(materials[name] ?? [])].sort());
      for (const mesh of json.meshes) {
        expect(mesh.primitives[0]?.attributes.TEXCOORD_0, name).toBeTypeOf("number");
      }
    }
  });

  it("fails the passage check when a wall closes the ground floor", () => {
    const wall = "plinth = plinth | add(box(4, 0.2, 2.4, at=(0, 0, 1.8)))";
    const zones = entryClearanceChecks(
      engine,
      `${scripts.assembly}\n${wall}\n`,
      model,
      hypergraph.entryClearance,
    );
    expect(zones.every((zone) => zone.blockers.includes("plinth"))).toBe(true);
  });
});
