import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadSculta } from "sculta-3d";
import { evalStrict } from "./build";
import { PART_NAMES, type PartName } from "./generate";
import {
  loadHypergraph,
  type ContactRule,
  type DatumName,
  type Datums,
  type Hypergraph,
} from "./hypergraph";
import {
  BASE_PLINTH_MARGIN,
  POND_COPING_HEIGHT,
  POND_RAILING_HEIGHT,
  STEP_WALL_HEIGHT,
  STEP_WALL_THICKNESS,
  assemblyDimensions,
  loadBuildingData,
  modelDimensions,
  param,
} from "./load-data";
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
import { BEAM_HEIGHT } from "./parts/beams";
import { GATE_LEAF_BOTTOM_CLEARANCE } from "./parts/gate";
import {
  ROOF_CORNER_CAP_INSET,
  ROOF_CORNER_CAP_RISE,
  ROOF_CORNER_CAP_SIZE,
  ROOF_TILE_SURFACE_DROP,
} from "./parts/roof-tiles";
import {
  STEP_BUD_PROFILE,
  STEP_HEAD_POST_RISE,
  STEP_POST_SIZE,
} from "./parts/steps";
import { WALL_PANEL_HEIGHT } from "./parts/walls";

/** Total size budget for the thirteen part GLBs (bytes). */
export const MAX_TOTAL_GLB_BYTES = 2.5 * 1024 * 1024;

/** Lint findings allowed for parts that are several separate wooden members. */
const MULTI_SHELL_PARTS: PartName[] = ["dauDao"];

export type ContactPair = { a: string; b: string; kind: string | null; ok: boolean };

export type ForbiddenPair = { a: string; b: string; kind: string | null; ok: boolean };

export type DatumCheck = {
  name: DatumName;
  declared: number;
  expected: number;
  tolerance: number;
  ok: boolean;
};

export type DimensionCheck = {
  name: string;
  expected: number;
  actual: number;
  tolerance: number;
  ok: boolean;
};

