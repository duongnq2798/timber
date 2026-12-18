import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadSculta, type ScultaEngine, type ScultaPartContact } from "sculta-3d";
import { evalStrict } from "./build";
import { fmt } from "./load-data";
import {
  loadHypergraph,
  type ContactRule,
  type Datums,
  type Hypergraph,
} from "./hypergraph";
import {
  type ClearanceZone,
  type DimensionCheck,
  type MonumentModel,
  type PartStats,
} from "./monument";
import { loadMonumentModel } from "./monuments";
import {
  blueprintsDir,
  isMainModule,
  lintReportPath,
  parseMonumentArg,
  partsDir,
  previewsDir,
  PROJECT_ROOT,
  scriptPath,
} from "./paths";

export type { DimensionCheck } from "./monument";

/** Total size budget for one monument's part GLBs (bytes). */
export const MAX_TOTAL_GLB_BYTES = 2.5 * 1024 * 1024;

/** Prefix of the probe parts that stand in for the entry walkways. */
export const CLEARANCE_PROBE_PREFIX = "entryClearance__";

type Contact = { a: string; b: string; kind: string };

export type ContactPair = { a: string; b: string; kind: string | null; ok: boolean };

export type ForbiddenPair = ContactPair;

export type DatumCheck = {
  name: string;
  declared: number | null;
  expected: number | null;
  tolerance: number;
  ok: boolean;
};

export type ClearanceCheck = {
  id: string;
  declared: ClearanceZone;
  expected: ClearanceZone | null;
  matchesData: boolean;
  blockers: string[];
  ok: boolean;
};

export type LintReport = {
  monument: string;
  hypergraph: { id: string; version: string; root: string };
  datums: DatumCheck[];
  strict: {
    ok: boolean;
    booleanApproximate: boolean;
    parts: Record<string, PartStats>;
  };
  lint: {
    ok: boolean;
    clean: boolean;
    findings: unknown[];
    blockingFindings: unknown[];
    contacts: unknown[];
    text: string;
  };
  contactGraph: {
    required: ContactPair[];
    forbidden: ForbiddenPair[];
    intersecting: unknown[];
    nearGaps: unknown[];
    connectivity: { connected: boolean; reached: string[]; missing: string[] };
    ok: boolean;
  };
  entryClearance: { zones: ClearanceCheck[]; ok: boolean };
  dimensions: DimensionCheck[];
  files: { path: string; bytes: number }[];
  totalGlbBytes: number;
  maxGlbBytes: number;
  ok: boolean;
};

function rel(filePath: string): string {
  return path.relative(PROJECT_ROOT, filePath).split(path.sep).join("/");
}

function readAssemblySource(monument: string): string {
  const file = scriptPath(monument, "assembly");
  if (!existsSync(file)) {
    throw new Error(
      `Missing ${rel(file)}; run "make generate" (or "make pipeline") first`,
    );
  }
  return readFileSync(file, "utf8");
}

/** Parts reachable from the hypergraph root through flush contacts. */
export function reachableParts(
  contacts: Contact[],
  root: string,
  partNames: readonly string[],
): { reached: string[]; missing: string[] } {
  const adjacency = new Map<string, Set<string>>();
  for (const name of partNames) {
    adjacency.set(name, new Set());
  }
  for (const contact of contacts) {
    if (contact.kind !== "FlushContact") {
      continue;
    }
    adjacency.get(contact.a)?.add(contact.b);
    adjacency.get(contact.b)?.add(contact.a);
  }
  const reached = new Set<string>([root]);
  const queue: string[] = [root];
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) {
      break;
    }
    for (const next of adjacency.get(current) ?? []) {
      if (!reached.has(next)) {
        reached.add(next);
        queue.push(next);
      }
    }
  }
  return {
    reached: partNames.filter((name) => reached.has(name)),
    missing: partNames.filter((name) => !reached.has(name)),
  };
}

function findContactKind(contacts: Contact[], a: string, b: string): string | null {
  const contact = contacts.find(
    (entry) => (entry.a === a && entry.b === b) || (entry.a === b && entry.b === a),
  );
  return contact?.kind ?? null;
}

/** Compare the declared hypergraph datums with the values derived from the data. */
export function datumChecks(
  declared: Datums,
  expected: Record<string, number>,
): DatumCheck[] {
  const tolerance = 1e-6;
  const names = [...new Set([...Object.keys(expected), ...Object.keys(declared)])];
  return names.map((name) => {
    const want = expected[name];
    const have = declared[name];
    const ok =
      want !== undefined && have !== undefined && Math.abs(have - want) <= tolerance;
    return {
      name,
      declared: have ?? null,
      expected: want === undefined ? null : Math.round(want * 1e6) / 1e6,
      tolerance,
      ok,
    };
  });
}

function pairChecks(
  rules: ContactRule[],
  contacts: Contact[],
  accept: (kind: string | null) => boolean,
): ContactPair[] {
  return rules.map(({ a, b }) => {
    const kind = findContactKind(contacts, a, b);
    return { a, b, kind, ok: accept(kind) };
  });
}

