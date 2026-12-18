import { describe, expect, it } from "vitest";
import { loadSculta, type ScultaObservation, type ScultaSession } from "sculta-3d";
import { MAX_TOTAL_GLB_BYTES, reachableParts } from "../src/check";
import { expectedComponents } from "../src/chua-mot-cot";
import {
  generateScripts,
  generateSemanticScripts,
  PART_NAMES,
  type PartName,
} from "../src/generate";
import {
  PART_SEMANTIC_MATERIALS,
  SEMANTIC_MATERIAL_IDS,
} from "../src/semantic";
import { loadHypergraph } from "../src/hypergraph";
import {
  assemblyDimensions,
  loadBuildingData,
  modelDimensions,
  param,
} from "../src/load-data";

const data = loadBuildingData();
const hypergraph = loadHypergraph("chua-mot-cot");
const scripts = generateScripts(data);
const semanticScripts = generateSemanticScripts(data);
const dims = modelDimensions(data);
const full = assemblyDimensions(data);

type GlbJson = {
  materials?: unknown[];
  meshes?: { primitives: { attributes: Record<string, number>; material?: number }[] }[];
};

function parseGlbJson(bytes: Uint8Array): GlbJson {
  const buffer = Buffer.from(bytes);
  expect(buffer.readUInt32LE(0)).toBe(0x46546c67);
  expect(buffer.readUInt32LE(4)).toBe(2);
  const jsonLength = buffer.readUInt32LE(12);
  expect(buffer.readUInt32LE(16)).toBe(0x4e4f534a);
  return JSON.parse(buffer.subarray(20, 20 + jsonLength).toString("utf8")) as GlbJson;
}

