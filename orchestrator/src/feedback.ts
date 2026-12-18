/**
 * Feedback summarizers for the CAD repair loop.
 *
 * Three modes exist: `v1_raw` (verbatim lint output), `v2_compact` (short summary plus
 * failures) and `v3_anchored` (the default). In `v3_anchored` every datum states the
 * fixed-spec target next to the value the current parameters produce, so the model never
 * chases its own declared number, and the full bottom-to-top datum chain is marked ok/FAIL.
 */
import type {
  ContactEdge,
  FeedbackMode,
  LintDatum,
  LintDimension,
  LintFinding,
  LintReportSummary,
  PartLint,
} from "./types";

const RAW_OUTPUT_LIMIT = 2000;

const CLEARANCE_GUIDANCE =
  "Do not place a pillar, wall or prop on the entry axis; keep the stair and doorway " +
  "walkway clear from floor to eave.";
const GABLE_GUIDANCE =
  "Trim beams flush inside the gable face: no beam may pierce the plaster or cross " +
  "another member.";

interface EntryClearanceZone {
  id: string;
  ok: boolean;
  blockers: string[];
}

interface EntryClearanceSummary {
  ok: boolean;
  zones: EntryClearanceZone[];
}

function readEntryClearance(report: LintReportSummary): EntryClearanceSummary | undefined {
  const raw = (report as LintReportSummary & { entryClearance?: unknown }).entryClearance;
  if (!isRecord(raw)) return undefined;
  if (typeof raw["ok"] !== "boolean" || !Array.isArray(raw["zones"])) return undefined;
  const zones: EntryClearanceZone[] = [];
  for (const item of raw["zones"]) {
    if (!isRecord(item) || typeof item["id"] !== "string" || typeof item["ok"] !== "boolean") {
      continue;
    }
    const blockers = Array.isArray(item["blockers"])
      ? item["blockers"].filter((blocker): blocker is string => typeof blocker === "string")
      : [];
    zones.push({ id: item["id"], ok: item["ok"], blockers });
  }
  return { ok: raw["ok"], zones };
}

function entryClearanceV3(report: LintReportSummary): string[] {
  const clearance = readEntryClearance(report);
  const failingZones = (clearance?.zones ?? []).filter((zone) => !zone.ok);
  if (clearance === undefined || (clearance.ok && failingZones.length === 0)) {
    return [];
  }
  const lines = ["Entry clearance: FAIL"];
  for (const zone of failingZones) {
    const blockers = zone.blockers.length > 0 ? `: ${zone.blockers.join(", ")}` : "";
    lines.push(`  [FAIL] ${zone.id} blocked${blockers}`);
  }
  if (failingZones.length === 0) {
    lines.push("  [FAIL] entryClearance reported ok=false");
  }
  lines.push(`  Fix: ${CLEARANCE_GUIDANCE}`);
  return lines;
}

function gableBeamGuidanceV3(failures: FailureSummary): string[] {
  if (failures.intersecting.length === 0) return [];
  return [`Beam junctions: ${GABLE_GUIDANCE}`];
}