function sameZone(a: ClearanceZone, b: ClearanceZone, tolerance = 1e-6): boolean {
  const close = (x: readonly number[], y: readonly number[]): boolean =>
    x.every((value, axis) => Math.abs(value - (y[axis] ?? Number.NaN)) <= tolerance);
  return close(a.min, b.min) && close(a.max, b.max);
}

/** Sculta-Pipe box standing in for one walkway, named so lint reports its contacts. */
export function clearanceProbe(zone: ClearanceZone): string {
  const size = zone.max.map((value, axis) => value - (zone.min[axis] ?? 0));
  const centre = zone.max.map((value, axis) => (value + (zone.min[axis] ?? 0)) / 2);
  return (
    `${CLEARANCE_PROBE_PREFIX}${zone.id.replace(/[^A-Za-z0-9_]/g, "_")} = ` +
    `box(${size.map(fmt).join(", ")}, at=(${centre.map(fmt).join(", ")}))`
  );
}

/** Parts that interpenetrate a walkway probe, from the probe scene's lint contacts. */
export function clearanceBlockers(
  zone: ClearanceZone,
  contacts: readonly ScultaPartContact[],
  partNames: readonly string[],
): string[] {
  const probe = clearanceProbe(zone).split(" = ")[0] ?? "";
  return contacts
    .filter((contact) => contact.kind === "Intersecting")
    .map((contact) => (contact.a === probe ? contact.b : contact.b === probe ? contact.a : null))
    .filter((name): name is string => name !== null && partNames.includes(name))
    .sort();
}

/**
 * Check every declared walkway: it must match the zone derived from the data,
 * and no part of the assembly may interpenetrate it.
 */
export function entryClearanceChecks(
  engine: ScultaEngine,
  assembly: string,
  model: MonumentModel,
  declared: readonly ClearanceZone[],
): ClearanceCheck[] {
  const expected = model.expectedEntryClearance();
  const session = engine.createSession();
  try {
    const probes = declared.map(clearanceProbe).join("\n");
    evalStrict(session, `${assembly}\n${probes}\n`, "entryClearance");
    const contacts = session.lint().contacts;
    const declaredIds = new Set(declared.map((zone) => zone.id));
    const missing: ClearanceCheck[] = expected
      .filter((zone) => !declaredIds.has(zone.id))
      .map((zone) => ({
        id: zone.id,
        declared: zone,
        expected: zone,
        matchesData: false,
        blockers: [],
        ok: false,
      }));
    const checks = declared.map((zone) => {
      const want = expected.find((candidate) => candidate.id === zone.id) ?? null;
      const matchesData = want !== null && sameZone(zone, want);
      const blockers = clearanceBlockers(zone, contacts, model.partNames);
      return {
        id: zone.id,
        declared: zone,
        expected: want,
        matchesData,
        blockers,
        ok: matchesData && blockers.length === 0,
      };
    });
    return [...checks, ...missing];
  } finally {
    session.free();
  }
}

function strictParts(
  observation: ReturnType<typeof evalStrict>,
): Record<string, PartStats> {
  const parts: Record<string, PartStats> = {};
  for (const [name, inv] of Object.entries(observation.parts)) {
    parts[name] = {
      watertight: inv.watertight,
      nonManifoldEdges: inv.non_manifold_edges,
      boundaryEdges: inv.boundary_edges,
      components: inv.components,
      verts: inv.verts,
      tris: inv.tris,
      size: inv.size,
      bboxMin: inv.bbox_min,
      bboxMax: inv.bbox_max,
    };
  }
  return parts;
}

function outputFiles(model: MonumentModel): { path: string; bytes: number }[] {
  const monument = model.id;
  const expectedFiles = [
    ...model.partNames.map((name) => path.join(partsDir(monument), `${name}.glb`)),
    path.join(previewsDir(monument), "assembly-quad.png"),
    path.join(previewsDir(monument), "closeup-pavilion.png"),
    path.join(blueprintsDir(monument), "assembly.svg"),
  ];
  return expectedFiles.map((file) => {
    if (!existsSync(file)) {
      throw new Error(`Missing output ${rel(file)}; run "make build" first`);
    }
    return { path: rel(file), bytes: statSync(file).size };
  });
}

function contactGraph(
  contacts: Contact[],
  hypergraph: Hypergraph,
  model: MonumentModel,
): LintReport["contactGraph"] {
  const required = pairChecks(
    hypergraph.requiredContacts,
    contacts,
    (kind) => kind === "FlushContact",
  );
  const forbidden = pairChecks(
    hypergraph.forbiddenIntersections,
    contacts,
    (kind) => kind !== "Intersecting",
  );
  const intersecting = contacts.filter((entry) => entry.kind === "Intersecting");
  const nearGaps = contacts.filter((entry) => entry.kind === "NearGap");
  const reach = reachableParts(contacts, hypergraph.root, model.partNames);
  const connectivity = {
    connected: reach.missing.length === 0,
    reached: reach.reached,
    missing: reach.missing,
  };
  const ok =
    required.every((pair) => pair.ok) &&
    forbidden.every((pair) => pair.ok) &&
    intersecting.length === 0 &&
    nearGaps.length === 0 &&
    connectivity.connected;
  return { required, forbidden, intersecting, nearGaps, connectivity, ok };
}

