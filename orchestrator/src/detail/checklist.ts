/**
 * Stage 6.5 exhaustive component coverage contract: the 6-criteria per-component
 * acceptance checklist (C1..C6) and the two coverage gates D0 (every declared part
 * audited exactly once) and D5 (criteria completeness and status rules).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const COMPONENT_CRITERIA_IDS = [
  "C1_photo_sufficiency",
  "C2_silhouette_fidelity",
  "C3_surface_relief_and_patina",
  "C4_inscriptions_and_motifs",
  "C5_cad_alignment_and_contacts",
  "C6_budget_and_perf",
] as const;

export const ComponentCriterionIdSchema = z.enum(COMPONENT_CRITERIA_IDS);

export type ComponentCriterionId = z.infer<typeof ComponentCriterionIdSchema>;

export const CriterionStatusSchema = z.enum(["pass", "fail", "not_applicable"]);

export type CriterionStatus = z.infer<typeof CriterionStatusSchema>;

export const ComponentCriterionResultSchema = z.object({
  criterion: ComponentCriterionIdSchema,
  status: CriterionStatusSchema,
  score: z.number().min(0).max(10),
  evidence: z.string().min(1),
  fix: z.string().optional(),
});

export type ComponentCriterionResult = z.infer<typeof ComponentCriterionResultSchema>;

export const ResearchGapRequestSchema = z.object({
  monument: z.string().min(1),
  partId: z.string().min(1),
  reason: z.string().min(1),
  requiredAngles: z.array(z.string()).min(1),
  queriesVi: z.array(z.string()).min(1),
  queriesEn: z.array(z.string()).min(1),
});

export type ResearchGapRequest = z.infer<typeof ResearchGapRequestSchema>;

export const ComponentCoverageStatusSchema = z.enum([
  "accepted",
  "needs_detail",
  "needs_research",
  "needs_cad_rebuild",
  "needs_retexture",
  "no_detail_needed",
]);

export type ComponentCoverageStatus = z.infer<typeof ComponentCoverageStatusSchema>;

export const COMPONENT_CATEGORIES = [
  "roof",
  "column",
  "wall",
  "railing",
  "base",
  "ornament",
] as const;

export const ComponentCategorySchema = z.enum(COMPONENT_CATEGORIES);

export type ComponentCategory = z.infer<typeof ComponentCategorySchema>;

/** Mandatory sub-checklist items graded for each component category. */
export const COMPONENT_CATEGORY_CHECKLISTS: Readonly<
  Record<ComponentCategory, readonly string[]>
> = {
  roof: [
    "roof_curvature_concavity",
    "tile_type_and_laying_pattern",
    "eave_drip_edge_and_soffit",
    "hip_ridge_and_dau_dao_profile",
    "ridge_crest_and_ornaments",
    "moss_and_weathering_gradient",
  ],
  column: [
    "plan_layout_and_entry_clearance",
    "shaft_profile_and_entasis",
    "capital_and_base_moldings",
    "recessed_panel_reliefs",
    "material_patina",
  ],
  wall: [
    "opening_proportions_and_framing",
    "gable_closure_and_beam_junctions",
    "inscriptions_hoanh_phi_cau_doi",
    "woodwork_joinery_and_lacquer",
  ],
  railing: [
    "baluster_profile_and_spacing",
    "handrail_clearance_vs_inscriptions",
    "carved_frieze_and_fascia",
  ],
  base: [
    "plinth_tiering_and_steps",
    "paving_pattern_and_kerb",
    "water_edge_or_ground_contact",
  ],
  ornament: [
    "silhouette_vs_closeup_photo",
    "base_seating_and_proportion",
    "weathering_and_poly_budget",
  ],
};

/**
 * Category checklist items whose failure is a base-geometry defect: only a
 * Stage 3 CAD rebuild can fix them, never Stage 6.5 detail work.
 */
export const STRUCTURAL_CATEGORY_CHECKS: ReadonlySet<string> = new Set([
  "roof_curvature_concavity",
  "eave_drip_edge_and_soffit",
  "hip_ridge_and_dau_dao_profile",
  "ridge_crest_and_ornaments",
  "plan_layout_and_entry_clearance",
  "shaft_profile_and_entasis",
  "capital_and_base_moldings",
  "opening_proportions_and_framing",
  "gable_closure_and_beam_junctions",
  "baluster_profile_and_spacing",
  "plinth_tiering_and_steps",
  "silhouette_vs_closeup_photo",
  "base_seating_and_proportion",
]);

