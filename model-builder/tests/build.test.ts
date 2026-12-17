import { describe, expect, it } from "vitest";
import { loadSculta, type ScultaObservation, type ScultaSession } from "sculta-3d";
import { MAX_TOTAL_GLB_BYTES } from "../src/check";
import { generateScripts, PART_NAMES, type PartName } from "../src/generate";
import { loadBuildingData, modelDimensions, param } from "../src/load-data";

const data = loadBuildingData();
const scripts = generateScripts(data);
const dims = modelDimensions(data);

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
      expect(invariants.components, name).toBe(1);
    }
  });

  it("matches the data dimensions", () => {
    const pond = observations.pond!.parts.pond;
    const pillar = observations.pillar!.parts.pillar;
    const steps = observations.steps!.parts.steps;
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
  });

  it("exports valid GLBs with one wood material and LSCM UVs", () => {
    let totalBytes = 0;
    for (const name of PART_NAMES) {
      session.eval(scripts[name], { strict: true });
      const bytes = session.exportBytes("glb", { part: name });
      totalBytes += bytes.length;
      const json = parseGlbJson(bytes);
      expect(json.materials, name).toHaveLength(1);
      const primitive = json.meshes?.[0]?.primitives[0];
      if (primitive === undefined) {
        throw new Error(`${name}.glb has no mesh primitive`);
      }
      expect(primitive.attributes.TEXCOORD_0, name).toBeTypeOf("number");
      expect(primitive.attributes.TANGENT, name).toBeTypeOf("number");
      expect(primitive.material, name).toBe(0);
    }
    expect(totalBytes).toBeLessThanOrEqual(MAX_TOTAL_GLB_BYTES);
  });

  it("lints the assembly clean with pillar and steps touching the pond", () => {
    const scene = engine.createSession();
    const observation = scene.eval(scripts.assembly, { strict: true });
    expect(observation.ok).toBe(true);
    expect(observation.boolean_approximate).toBe(false);
    const report = scene.lint();
    expect(report.clean).toBe(true);
    expect(report.findings).toEqual([]);
    const flush = report.contacts
      .filter((contact) => contact.kind === "FlushContact")
      .map((contact) => `${contact.a}<->${contact.b}`)
      .sort();
    expect(flush).toEqual(["pillar<->pond", "pond<->steps"]);
    expect(report.contacts.filter((c) => c.kind === "Intersecting")).toEqual([]);
    expect(report.contacts.filter((c) => c.kind === "NearGap")).toEqual([]);
    scene.free();
    session.free();
  });
});