/** Evaluate the assembly, lint it, verify contact graph, walkways and dimensions. */
export async function checkMonument(model: MonumentModel): Promise<LintReport> {
  const monument = model.id;
  const source = readAssemblySource(monument);
  const hypergraph = loadHypergraph(monument);
  const engine = await loadSculta();
  const session = engine.createSession();
  const observation = evalStrict(session, source, "assembly");
  const lint = session.lint();
  const parts = strictParts(observation);
  session.free();

  const graph = contactGraph(lint.contacts, hypergraph, model);
  const blockingFindings = lint.findings.filter(
    (finding) =>
      !(finding.code === "FLOATING_SHELL" && model.multiShellParts.includes(finding.part)),
  );
  const zones = entryClearanceChecks(engine, source, model, hypergraph.entryClearance);
  const dimensions = model.dimensionChecks(parts);
  const datums = datumChecks(hypergraph.datums, model.expectedDatums());
  const files = outputFiles(model);
  const totalGlbBytes = files
    .filter((file) => file.path.endsWith(".glb"))
    .reduce((sum, file) => sum + file.bytes, 0);

  const strictOk =
    observation.ok &&
    !observation.boolean_approximate &&
    Object.keys(parts).length === model.partNames.length &&
    model.partNames.every((name) => {
      const part = parts[name];
      return (
        part !== undefined &&
        part.watertight &&
        part.nonManifoldEdges === 0 &&
        part.boundaryEdges === 0 &&
        part.components === model.expectedComponents(name)
      );
    });
  const clearanceOk = zones.length > 0 && zones.every((zone) => zone.ok);
  const datumsOk = datums.every((check) => check.ok);
  const dimensionsOk = dimensions.length > 0 && dimensions.every((check) => check.ok);
  const sizeOk = totalGlbBytes <= MAX_TOTAL_GLB_BYTES;
  const lintOk = blockingFindings.length === 0;

  return {
    monument,
    hypergraph: { id: hypergraph.id, version: hypergraph.version, root: hypergraph.root },
    datums,
    strict: { ok: strictOk, booleanApproximate: observation.boolean_approximate, parts },
    lint: {
      ok: lintOk,
      clean: lint.clean,
      findings: lint.findings,
      blockingFindings,
      contacts: lint.contacts,
      text: lint.text,
    },
    contactGraph: graph,
    entryClearance: { zones, ok: clearanceOk },
    dimensions,
    files,
    totalGlbBytes,
    maxGlbBytes: MAX_TOTAL_GLB_BYTES,
    ok:
      strictOk && lintOk && graph.ok && clearanceOk && datumsOk && dimensionsOk && sizeOk,
  };
}

/** One line per failed gate, with the offending values. */
export function failureDetails(report: LintReport): string[] {
  const failed = [
    !report.strict.ok && "strict eval / watertight",
    !report.lint.ok && "sculta lint",
    !report.contactGraph.ok && "contact graph",
    !report.entryClearance.ok && "entryClearance",
    !report.datums.every((check) => check.ok) && "datums",
    !report.dimensions.every((check) => check.ok) && "dimensions",
    report.totalGlbBytes > report.maxGlbBytes && "GLB size budget",
  ].filter((entry): entry is string => typeof entry === "string");
  const details = [
    ...report.datums
      .filter((check) => !check.ok)
      .map((check) => `${check.name}: declared ${check.declared}, expected ${check.expected}`),
    ...report.entryClearance.zones
      .filter((zone) => !zone.ok)
      .map((zone) =>
        zone.blockers.length > 0
          ? `entry ${zone.id} blocked by ${zone.blockers.join(", ")}`
          : `entry ${zone.id} does not match the data-derived walkway`,
      ),
    ...report.dimensions
      .filter((check) => !check.ok)
      .map((check) => `${check.name}: expected ${check.expected}, got ${check.actual}`),
  ];
  return failed.length === 0 ? [] : [`${failed.join(", ")}`, ...details];
}

async function main(): Promise<void> {
  const model = loadMonumentModel(parseMonumentArg());
  const report = await checkMonument(model);
  writeFileSync(lintReportPath(model.id), `${JSON.stringify(report, null, 2)}\n`);
  const failures = failureDetails(report);
  if (failures.length > 0) {
    const [summary, ...details] = failures;
    throw new Error(
      `${model.id} check failed: ${summary}${details.length > 0 ? ` (${details.join("; ")})` : ""}`,
    );
  }
  const total = model.partNames.length;
  console.log(
    `check ok: ${report.lint.text.split("\n")[0]}; ` +
      `parts ${total}/${total}; ` +
      `contacts ${report.contactGraph.required.length} required + ` +
      `${report.contactGraph.forbidden.length} forbidden, ` +
      `datums ${report.datums.length}, ` +
      `entryClearance ${report.entryClearance.zones.length} zone(s) clear, ` +
      `connected ${report.contactGraph.connectivity.reached.length}/${total}; ` +
      `total GLB ${report.totalGlbBytes} B`,
  );
}

if (isMainModule(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