/** Category checklist items whose failure is a texture/material defect. */
export const TEXTURE_CATEGORY_CHECKS: ReadonlySet<string> = new Set([
  "tile_type_and_laying_pattern",
  "moss_and_weathering_gradient",
  "material_patina",
  "recessed_panel_reliefs",
  "woodwork_joinery_and_lacquer",
  "carved_frieze_and_fascia",
  "paving_pattern_and_kerb",
]);

export const CategoryCheckResultSchema = z.object({
  item: z.string().min(1),
  status: CriterionStatusSchema,
  note: z.string().min(1),
});

export type CategoryCheckResult = z.infer<typeof CategoryCheckResultSchema>;

export const ComponentAuditRecordSchema = z.object({
  partId: z.string().min(1),
  coverageStatus: ComponentCoverageStatusSchema,
  referencePhotoIds: z.array(z.string()),
  criteria: z.array(ComponentCriterionResultSchema),
  overallScore: z.number().min(0).max(10),
  researchGap: ResearchGapRequestSchema.optional(),
  category: ComponentCategorySchema.optional(),
  categoryChecks: z.array(CategoryCheckResultSchema).optional(),
});

export type ComponentAuditRecord = z.infer<typeof ComponentAuditRecordSchema>;

export const CoverageGateSchema = z.object({
  id: z.string(),
  passed: z.boolean(),
  detail: z.string(),
});

export type CoverageGate = z.infer<typeof CoverageGateSchema>;

export const MonumentCoverageReportSchema = z.object({
  monument: z.string().min(1),
  totalParts: z.number().int().nonnegative(),
  auditedParts: z.number().int().nonnegative(),
  missingPartIds: z.array(z.string()),
  acceptedParts: z.number().int().nonnegative(),
  noDetailNeededParts: z.number().int().nonnegative(),
  needsDetailParts: z.number().int().nonnegative(),
  needsResearchParts: z.number().int().nonnegative(),
  needsCadRebuildParts: z.number().int().nonnegative(),
  needsRetextureParts: z.number().int().nonnegative(),
  coverageRatio: z.number().min(0).max(1),
  allPartsScanned: z.boolean(),
  allPartsAccepted: z.boolean(),
  researchGaps: z.array(ResearchGapRequestSchema),
  records: z.array(ComponentAuditRecordSchema),
  gates: z.array(CoverageGateSchema),
  issues: z.array(z.string()),
  ok: z.boolean(),
});

export type MonumentCoverageReport = z.infer<typeof MonumentCoverageReportSchema>;

export const DEFAULT_COMPONENT_ACCEPT_SCORE = 8.0;

/** Options for {@link evaluateComponentCoverage}. */
export interface ComponentCoverageOptions {
  /** Fail D5 when any component remains in `needs_detail` or `needs_research`. */
  requireAllAccepted?: boolean;
}

interface StatusCounts {
  accepted: number;
  noDetailNeeded: number;
  needsDetail: number;
  needsResearch: number;
  needsCadRebuild: number;
  needsRetexture: number;
}

const STRUCTURAL_CRITERIA: ReadonlySet<string> = new Set([
  "C2_silhouette_fidelity",
  "C5_cad_alignment_and_contacts",
]);