export type LintReport = {
  monument: string;
  hypergraph: { id: string; version: string; root: string };
  datums: DatumCheck[];
  strict: {
    ok: boolean;
    booleanApproximate: boolean;
    parts: Record<
      string,
      {
        watertight: boolean;
        nonManifoldEdges: number;
        boundaryEdges: number;
        components: number;
        verts: number;
        tris: number;
        size: [number, number, number];
        bboxMin: [number, number, number];
        bboxMax: [number, number, number];
      }
    >;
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

/** Connected components of a contact graph rooted at the hypergraph root part. */
export function reachableParts(
  contacts: { a: string; b: string; kind: string }[],
  root: string = "pond",
): { reached: string[]; missing: string[] } {
  const adjacency = new Map<string, Set<string>>();
  for (const name of PART_NAMES) {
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
    reached: PART_NAMES.filter((name) => reached.has(name)),
    missing: PART_NAMES.filter((name) => !reached.has(name)),
  };
}

function findContactKind(
  contacts: { a: string; b: string; kind: string }[],
  a: string,
  b: string,
): string | null {
  const contact = contacts.find(
    (entry) => (entry.a === a && entry.b === b) || (entry.a === b && entry.b === a),
  );
  return contact?.kind ?? null;
}

/** Compare the hypergraph datums against the values derived from building data. */
export function datumChecks(
  declared: Datums,
  data: ReturnType<typeof loadBuildingData>,
): DatumCheck[] {
  const a = assemblyDimensions(data);
  const expected: Record<DatumName, number> = {
    waterZ: 0,
    bankTopZ: a.bankHeight,
    pillarTopZ: a.pillarHeight,
    floorTopZ: a.floorTopY,
    eaveZ: a.eaveZ,
    ridgeZ: a.roofRidgeZ,
  };
  const tolerance = 1e-6;
  return (Object.keys(expected) as DatumName[]).map((name) => ({
    name,
    declared: declared[name],
    expected: Math.round(expected[name] * 1e6) / 1e6,
    tolerance,
    ok: Math.abs(declared[name] - expected[name]) <= tolerance,
  }));
}

function pairChecks(
  rules: ContactRule[],
  contacts: { a: string; b: string; kind: string }[],
  accept: (kind: string | null) => boolean,
): ContactPair[] {
  return rules.map(({ a, b }) => {
    const kind = findContactKind(contacts, a, b);
    return { a, b, kind, ok: accept(kind) };
  });
}

/** Expected shell count per part: corner finials are four separate members. */
export function expectedComponents(name: PartName, data: ReturnType<typeof loadBuildingData>): number {
  if (name === "dauDao") {
    return Math.max(1, assemblyDimensions(data).roofCornerCount);
  }
  return 1;
}

function dimensionChecks(
  parts: LintReport["strict"]["parts"],
): DimensionCheck[] {
  const data = loadBuildingData();
  const d = modelDimensions(data);
  const a = assemblyDimensions(data);
  const checks: DimensionCheck[] = [];
  const add = (name: string, expected: number, actual: number, tolerance = 1e-6) => {
    checks.push({
      name,
      expected,
      actual: Math.round(actual * 1e6) / 1e6,
      tolerance,
      ok: Math.abs(expected - actual) <= tolerance,
    });
  };
  const pond = parts.pond;
  const pillar = parts.pillar;
  const steps = parts.steps;
  const gate = parts.gate;
  const struts = parts.struts;
  const floorFrame = parts.floorFrame;
  const columns = parts.columns;
  const beams = parts.beams;
  const walls = parts.walls;
  const roofTiles = parts.roofTiles;
  const dauDao = parts.dauDao;
  const ridgeOrnament = parts.ridgeOrnament;
  if (
    pond === undefined ||
    pillar === undefined ||
    steps === undefined ||
    gate === undefined ||
    struts === undefined ||
    floorFrame === undefined ||
    columns === undefined ||
    beams === undefined ||
    walls === undefined ||
    roofTiles === undefined ||
    dauDao === undefined ||
    ridgeOrnament === undefined
  ) {
    return checks;
  }
  const budOverhang = Math.max(...STEP_BUD_PROFILE.map(([r]) => r)) - STEP_POST_SIZE / 2;
  add("pond.width (pond.side + 2 × plinth margin)", d.pondSide + 2 * BASE_PLINTH_MARGIN, pond.size[0]);
  add(
    "pond.top (bankHeight + coping + railing)",
    d.bankHeight + POND_COPING_HEIGHT + POND_RAILING_HEIGHT,
    pond.bboxMax[2],
  );
  add("pillar.height", param(data, "pillar.height"), pillar.size[2]);
  add(
    "pillar.outer diameter (diameter + 2 × plinth projection)",
    d.pillarDiameter + 2 * param(data, "pillar.plinthProjection"),
    pillar.size[0],
  );
  add("pillar.base on pond floor", 0, pillar.bboxMin[2]);
  add("steps.base on pond floor", 0, steps.bboxMin[2]);
  add(
    "steps.width with both side walls and newel posts",
    d.stepsWidth + 2 * STEP_WALL_THICKNESS + 2 * budOverhang,
    steps.size[0],
  );
  add(
    "steps.top above floor (side wall + head post + bud)",
    d.floorTopY +
      STEP_WALL_HEIGHT +
      STEP_HEAD_POST_RISE +
      Math.max(...STEP_BUD_PROFILE.map(([, h]) => h)) -
      0.005,
    steps.bboxMax[2],
    1e-5,
  );
  add("gate.threshold on pond plinth", 0, gate.bboxMin[2]);
  add(
    "gate.top (bankHeight + leaf clearance + gate.height)",
    d.bankHeight + GATE_LEAF_BOTTOM_CLEARANCE + a.gateHeight,
    gate.bboxMax[2],
  );
  add("struts inside floor footprint", a.floorHalf, struts.bboxMax[0]);
  add("floorFrame.width (pavilion.side)", a.pavilionSide, floorFrame.size[0]);
  add("floorFrame.depth (pavilion.side)", a.pavilionSide, floorFrame.size[1]);
  add("floorFrame.beam underside", a.floorBeamBottomZ, floorFrame.bboxMin[2]);
  add("floorFrame.top", a.floorTopY, floorFrame.bboxMax[2]);
  add("columns.height (pavilion.floorToEave)", a.floorToEave, columns.size[2]);
  add("columns.base on floor", a.floorTopY, columns.bboxMin[2]);
  add("beams.base on eave", a.eaveZ, beams.bboxMin[2]);
  add("beams.top (eave + beam height)", a.eaveZ + BEAM_HEIGHT, beams.bboxMax[2]);
  add("walls.base on floor", a.floorTopY, walls.bboxMin[2]);
  add(
    "walls.top (floor + railing + lattice panel)",
    a.floorTopY + a.railingHeight + WALL_PANEL_HEIGHT,
    walls.bboxMax[2],
  );
  add("roofTiles.ridge top", a.roofRidgeZ, roofTiles.bboxMax[2]);
  add(
    "roofTiles.eave span (eaveSide + corner caps)",
    a.roofEaveSide + ROOF_CORNER_CAP_SIZE - 2 * ROOF_CORNER_CAP_INSET,
    roofTiles.size[0],
  );
  add(
    "roofTiles.eave underside near eave line",
    a.eaveZ - ROOF_TILE_SURFACE_DROP,
    roofTiles.bboxMin[2],
    0.03,
  );
  add(
    "dauDao.seat on eave corner caps",
    a.eaveZ + a.roofCornerLift + ROOF_CORNER_CAP_RISE,
    dauDao.bboxMin[2],
  );
  add("ridgeOrnament.base on ridge cap", a.roofRidgeZ, ridgeOrnament.bboxMin[2]);
  add(
    "ridgeOrnament.height (ridge.ornamentHeight)",
    a.roofRidgeZ + a.ridgeOrnamentHeight,
    ridgeOrnament.bboxMax[2],
    0.02,
  );
  add(
    "ridgeOrnament.length (ridge.ornamentLength)",
    a.ridgeOrnamentLength,
    ridgeOrnament.size[0],
    0.01,
  );
  return checks;
}

/** Evaluate the assembly, lint it, verify contact graph and dimensions. */
export async function checkMonument(monument: string): Promise<LintReport> {
  const source = readAssemblySource(monument);
  const hypergraph: Hypergraph = loadHypergraph(monument);
  const data = loadBuildingData();
  const engine = await loadSculta();
  const session = engine.createSession();
  const observation = evalStrict(session, source, "assembly");
  const lint = session.lint();

  const parts: LintReport["strict"]["parts"] = {};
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
  session.free();

  const required = pairChecks(
    hypergraph.requiredContacts,
    lint.contacts,
    (kind) => kind === "FlushContact",
  );
  const forbidden = pairChecks(
    hypergraph.forbiddenIntersections,
    lint.contacts,
    (kind) => kind !== "Intersecting",
  );
  const intersecting = lint.contacts.filter((entry) => entry.kind === "Intersecting");
  const nearGaps = lint.contacts.filter((entry) => entry.kind === "NearGap");
  const reach = reachableParts(lint.contacts, hypergraph.root);
  const connectivity = {
    connected: reach.missing.length === 0,
    reached: reach.reached,
    missing: reach.missing,
  };
  const blockingFindings = lint.findings.filter((finding) => {
    const record = finding as { code?: string; part?: string };
    return !(
      record.code === "FLOATING_SHELL" &&
      record.part !== undefined &&
      MULTI_SHELL_PARTS.includes(record.part as PartName)
    );
  });

  const dimensions = dimensionChecks(parts);
  const datums = datumChecks(hypergraph.datums, data);
  const files: { path: string; bytes: number }[] = [];
  const expectedFiles = [
    ...PART_NAMES.map((name: PartName) => path.join(partsDir(monument), `${name}.glb`)),
    path.join(previewsDir(monument), "assembly-quad.png"),
    path.join(previewsDir(monument), "closeup-pavilion.png"),
    path.join(blueprintsDir(monument), "assembly.svg"),
  ];
  for (const file of expectedFiles) {
    if (!existsSync(file)) {
      throw new Error(`Missing output ${rel(file)}; run "make build" first`);
    }
    files.push({ path: rel(file), bytes: statSync(file).size });
  }
  const totalGlbBytes = files
    .filter((file) => file.path.endsWith(".glb"))
    .reduce((sum, file) => sum + file.bytes, 0);

  const strictOk =
    observation.ok &&
    !observation.boolean_approximate &&
    Object.keys(parts).length === PART_NAMES.length &&
    PART_NAMES.every((name) => {
      const part = parts[name];
      return (
        part !== undefined &&
        part.watertight &&
        part.nonManifoldEdges === 0 &&
        part.boundaryEdges === 0 &&
        part.components === expectedComponents(name, data)
      );
    });
  const contactOk =
    required.every((pair) => pair.ok) &&
    forbidden.every((pair) => pair.ok) &&
    intersecting.length === 0 &&
    nearGaps.length === 0 &&
    connectivity.connected;
  const datumsOk = datums.every((check) => check.ok);
  const dimensionsOk = dimensions.length > 0 && dimensions.every((check) => check.ok);
  const sizeOk = totalGlbBytes <= MAX_TOTAL_GLB_BYTES;
  const lintOk = blockingFindings.length === 0;

  const report: LintReport = {
    monument,
    hypergraph: {
      id: hypergraph.id,
      version: hypergraph.version,
      root: hypergraph.root,
    },
    datums,
    strict: {
      ok: strictOk,
      booleanApproximate: observation.boolean_approximate,
      parts,
    },
    lint: {
      ok: lintOk,
      clean: lint.clean,
      findings: lint.findings,
      blockingFindings,
      contacts: lint.contacts,
      text: lint.text,
    },
    contactGraph: { required, forbidden, intersecting, nearGaps, connectivity, ok: contactOk },
    dimensions,
    files,
    totalGlbBytes,
    maxGlbBytes: MAX_TOTAL_GLB_BYTES,
    ok: strictOk && lintOk && contactOk && datumsOk && dimensionsOk && sizeOk,
  };
  return report;
}

async function main(): Promise<void> {
  const monument = parseMonumentArg();
  const report = await checkMonument(monument);
  writeFileSync(lintReportPath(monument), `${JSON.stringify(report, null, 2)}\n`);
  const failed = [
    !report.strict.ok && "strict eval / watertight",
    !report.lint.ok && "sculta lint",
    !report.contactGraph.ok && "contact graph",
    !report.datums.every((check) => check.ok) && "datums",
    !report.dimensions.every((check) => check.ok) && "dimensions",
    report.totalGlbBytes > report.maxGlbBytes && "GLB size budget",
  ].filter((entry): entry is string => typeof entry === "string");
  if (failed.length > 0) {
    const badDimensions = report.dimensions
      .filter((check) => !check.ok)
      .map((check) => `${check.name}: expected ${check.expected}, got ${check.actual}`);
    const badDatums = report.datums
      .filter((check) => !check.ok)
      .map((check) => `${check.name}: declared ${check.declared}, expected ${check.expected}`);
    const details = [...badDatums, ...badDimensions];
    throw new Error(
      `v0.5 check failed: ${failed.join(", ")}${details.length > 0 ? ` (${details.join("; ")})` : ""}`,
    );
  }
  console.log(
    `check ok: ${report.lint.text.split("\n")[0]}; ` +
      `parts ${report.strict.ok ? PART_NAMES.length : 0}/${PART_NAMES.length}; ` +
      `contacts ${report.contactGraph.required.length} required + ` +
      `${report.contactGraph.forbidden.length} forbidden, ` +
      `datums ${report.datums.length}, ` +
      `connected ${report.contactGraph.connectivity.reached.length}/${PART_NAMES.length}; ` +
      `total GLB ${report.totalGlbBytes} B`,
  );
}

if (isMainModule(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
