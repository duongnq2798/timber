import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadSculta } from "sculta-3d";
import { evalStrict } from "./build";
import { generateScripts, PART_NAMES, type PartName } from "./generate";
import {
  BASE_PLINTH_MARGIN,
  POND_COPING_HEIGHT,
  POND_RAILING_HEIGHT,
  STEP_WALL_HEIGHT,
  STEP_WALL_THICKNESS,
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
import {
  STEP_BUD_PROFILE,
  STEP_HEAD_POST_RISE,
  STEP_POST_SIZE,
} from "./parts/steps";

/** Total size budget for the three part GLBs (bytes). */
export const MAX_TOTAL_GLB_BYTES = 500 * 1024;

export type ContactPair = { a: string; b: string; kind: string | null; ok: boolean };

export type DimensionCheck = {
  name: string;
  expected: number;
  actual: number;
  tolerance: number;
  ok: boolean;
};

export type LintReport = {
  monument: string;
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
    clean: boolean;
    findings: unknown[];
    contacts: unknown[];
    text: string;
  };
  contactGraph: {
    required: ContactPair[];
    intersecting: unknown[];
    nearGaps: unknown[];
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

function dimensionChecks(
  parts: LintReport["strict"]["parts"],
): DimensionCheck[] {
  const data = loadBuildingData();
  const d = modelDimensions(data);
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
  if (pond === undefined || pillar === undefined || steps === undefined) {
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
  return checks;
}

/** Evaluate the assembly, lint it, verify contact graph and dimensions. */
export async function checkMonument(monument: string): Promise<LintReport> {
  const source = readAssemblySource(monument);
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

  const requiredPairs: [string, string][] = [
    ["pillar", "pond"],
    ["pond", "steps"],
  ];
  const required: ContactPair[] = requiredPairs.map(([a, b]) => {
    const contact = lint.contacts.find(
      (entry) =>
        (entry.a === a && entry.b === b) || (entry.a === b && entry.b === a),
    );
    return { a, b, kind: contact?.kind ?? null, ok: contact?.kind === "FlushContact" };
  });
  const intersecting = lint.contacts.filter((entry) => entry.kind === "Intersecting");
  const nearGaps = lint.contacts.filter((entry) => entry.kind === "NearGap");

  const dimensions = dimensionChecks(parts);
  const files: { path: string; bytes: number }[] = [];
  const expectedFiles = [
    ...PART_NAMES.map((name: PartName) => path.join(partsDir(monument), `${name}.glb`)),
    path.join(previewsDir(monument), "assembly-quad.png"),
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
    Object.values(parts).every(
      (part) =>
        part.watertight &&
        part.nonManifoldEdges === 0 &&
        part.boundaryEdges === 0 &&
        part.components === 1,
    );
  const contactOk =
    required.every((pair) => pair.ok) &&
    intersecting.length === 0 &&
    nearGaps.length === 0;
  const dimensionsOk = dimensions.length > 0 && dimensions.every((check) => check.ok);
  const sizeOk = totalGlbBytes <= MAX_TOTAL_GLB_BYTES;
  const lintOk = lint.clean && lint.findings.length === 0;

  const report: LintReport = {
    monument,
    strict: {
      ok: strictOk,
      booleanApproximate: observation.boolean_approximate,
      parts,
    },
    lint: {
      clean: lint.clean,
      findings: lint.findings,
      contacts: lint.contacts,
      text: lint.text,
    },
    contactGraph: { required, intersecting, nearGaps, ok: contactOk },
    dimensions,
    files,
    totalGlbBytes,
    maxGlbBytes: MAX_TOTAL_GLB_BYTES,
    ok: strictOk && lintOk && contactOk && dimensionsOk && sizeOk,
  };
  return report;
}

async function main(): Promise<void> {
  const monument = parseMonumentArg();
  const report = await checkMonument(monument);
  writeFileSync(lintReportPath(monument), `${JSON.stringify(report, null, 2)}\n`);
  const failed = [
    !report.strict.ok && "strict eval / watertight",
    !report.lint.clean && "sculta lint",
    !report.contactGraph.ok && "contact graph",
    !report.dimensions.every((check) => check.ok) && "dimensions",
    report.totalGlbBytes > report.maxGlbBytes && "GLB size budget",
  ].filter((entry): entry is string => typeof entry === "string");
  if (failed.length > 0) {
    throw new Error(`v0.3 check failed: ${failed.join(", ")}`);
  }
  console.log(
    `check ok: ${report.lint.text.split("\n")[0]}; ` +
      `contacts ${report.contactGraph.required
        .map((pair) => `${pair.a}<->${pair.b}=${pair.kind}`)
        .join(", ")}; total GLB ${report.totalGlbBytes} B`,
  );
}

if (isMainModule(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