function checkRecordCriteria(
  record: ComponentAuditRecord,
  requireAllAccepted: boolean,
  issues: string[],
): void {
  const present = new Set(record.criteria.map((criterion) => criterion.criterion));
  const missing = COMPONENT_CRITERIA_IDS.filter((id) => !present.has(id));
  if (missing.length > 0) {
    issues.push(`${record.partId}: missing criteria ${missing.join(", ")}`);
  }
  if (present.size !== record.criteria.length) {
    issues.push(`${record.partId}: duplicate criteria entries`);
  }
  const c1 = record.criteria.find((criterion) => criterion.criterion === "C1_photo_sufficiency");
  if (c1?.status === "fail") {
    if (record.coverageStatus !== "needs_research") {
      issues.push(
        `${record.partId}: C1_photo_sufficiency failed but coverageStatus is "${record.coverageStatus}" (expected "needs_research")`,
      );
    }
    const gap = record.researchGap;
    if (gap === undefined) {
      issues.push(`${record.partId}: C1_photo_sufficiency failed without a researchGap`);
    } else if (gap.queriesVi.length < 1 || gap.queriesEn.length < 1) {
      issues.push(`${record.partId}: researchGap needs at least one Vietnamese and one English query`);
    }
  }
  checkStructuralRouting(record, issues);
  if (record.coverageStatus === "accepted" || record.coverageStatus === "no_detail_needed") {
    const failing = record.criteria.filter((criterion) => criterion.status === "fail");
    if (failing.length > 0) {
      issues.push(
        `${record.partId}: accepted record has failing criteria ${failing.map((c) => c.criterion).join(", ")}`,
      );
    }
    if (record.overallScore < DEFAULT_COMPONENT_ACCEPT_SCORE) {
      issues.push(
        `${record.partId}: accepted record overallScore ${record.overallScore} is below ${DEFAULT_COMPONENT_ACCEPT_SCORE}`,
      );
    }
  }
  if (requireAllAccepted && record.coverageStatus !== "accepted" && record.coverageStatus !== "no_detail_needed") {
    issues.push(
      `${record.partId}: coverageStatus "${record.coverageStatus}" is not accepted (requireAllAccepted)`,
    );
  }
  checkCategoryChecks(record, issues);
}

/**
 * Failing C2/C5 or a structural category check is a base-geometry defect and
 * MUST route to `needs_cad_rebuild` (never `needs_detail`); failing C3 or a
 * texture category check must route to `needs_retexture`.
 */
function checkStructuralRouting(record: ComponentAuditRecord, issues: string[]): void {
  const structuralFailures: string[] = record.criteria
    .filter((criterion) => criterion.status === "fail" && STRUCTURAL_CRITERIA.has(criterion.criterion))
    .map((criterion) => criterion.criterion as string);
  const failingCategoryChecks = (record.categoryChecks ?? []).filter(
    (check) => check.status === "fail",
  );
  for (const check of failingCategoryChecks) {
    if (STRUCTURAL_CATEGORY_CHECKS.has(check.item)) structuralFailures.push(check.item);
  }
  const c1Failed = record.criteria.some(
    (criterion) => criterion.criterion === "C1_photo_sufficiency" && criterion.status === "fail",
  );
  if (!c1Failed && structuralFailures.length > 0 && record.coverageStatus !== "needs_cad_rebuild") {
    issues.push(
      `${record.partId}: structural defect (${structuralFailures.join(", ")}) failed but coverageStatus is ` +
        `"${record.coverageStatus}" (expected "needs_cad_rebuild")`,
    );
  }
  if (c1Failed || structuralFailures.length > 0) return;
  const textureFailures: string[] = record.criteria
    .filter((criterion) => criterion.criterion === "C3_surface_relief_and_patina" && criterion.status === "fail")
    .map((criterion) => criterion.criterion as string);
  for (const check of failingCategoryChecks) {
    if (TEXTURE_CATEGORY_CHECKS.has(check.item)) textureFailures.push(check.item);
  }
  if (textureFailures.length > 0 && record.coverageStatus !== "needs_retexture") {
    issues.push(
      `${record.partId}: texture defect (${textureFailures.join(", ")}) failed but coverageStatus is ` +
        `"${record.coverageStatus}" (expected "needs_retexture")`,
    );
  }
}

function checkCategoryChecks(record: ComponentAuditRecord, issues: string[]): void {
  const checks = record.categoryChecks ?? [];
  if (record.category !== undefined) {
    const required = COMPONENT_CATEGORY_CHECKLISTS[record.category];
    const present = new Set(checks.map((check) => check.item));
    const missing = required.filter((item) => !present.has(item));
    if (missing.length > 0) {
      issues.push(
        `${record.partId}: category "${record.category}" missing checklist items ${missing.join(", ")}`,
      );
    }
    if (present.size !== checks.length) {
      issues.push(`${record.partId}: duplicate categoryChecks entries`);
    }
  }
  if (record.coverageStatus === "accepted" || record.coverageStatus === "no_detail_needed") {
    const failing = checks.filter((check) => check.status === "fail");
    if (failing.length > 0) {
      issues.push(
        `${record.partId}: accepted record has failing categoryChecks ${failing
          .map((check) => check.item)
          .join(", ")}`,
      );
    }
  }
}