interface FailureSummary {
  datums: LintDatum[];
  dimensions: LintDimension[];
  requiredContacts: ContactEdge[];
  forbiddenContacts: ContactEdge[];
  intersecting: ContactEdge[];
  nearGaps: ContactEdge[];
  missingParts: string[];
  disconnected: boolean;
  wetParts: Array<{ name: string; part: PartLint }>;
  findings: LintFinding[];
  lintFailed: boolean;
  budgetIssues: string[];
  glbUsage?: { total: number; max: number };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fmtMeters(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  return String(Number(value.toFixed(4)));
}

function fmtSignedDelta(delta: number): string {
  const rounded = Number(delta.toFixed(4));
  return rounded > 0 ? `+${rounded}` : String(rounded);
}

function truncate(text: string, limit: number): string {
  return text.length <= limit ? text : `${text.slice(0, limit)}… [truncated]`;
}

function edgeLabel(edge: ContactEdge): string {
  return `${edge.a} -> ${edge.b} (${edge.kind ?? "no-contact"})`;
}

function collectBudgetIssues(report: LintReportSummary): string[] {
  const issues: string[] = [];
  for (const [key, value] of Object.entries(report.budget ?? {})) {
    if (value === false || (isRecord(value) && value.ok === false)) {
      issues.push(`${key}: over budget`);
    }
  }
  if (
    report.totalGlbBytes !== undefined &&
    report.maxGlbBytes !== undefined &&
    report.totalGlbBytes > report.maxGlbBytes
  ) {
    issues.push(`glb bytes ${report.totalGlbBytes} > max ${report.maxGlbBytes}`);
  }
  return issues;
}

function summarizeFailures(report: LintReportSummary): FailureSummary {
  const graph = report.contactGraph;
  const findings = (report.lint?.findings ?? []).filter(
    (finding) => finding.severity !== "warn" && finding.severity !== "info",
  );
  const summary: FailureSummary = {
    datums: report.datums.filter((datum) => !datum.ok),
    dimensions: report.dimensions.filter((dim) => !dim.ok),
    requiredContacts: graph.required.filter((edge) => !edge.ok),
    forbiddenContacts: graph.forbidden.filter((edge) => !edge.ok),
    intersecting: graph.intersecting,
    nearGaps: graph.nearGaps,
    missingParts: graph.connectivity.missing,
    disconnected: !graph.connectivity.connected,
    wetParts: Object.entries(report.strict.parts)
      .filter(
        ([, part]) => !part.watertight || part.nonManifoldEdges > 0 || part.boundaryEdges > 0,
      )
      .map(([name, part]) => ({ name, part })),
    findings,
    lintFailed: report.lint?.ok === false,
    budgetIssues: collectBudgetIssues(report),
  };
  if (report.totalGlbBytes !== undefined && report.maxGlbBytes !== undefined) {
    summary.glbUsage = { total: report.totalGlbBytes, max: report.maxGlbBytes };
  }
  return summary;
}

/**
 * Count every defect in a lint report so the CAD loop can detect regressions.
 *
 * Counts failing datums, dimensions, contact-graph edges/gaps/connectivity, non-watertight
 * parts, blocking lint findings and budget overruns. A report with `ok === false` and no
 * countable sub-defect still counts as one defect.
 *
 * @param report - Parsed lint report summary.
 * @returns Non-negative integer defect count; zero when the report passes cleanly.
 */
export function countLintDefects(report: LintReportSummary): number {
  const failures = summarizeFailures(report);
  const connectivityDefects =
    failures.disconnected && failures.missingParts.length === 0 ? 1 : 0;
  const lintDefects = failures.lintFailed && failures.findings.length === 0 ? 1 : 0;
  const count =
    failures.datums.length +
    failures.dimensions.length +
    failures.requiredContacts.length +
    failures.forbiddenContacts.length +
    failures.intersecting.length +
    failures.nearGaps.length +
    failures.missingParts.length +
    connectivityDefects +
    failures.wetParts.length +
    failures.findings.length +
    lintDefects +
    failures.budgetIssues.length;
  return !report.ok && count === 0 ? 1 : count;
}

function datumChainV3(datums: LintDatum[]): string[] {
  if (datums.length === 0) return ["  (no datums reported)"];
  return datums.map((datum) => {
    const delta = datum.declared - datum.expected;
    const status = datum.ok ? "ok" : "FAIL";
    const tolerance = datum.ok ? "" : `, tolerance ${fmtMeters(datum.tolerance)} m`;
    return (
      `  [${status}] ${datum.name}: target ${fmtMeters(datum.expected)} m ` +
      "(fixed spec, do not chase the other number); " +
      `current parameters give ${fmtMeters(datum.declared)} m ` +
      `(off by ${fmtSignedDelta(delta)} m${tolerance})`
    );
  });
}

function contactGraphV3(report: LintReportSummary, failures: FailureSummary): string[] {
  const graph = report.contactGraph;
  const issueCount =
    failures.requiredContacts.length +
    failures.forbiddenContacts.length +
    failures.intersecting.length +
    failures.nearGaps.length +
    failures.missingParts.length +
    (failures.disconnected ? 1 : 0);
  if (issueCount === 0 && graph.ok) {
    return [
      `Contact graph: ok (${graph.required.length} required, ` +
        `${graph.forbidden.length} forbidden)`,
    ];
  }
  const lines = [`Contact graph: FAIL (${issueCount} issues)`];
  for (const edge of failures.requiredContacts) {
    lines.push(`  [FAIL] required contact missing: ${edgeLabel(edge)}`);
  }
  for (const edge of failures.forbiddenContacts) {
    lines.push(`  [FAIL] forbidden contact present: ${edgeLabel(edge)}`);
  }
  for (const edge of failures.intersecting) {
    lines.push(`  [FAIL] parts intersect: ${edgeLabel(edge)}`);
  }
  for (const edge of failures.nearGaps) {
    lines.push(`  [FAIL] near gap (too close, not touching): ${edgeLabel(edge)}`);
  }
  if (failures.disconnected) {
    const missing = failures.missingParts.join(", ") || "(none listed)";
    lines.push(`  [FAIL] connectivity: parts not connected to root: ${missing}`);
  }
  return lines;
}

function watertightV3(report: LintReportSummary, failures: FailureSummary): string[] {
  const total = Object.keys(report.strict.parts).length;
  if (failures.wetParts.length === 0) return [`Watertight parts: ok (${total} parts)`];
  const lines = [`Watertight parts: FAIL (${failures.wetParts.length}/${total} parts)`];
  for (const { name, part } of failures.wetParts) {
    lines.push(
      `  [FAIL] ${name}: watertight=${part.watertight}, ` +
        `nonManifoldEdges=${part.nonManifoldEdges}, boundaryEdges=${part.boundaryEdges}, ` +
        `components=${part.components}`,
    );
  }
  return lines;
}

function dimensionsV3(report: LintReportSummary, failures: FailureSummary): string[] {
  const total = report.dimensions.length;
  if (failures.dimensions.length === 0) return [`Dimensions: ok (${total}/${total})`];
  const lines = [`Dimensions: FAIL (${failures.dimensions.length}/${total} failing)`];
  for (const dim of failures.dimensions) {
    const delta = dim.actual - dim.expected;
    lines.push(
      `  [FAIL] ${dim.name}: target ${fmtMeters(dim.expected)} m, ` +
        `actual ${fmtMeters(dim.actual)} m (off by ${fmtSignedDelta(delta)} m, ` +
        `tolerance ${fmtMeters(dim.tolerance)} m)`,
    );
  }
  return lines;
}

function budgetV3(failures: FailureSummary): string[] {
  const usage = failures.glbUsage;
  const usageText = usage
    ? `glb ${usage.total}/${usage.max} bytes`
    : "no glb size reported";
  if (failures.budgetIssues.length === 0) return [`Budget: ok (${usageText})`];
  const lines = [`Budget: FAIL (${usageText})`];
  for (const issue of failures.budgetIssues) lines.push(`  [FAIL] ${issue}`);
  return lines;
}

function findingsV3(failures: FailureSummary): string[] {
  if (!failures.lintFailed && failures.findings.length === 0) return [];
  const lines = [`Lint findings: ${failures.findings.length} blocking`];
  for (const finding of failures.findings) {
    const part = finding.part ? ` (${finding.part})` : "";
    lines.push(`  [${finding.severity}] ${finding.code}${part}: ${finding.message}`);
  }
  if (failures.lintFailed && failures.findings.length === 0) {
    lines.push("  [error] lint reported ok=false without blocking findings");
  }
  return lines;
}

function formatV3(report: LintReportSummary, rawOutput?: string): string {
  const failures = summarizeFailures(report);
  const defects = countLintDefects(report);
  const status = report.ok ? "PASS" : "FAIL";
  const lines: string[] = [
    `CAD lint feedback (v3_anchored) — monument: ${report.monument ?? "unknown"} — ` +
      `status: ${status} (${defects} defects)`,
    "Rules: targets are the fixed spec. Change parameters to reach each target; " +
      "never move a target to match the current output.",
    "",
    "Datum chain, bottom to top (ok = matches target):",
    ...datumChainV3(report.datums),
    "",
    ...contactGraphV3(report, failures),
    ...watertightV3(report, failures),
    ...dimensionsV3(report, failures),
    ...budgetV3(failures),
    ...findingsV3(failures),
    ...entryClearanceV3(report),
    ...gableBeamGuidanceV3(failures),
  ];
  if (rawOutput) {
    lines.push("", "Raw output (truncated):", truncate(rawOutput, RAW_OUTPUT_LIMIT));
  }
  return lines.join("\n");
}

function formatV2(report: LintReportSummary): string {
  const failures = summarizeFailures(report);
  const defects = countLintDefects(report);
  const datumFails = failures.datums.map(
    (datum) =>
      `${datum.name} target ${fmtMeters(datum.expected)} got ${fmtMeters(datum.declared)} ` +
      `(off ${fmtSignedDelta(datum.declared - datum.expected)})`,
  );
  const dimFails = failures.dimensions.map(
    (dim) => `${dim.name} target ${fmtMeters(dim.expected)} got ${fmtMeters(dim.actual)}`,
  );
  const contactFails = [
    ...failures.requiredContacts.map((edge) => `required ${edgeLabel(edge)}`),
    ...failures.forbiddenContacts.map((edge) => `forbidden ${edgeLabel(edge)}`),
    ...failures.intersecting.map((edge) => `intersecting ${edgeLabel(edge)}`),
    ...failures.nearGaps.map((edge) => `nearGap ${edgeLabel(edge)}`),
  ];
  const wetFails = failures.wetParts.map(
    ({ name, part }) => `${name}(nm=${part.nonManifoldEdges},be=${part.boundaryEdges})`,
  );
  const lines = [
    `lint ${report.ok ? "PASS" : "FAIL"} (${defects} defects) ` +
      `monument=${report.monument ?? "unknown"}`,
    `datums: ${report.datums.length - failures.datums.length}/${report.datums.length} ok` +
      (datumFails.length > 0 ? `; FAIL ${datumFails.join("; ")}` : ""),
    `contacts: ${contactFails.length > 0 ? `FAIL ${contactFails.join("; ")}` : "ok"}` +
      (failures.disconnected ? `; missing ${failures.missingParts.join(",")}` : ""),
    `watertight: ${wetFails.length > 0 ? `FAIL ${wetFails.join("; ")}` : "ok"}`,
    `dimensions: ${report.dimensions.length - failures.dimensions.length}/` +
      `${report.dimensions.length} ok` +
      (dimFails.length > 0 ? `; FAIL ${dimFails.join("; ")}` : ""),
    `budget: ${
      failures.budgetIssues.length > 0 ? `FAIL ${failures.budgetIssues.join("; ")}` : "ok"
    }`,
  ];
  if (failures.findings.length > 0) {
    lines.push(
      `lint findings: ${failures.findings.map((f) => `${f.code}(${f.severity})`).join(", ")}`,
    );
  }
  return lines.join("\n");
}

/**
 * Render a lint report as repair feedback for the model.
 *
 * @param report - Parsed lint report summary from the deterministic gate.
 * @param mode - `v3_anchored` (default), `v2_compact` or `v1_raw`.
 * @param rawOutput - Raw lint output, used verbatim by `v1_raw` and appended (truncated)
 *   to `v3_anchored`.
 * @returns Feedback text ready to send to the patch-proposing model.
 */
export function formatLintFeedback(
  report: LintReportSummary,
  mode: FeedbackMode = "v3_anchored",
  rawOutput?: string,
): string {
  if (mode === "v1_raw") return rawOutput ?? JSON.stringify(report, null, 2);
  if (mode === "v2_compact") return formatV2(report);
  return formatV3(report, rawOutput);
}