describe("sculta strict evaluation", () => {
  let engine: Awaited<ReturnType<typeof loadSculta>>;
  let session: ScultaSession;
  const observations: Partial<Record<PartName, ScultaObservation>> = {};

  it("evaluates every part strictly and watertight", async () => {
    engine = await loadSculta();
    session = engine.createSession();
    for (const name of PART_NAMES) {
      const observation = session.eval(scripts[name], { strict: true });
      observations[name] = observation;
      expect(observation.ok, name).toBe(true);
      expect(observation.boolean_approximate, name).toBe(false);
      expect(observation.warnings, name).toEqual([]);
      const invariants = observation.parts[name];
      expect(invariants, name).toBeDefined();
      expect(invariants.watertight, name).toBe(true);
      expect(invariants.non_manifold_edges, name).toBe(0);
      expect(invariants.boundary_edges, name).toBe(0);
      expect(invariants.components, name).toBe(expectedComponents(name, data));
    }
  });

  it("matches the data dimensions", () => {
    const pond = observations.pond!.parts.pond;
    const pillar = observations.pillar!.parts.pillar;
    const steps = observations.steps!.parts.steps;
    const gate = observations.gate!.parts.gate;
    const struts = observations.struts!.parts.struts;
    const floorFrame = observations.floorFrame!.parts.floorFrame;
    const columns = observations.columns!.parts.columns;
    const beams = observations.beams!.parts.beams;
    const walls = observations.walls!.parts.walls;
    const roofTiles = observations.roofTiles!.parts.roofTiles;
    const dauDao = observations.dauDao!.parts.dauDao;
    const ridgeOrnament = observations.ridgeOrnament!.parts.ridgeOrnament;
    expect(pond.size[0]).toBeCloseTo(dims.pondSide + 2 * 0.4, 6);
    expect(pond.size[1]).toBeCloseTo(dims.pondSide + 2 * 0.4, 6);
    expect(pond.bbox_max[2]).toBeCloseTo(1.68, 6);
    expect(pillar.size[2]).toBeCloseTo(param(data, "pillar.height"), 6);
    expect(pillar.bbox_min[2]).toBeCloseTo(0, 6);
    expect(pillar.size[0]).toBeCloseTo(
      dims.pillarDiameter + 2 * param(data, "pillar.plinthProjection"),
      6,
    );
    expect(steps.bbox_min[2]).toBeCloseTo(0, 6);
    expect(steps.bbox_max[2]).toBeGreaterThan(dims.floorTopY);
    expect(steps.bbox_min[1]).toBeLessThanOrEqual(dims.stairStartY);
    expect(steps.bbox_max[1]).toBeGreaterThanOrEqual(dims.stairEndY);
    expect(gate.bbox_min[2]).toBeCloseTo(0, 6);
    expect(gate.bbox_max[2]).toBeCloseTo(1 + 0.12 + 1.6, 6);
    expect(struts.bbox_max[0]).toBeCloseTo(full.floorHalf, 6);
    expect(floorFrame.size[0]).toBeCloseTo(full.pavilionSide, 6);
    expect(floorFrame.size[1]).toBeCloseTo(full.pavilionSide, 6);
    expect(floorFrame.bbox_min[2]).toBeCloseTo(full.floorBeamBottomZ, 6);
    expect(floorFrame.bbox_max[2]).toBeCloseTo(full.floorTopY, 6);
    expect(columns.size[2]).toBeCloseTo(full.floorToEave, 6);
    expect(columns.bbox_min[2]).toBeCloseTo(full.floorTopY, 6);
    expect(beams.bbox_min[2]).toBeCloseTo(full.eaveZ, 6);
    expect(beams.bbox_max[2]).toBeCloseTo(full.eaveZ + 0.16, 6);
    expect(walls.bbox_min[2]).toBeCloseTo(full.floorTopY, 6);
    expect(walls.bbox_max[2]).toBeCloseTo(full.floorTopY + full.railingHeight + 0.93, 6);
    expect(roofTiles.bbox_max[2]).toBeCloseTo(full.roofRidgeZ, 6);
    expect(roofTiles.size[0]).toBeCloseTo(full.roofEaveSide + 0.24 - 0.08, 6);
    expect(dauDao.bbox_min[2]).toBeCloseTo(
      full.eaveZ + full.roofCornerLift + 0.14,
      6,
    );
    expect(ridgeOrnament.bbox_min[2]).toBeCloseTo(full.roofRidgeZ, 6);
    expect(ridgeOrnament.bbox_max[2]).toBeCloseTo(
      full.roofRidgeZ + full.ridgeOrnamentHeight,
      1,
    );
    expect(ridgeOrnament.size[0]).toBeCloseTo(full.ridgeOrnamentLength, 1);
  });

  it("exports valid GLBs with semantic material slots and LSCM UVs", () => {
    let totalBytes = 0;
    const seen = new Set<string>();
    for (const name of PART_NAMES) {
      const partSession = engine.createSession();
      const observation = partSession.eval(semanticScripts[name], { strict: true });
      expect(observation.ok, name).toBe(true);
      expect(observation.warnings, name).toEqual([]);
      for (const [sub, invariants] of Object.entries(observation.parts)) {
        expect(invariants.watertight, `${name}:${sub}`).toBe(true);
        expect(invariants.non_manifold_edges, `${name}:${sub}`).toBe(0);
      }
      const bytes = partSession.exportSceneBytes("glb");
      partSession.free();
      totalBytes += bytes.length;
      const json = parseGlbJson(bytes);
      const materialNames = (json.materials ?? []).map(
        (material) => (material as { name?: string }).name,
      );
      const expected = [...PART_SEMANTIC_MATERIALS[name]].sort();
      expect([...materialNames].sort(), name).toEqual(expected);
      expect(json.meshes, name).toHaveLength(expected.length);
      for (const materialName of materialNames) {
        expect(SEMANTIC_MATERIAL_IDS, name).toContain(materialName);
        seen.add(materialName as string);
      }
      for (const mesh of json.meshes ?? []) {
        const primitive = mesh.primitives[0];
        if (primitive === undefined) {
          throw new Error(`${name}.glb has no mesh primitive`);
        }
        expect(primitive.attributes.TEXCOORD_0, name).toBeTypeOf("number");
        expect(primitive.attributes.TANGENT, name).toBeTypeOf("number");
        expect(primitive.material, name).toBeTypeOf("number");
      }
    }
    const khueVanCacOnly = ["lacquer_red"];
    expect([...seen].sort()).toEqual(
      SEMANTIC_MATERIAL_IDS.filter((id) => !khueVanCacOnly.includes(id)).sort(),
    );
    expect(totalBytes).toBeLessThanOrEqual(MAX_TOTAL_GLB_BYTES);
  });

  it("lints the assembly clean with every part connected to the pond", () => {
    const scene = engine.createSession();
    const observation = scene.eval(scripts.assembly, { strict: true });
    expect(observation.ok).toBe(true);
    expect(observation.boolean_approximate).toBe(false);
    const report = scene.lint();
    const blocking = report.findings.filter(
      (finding) => !(finding.code === "FLOATING_SHELL" && finding.part === "dauDao"),
    );
    expect(blocking).toEqual([]);
    expect(hypergraph.requiredContacts).toHaveLength(14);
    for (const { a, b } of hypergraph.requiredContacts) {
      const contact = report.contacts.find(
        (entry) => (entry.a === a && entry.b === b) || (entry.a === b && entry.b === a),
      );
      expect(contact?.kind, `${a}<->${b}`).toBe("FlushContact");
    }
    for (const { a, b } of hypergraph.forbiddenIntersections) {
      const contact = report.contacts.find(
        (entry) => (entry.a === a && entry.b === b) || (entry.a === b && entry.b === a),
      );
      expect(contact?.kind ?? null, `${a}<->${b}`).not.toBe("Intersecting");
    }
    expect(report.contacts.filter((c) => c.kind === "Intersecting")).toEqual([]);
    expect(report.contacts.filter((c) => c.kind === "NearGap")).toEqual([]);
    const reach = reachableParts(report.contacts, hypergraph.root, PART_NAMES);
    expect(reach.missing).toEqual([]);
    expect(reach.reached).toHaveLength(PART_NAMES.length);
    scene.free();
    session.free();
  });
});