function countStatuses(records: readonly ComponentAuditRecord[]): StatusCounts {
  const counts: StatusCounts = {
    accepted: 0,
    noDetailNeeded: 0,
    needsDetail: 0,
    needsResearch: 0,
    needsCadRebuild: 0,
    needsRetexture: 0,
  };
  for (const record of records) {
    const status = record.coverageStatus;
    if (status === "accepted") counts.accepted += 1;
    else if (status === "no_detail_needed") counts.noDetailNeeded += 1;
    else if (status === "needs_detail") counts.needsDetail += 1;
    else if (status === "needs_research") counts.needsResearch += 1;
    else if (status === "needs_cad_rebuild") counts.needsCadRebuild += 1;
    else counts.needsRetexture += 1;
  }
  return counts;
}

/**
 * Evaluate exhaustive component coverage for one monument.
 *
 * D0 fails when any declared partId is missing from the audit records, duplicated, or
 * when a record names a partId the monument does not declare. D5 validates that every
 * record grades all six criteria C1..C6 and follows the status rules.
 *
 * @param monument - Monument slug.
 * @param expectedPartIds - Complete `partIds` list from `data/monuments.json`.
 * @param records - Per-component audit records.
 * @param options - Optional `requireAllAccepted` strict mode.
 * @returns The validated coverage report with gates and issues.
 */
export function evaluateComponentCoverage(
  monument: string,
  expectedPartIds: readonly string[],
  records: readonly ComponentAuditRecord[],
  options: ComponentCoverageOptions = {},
): MonumentCoverageReport {
  const requireAllAccepted = options.requireAllAccepted === true;
  const occurrences = new Map<string, number>();
  for (const record of records) {
    occurrences.set(record.partId, (occurrences.get(record.partId) ?? 0) + 1);
  }
  const expectedSet = new Set(expectedPartIds);
  const missingPartIds = expectedPartIds.filter((partId) => !occurrences.has(partId));
  const duplicatePartIds = [...occurrences.entries()]
    .filter(([, count]) => count > 1)
    .map(([partId]) => partId);
  const unknownPartIds = [...occurrences.keys()].filter((partId) => !expectedSet.has(partId));

  const d0Issues: string[] = [];
  if (missingPartIds.length > 0) {
    d0Issues.push(`missing components not audited: ${missingPartIds.join(", ")}`);
  }
  if (duplicatePartIds.length > 0) {
    d0Issues.push(`duplicate component audit records: ${duplicatePartIds.join(", ")}`);
  }
  if (unknownPartIds.length > 0) {
    d0Issues.push(`audit records name undeclared parts: ${unknownPartIds.join(", ")}`);
  }
  const d0Passed = d0Issues.length === 0;
  const totalParts = expectedPartIds.length;
  const auditedParts = expectedPartIds.filter((partId) => occurrences.has(partId)).length;
  const coverageRatio = totalParts === 0 ? 1 : auditedParts / totalParts;

  const d5Issues: string[] = [];
  const validRecords: ComponentAuditRecord[] = [];
  for (const raw of records) {
    const parsed = ComponentAuditRecordSchema.safeParse(raw);
    if (!parsed.success) {
      const partId = typeof raw?.partId === "string" ? raw.partId : "unknown";
      d5Issues.push(`${partId}: invalid ComponentAuditRecord: ${parsed.error.message}`);
      continue;
    }
    validRecords.push(parsed.data);
    checkRecordCriteria(parsed.data, requireAllAccepted, d5Issues);
  }
  const counts = countStatuses(validRecords);
  const researchGaps = validRecords
    .map((record) => record.researchGap)
    .filter((gap): gap is ResearchGapRequest => gap !== undefined);
  const d5Passed = d5Issues.length === 0;

  const gates: CoverageGate[] = [
    {
      id: "D0_exhaustive_part_coverage",
      passed: d0Passed,
      detail: d0Passed
        ? `${auditedParts}/${totalParts} parts audited (${(coverageRatio * 100).toFixed(1)}%)`
        : d0Issues.join("; "),
    },
    {
      id: "D5_criteria_completeness",
      passed: d5Passed,
      detail: d5Passed
        ? `all ${validRecords.length} records grade C1..C6 and satisfy coverage rules`
        : d5Issues.join("; "),
    },
  ];
  const issues = [...d0Issues, ...d5Issues];
  const allPartsScanned = d0Passed;
  const allPartsAccepted =
    allPartsScanned &&
    counts.needsDetail === 0 &&
    counts.needsResearch === 0 &&
    counts.needsCadRebuild === 0 &&
    counts.needsRetexture === 0 &&
    counts.accepted + counts.noDetailNeeded === totalParts;
  return MonumentCoverageReportSchema.parse({
    monument,
    totalParts,
    auditedParts,
    missingPartIds,
    acceptedParts: counts.accepted,
    noDetailNeededParts: counts.noDetailNeeded,
    needsDetailParts: counts.needsDetail,
    needsResearchParts: counts.needsResearch,
    needsCadRebuildParts: counts.needsCadRebuild,
    needsRetextureParts: counts.needsRetexture,
    coverageRatio,
    allPartsScanned,
    allPartsAccepted,
    researchGaps,
    records: validRecords,
    gates,
    issues,
    ok: gates.every((gate) => gate.passed) && issues.length === 0,
  });
}

/**
 * Build the structured VLM prompt that grades exactly one component against C1..C6
 * and asks the model to emit a `researchGap` whenever C1 fails.
 *
 * @param monument - Monument slug.
 * @param partId - Component partId being audited.
 * @param referencePhotoLabels - Labels/ids of the reference photos supplied.
 * @param category - Optional component category whose mandatory sub-checklist is injected.
 * @returns Prompt text requiring one JSON ComponentAuditRecord.
 */
export function buildComponentChecklistPrompt(
  monument: string,
  partId: string,
  referencePhotoLabels: readonly string[],
  category?: ComponentCategory,
): string {
  const photos =
    referencePhotoLabels.length > 0
      ? referencePhotoLabels.map((label, i) => `${i + 1}. ${label}`).join("\n")
      : "(none supplied)";
  const categoryLines =
    category === undefined
      ? []
      : [
          "",
          `Component category: "${category}".`,
          "Grade EVERY mandatory category checklist item with status (pass | fail | not_applicable)",
          "and a concrete note:",
          ...COMPONENT_CATEGORY_CHECKLISTS[category].map((item) => `- ${item}`),
        ];
  const categoryJson =
    category === undefined
      ? []
      : [
          `  "category": "${category}",`,
          '  "categoryChecks": [',
          "    {",
          `      "item": "${COMPONENT_CATEGORY_CHECKLISTS[category][0]}",`,
          '      "status": "pass | fail | not_applicable",',
          '      "note": "<what the photos show>"',
          "    }",
          "  ],",
        ];
  return [
    `You are grading one component of the heritage monument "${monument}" for Timber Stage 6.5.`,
    `Component (partId): "${partId}".`,
    "",
    "Compare the Stage 5 render of this component against the real Stage 0 reference photographs.",
    "Grade ALL six canonical criteria, each with status (pass | fail | not_applicable), a score",
    "from 0 to 10, and concrete evidence:",
    "- C1_photo_sufficiency: at least one clear, unoccluded close-up/medium photo shows this part.",
    "- C2_silhouette_fidelity: 3D silhouette/profile matches the real photograph.",
    "- C3_surface_relief_and_patina: carved reliefs, moldings, tile ribbing and patina match reality.",
    "- C4_inscriptions_and_motifs: plaques/couplets/motifs verified from authoritative sources and",
    "  legible (not_applicable when the component carries none).",
    "- C5_cad_alignment_and_contacts: flush contact with host CAD faces, no floating/clipping.",
    "- C6_budget_and_perf: triangle cap, InstancedMesh for repeats, castShadow false for panels.",
    ...categoryLines,
    "",
    "Reference photographs:",
    photos,
    "",
    "Rules:",
    "- Grade exactly the single partId above; never omit or merge criteria.",
    "- If C1_photo_sufficiency is fail, you MUST set coverageStatus to \"needs_research\" and",
    "  include a researchGap with at least one Vietnamese query (queriesVi) and one English",
    "  query (queriesEn), plus requiredAngles and reason.",
    "- coverageStatus must be one of: accepted | needs_detail | needs_research | needs_cad_rebuild | needs_retexture | no_detail_needed.",
    "- A failing C2_silhouette_fidelity, C5_cad_alignment_and_contacts or structural category check MUST",
    "  set coverageStatus to \"needs_cad_rebuild\" (never \"needs_detail\"); a failing C3_surface_relief_and_patina",
    "  or texture category check MUST set \"needs_retexture\".",
    "- accepted requires zero failing criteria and overallScore >= 8.0.",
    ...(category === undefined
      ? []
      : ["- Every mandatory category checklist item above must appear in categoryChecks."]),
    "",
    "Respond with ONE JSON object and nothing else (no markdown fence, no commentary):",
    "{",
    `  "partId": "${partId}",`,
    '  "coverageStatus": "accepted | needs_detail | needs_research | needs_cad_rebuild | needs_retexture | no_detail_needed",',
    '  "referencePhotoIds": ["<photo id from the list above>"],',
    '  "criteria": [',
    "    {",
    '      "criterion": "C1_photo_sufficiency",',
    '      "status": "pass | fail | not_applicable",',
    '      "score": 0,',
    '      "evidence": "<what the photos show>",',
    '      "fix": "<optional concrete fix>"',
    "    }",
    "  ],",
    '  "overallScore": 0,',
    ...categoryJson,
    '  "researchGap": {',
    `    "monument": "${monument}",`,
    `    "partId": "${partId}",`,
    '    "reason": "<why photos/sources are insufficient>",',
    '    "requiredAngles": ["roof_detail"],',
    '    "queriesVi": ["<Vietnamese query>"],',
    '    "queriesEn": ["<English query>"]',
    "  }",
    "}",
  ].join("\n");
}

interface MonumentListEntry {
  id?: unknown;
  slug?: unknown;
  partIds?: unknown;
}

/**
 * Read the declared `partIds` of one monument from `data/monuments.json`.
 *
 * @param repoRoot - Repository root.
 * @param monument - Monument slug or id.
 * @returns Declared partIds in manifest order.
 * @throws When the data file is missing, malformed or does not declare the monument.
 */
export function readMonumentPartIds(repoRoot: string, monument: string): string[] {
  const file = join(repoRoot, "data", "monuments.json");
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to read ${file}: ${message}`);
  }
  const monuments =
    typeof parsed === "object" && parsed !== null && Array.isArray((parsed as { monuments?: unknown }).monuments)
      ? ((parsed as { monuments: MonumentListEntry[] }).monuments)
      : [];
  const entry = monuments.find(
    (candidate) => candidate.id === monument || candidate.slug === monument,
  );
  if (!entry) {
    throw new Error(`Monument "${monument}" is not declared in ${file}`);
  }
  if (!Array.isArray(entry.partIds) || entry.partIds.some((id) => typeof id !== "string")) {
    throw new Error(`Monument "${monument}" in ${file} has no valid partIds array`);
  }
  return entry.partIds as string[];
}

/**
 * Read the `componentCoverage` audit records from
 * `data/monuments/<monument>.detail.json`.
 *
 * @param repoRoot - Repository root.
 * @param monument - Monument slug.
 * @returns Validated audit records, or an empty array when the manifest has none.
 * @throws When the detail manifest is missing or a record fails validation.
 */
export function readDetailComponentCoverage(
  repoRoot: string,
  monument: string,
): ComponentAuditRecord[] {
  const file = join(repoRoot, "data", "monuments", `${monument}.detail.json`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to read detail manifest ${file}: ${message}`);
  }
  const raw =
    typeof parsed === "object" && parsed !== null
      ? (parsed as { componentCoverage?: unknown }).componentCoverage
      : undefined;
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    throw new Error(`Detail manifest ${file} has a non-array componentCoverage`);
  }
  return raw.map((item, index) => {
    const result = ComponentAuditRecordSchema.safeParse(item);
    if (!result.success) {
      throw new Error(
        `Detail manifest ${file} componentCoverage[${index}] failed validation: ${result.error.message}`,
      );
    }
    return result.data;
  });
}
