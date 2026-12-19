import { loadTraces, outerEnvelope } from "./traces.js";
/**
 * Stage 3.5 `silhouette_gate` runner.
 *
 * Combines zone-segmented Silhouette IoU (64-strip profile + occlusion-weighted
 * global/roof-zone IoU + bidirectional Chamfer) with the 3D semantic GLB
 * geometry audit into one deterministic, zero-cost (<1 s) gate verdict:
 * `pass`, `amber` (soft warning) or `fail` (with structured CAD rebuild
 * defects and signed parameter suggestions that never unlock sourced params).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { readMonumentPartIds } from "../detail/checklist.js";
import {
  CadRebuildPartDefectSchema,
  type CadRebuildPartDefect,
} from "../escalation.js";
import {
  chamferBidirectional,
  globalOcclusionWeights,
  makeMask,
  overhangErrPct,
  roofZoneWeights,
  silhouetteIou,
  tierErrPct,
  widthProfile,
  writeOverlayPng,
  type BinaryMask,
} from "./edt.js";
import {
  auditBilateralSymmetry,
  auditEaveCornerLift,
  auditSlopeConcavity,
  auditPartProportions,
  DEFAULT_EAVE_LIFT_MIN_RATIO,
  DEFAULT_ROOF_CONCAVITY_MIN_RATIO,
  DEFAULT_SYMMETRY_RMSE_MAX_M,
  type ProportionExpectation,
} from "./geometry-audit.js";
import {
  loadGlbTriangles,
  mergeGlbs,
  POSE_NAMES,
  rasterizeSilhouette,
  type LoadedGlb,
  type PoseBounds,
  type PoseName,
} from "./project.js";

const DEFAULT_REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

/** Default gate thresholds. */
export const SILHOUETTE_THRESHOLDS = {
  iouFail: 0.8,
  roofZoneIouFail: 0.75,
  iouAmber: 0.9,
  tierErrAmberPct: 8,
  chamferAmber: 0.02,
} as const;

/** One signed parameter suggestion emitted by the gate. */
export const ParamSuggestionSchema = z.object({
  param: z.string().min(1),
  current: z.number(),
  suggested: z.number(),
  basis: z.string().min(1),
  /** True when the parameter is `sourced` and therefore immutable. */
  locked: z.boolean(),
  /** sha256 over param|current|suggested|basis. */
  signature: z.string().length(64),
});

export type ParamSuggestion = z.infer<typeof ParamSuggestionSchema>;

/** Silhouette metrics for one rasterized pose. */
export const SilhouettePoseReportSchema = z.object({
  pose: z.enum(POSE_NAMES),
  iouGlobal: z.number().min(0).max(1),
  iouRoofZone: z.number().min(0).max(1),
  chamfer: z.number().nonnegative(),
  tierErrPct: z.number().nonnegative(),
  overhangErrPct: z.number().nonnegative(),
});

export type SilhouettePoseReport = z.infer<typeof SilhouettePoseReportSchema>;

/** One row of the 3D geometry audit. */
export const GeometryAuditEntrySchema = z.object({
  partId: z.string().min(1),
  check: z.enum([
    "eave_corner_lift",
    "slope_concavity",
    "symmetry_x",
    "symmetry_z",
    "proportion",
  ]),
  value: z.number(),
  ok: z.boolean(),
  detail: z.string(),
});

export type GeometryAuditEntry = z.infer<typeof GeometryAuditEntrySchema>;

export const SilhouetteGateVerdictSchema = z.enum(["pass", "amber", "fail"]);

export type SilhouetteGateVerdict = z.infer<typeof SilhouetteGateVerdictSchema>;

/** Zod-validated Stage 3.5 report. */
export const SilhouetteGateReportSchema = z.object({
  monument: z.string().min(1),
  stage: z.literal("silhouette_gate"),
  generatedAt: z.string().min(1),
  verdict: SilhouetteGateVerdictSchema,
  referenceAvailable: z.boolean(),
  poses: z.array(SilhouettePoseReportSchema),
  geometryAudits: z.array(GeometryAuditEntrySchema),
  paramSuggestions: z.array(ParamSuggestionSchema),
  defects: z.array(CadRebuildPartDefectSchema),
  overlays: z.array(z.string()),
  durationMs: z.number().nonnegative(),
  costUsd: z.literal(0),
});

export type SilhouetteGateReport = z.infer<typeof SilhouetteGateReportSchema>;

/** Per-monument expectations for the geometry audit. */
export interface SilhouetteExpectations {
  symmetric: boolean;
  curvedRoof: boolean;
  roofPartIds: readonly string[];
  pillarPartIds: readonly string[];
  eaveLiftMinRatio: number;
  roofConcavityMinRatio: number;
  symmetryRmseMaxM: number;
  /** Parts that are intentionally asymmetric (e.g. an offset doorway or single oculus). */
  asymmetricPartIds: readonly string[];
  asymmetricAxes?: Record<string, readonly ("x" | "z")[]>;
  iouFail: number;
  roofZoneIouFail: number;
  iouAmber: number;
}

/** Per-monument defaults; unknown monuments fall back to part-name heuristics. */
const MONUMENT_EXPECTATIONS: Readonly<Record<string, Partial<SilhouetteExpectations>>> = {
  "khue-van-cac": {
    symmetric: true,
    curvedRoof: true,
    roofPartIds: ["lowerRoof", "upperRoof"],
    pillarPartIds: ["pillars"],
  },
  "chua-mot-cot": {
    symmetric: true,
    curvedRoof: true,
    roofPartIds: ["roofFrame", "roofTiles"],
    pillarPartIds: ["pillar", "columns"],
  },
  "thap-rua": {
    symmetric: true,
    curvedRoof: true,
    roofPartIds: ["curvedRoof"],
    pillarPartIds: [],
    // The east oculus and the offset arched doorway on the third storey are
    // deliberately asymmetric, as seen in photo tr-4.
    asymmetricPartIds: ["tier3Chamber"],
    // The recessed stair in tr-front only breaks front/back symmetry.
    asymmetricAxes: { basePlinth: ["z"] },
  },
};

/** Options for {@link runSilhouetteGate}. */
export interface SilhouetteGateOptions {
  monument: string;
  repoRoot?: string;
  partsDir?: string;
  /** Injected GLB bytes per partId (tests); defaults to `<partsDir>/<partId>.glb`. */
  glbBytes?: (partId: string) => Uint8Array | undefined;
  /** Parts to audit; defaults to the monument's declared partIds with a GLB on disk. */
  partIds?: readonly string[];
  /** Reference silhouette masks per pose; when absent IoU is skipped. */
  reference?: Partial<Record<PoseName, BinaryMask>>;
  /** Shared world-space projection bounds of the reference model per pose. */
  referenceBounds?: Partial<Record<PoseName, PoseBounds>>;
  /** Injected parameter records (tests); defaults to `data/<monument>.json`. */
  params?: Readonly<Record<string, ParamRecord>>;
  resolution?: number;
  expectations?: Partial<SilhouetteExpectations>;
  /** Override derived proportion expectations per part. */
  proportionExpectations?: Readonly<Record<string, readonly ProportionExpectation[]>>;
  overlayDir?: string;
  now?: () => Date;
}

/** One parameter record from `data/<monument>.json`. */
export interface ParamRecord {
  value: number;
  status: "sourced" | "estimated";
}

function readBuildingParams(repoRoot: string, monument: string): Record<string, ParamRecord> {
  const file = join(repoRoot, "data", `${monument}.json`);
  if (!existsSync(file)) return {};
  const parsed = JSON.parse(readFileSync(file, "utf8")) as {
    params?: Record<string, { value?: number; status?: string }>;
  };
  const out: Record<string, ParamRecord> = {};
  for (const [key, param] of Object.entries(parsed.params ?? {})) {
    if (typeof param.value !== "number") continue;
    out[key] = {
      value: param.value,
      status: param.status === "sourced" ? "sourced" : "estimated",
    };
  }
  return out;
}

function resolveExpectations(
  monument: string,
  partIds: readonly string[],
  overrides: Partial<SilhouetteExpectations> | undefined,
): SilhouetteExpectations {
  const preset = MONUMENT_EXPECTATIONS[monument] ?? {};
  const roofPartIds =
    preset.roofPartIds ?? partIds.filter((id) => /roof/i.test(id));
  const pillarPartIds =
    preset.pillarPartIds ?? partIds.filter((id) => /pillar|column/i.test(id));
  return {
    symmetric: true,
    curvedRoof: true,
    roofPartIds,
    pillarPartIds,
    eaveLiftMinRatio: DEFAULT_EAVE_LIFT_MIN_RATIO,
    roofConcavityMinRatio: DEFAULT_ROOF_CONCAVITY_MIN_RATIO,
    symmetryRmseMaxM: DEFAULT_SYMMETRY_RMSE_MAX_M,
    asymmetricPartIds: [],
    ...SILHOUETTE_THRESHOLDS,
    ...preset,
    ...overrides,
  };
}

/** Derive proportion expectations from `data/<monument>.json` where valid. */
function deriveProportionExpectations(
  monument: string,
  params: Record<string, ParamRecord>,
  expectations: SilhouetteExpectations,
): Record<string, ProportionExpectation[]> {
  const out: Record<string, ProportionExpectation[]> = {};
  const value = (key: string): number | undefined => params[key]?.value;
  const overall = value("overall.height");
  const tolerancePct = 20;
  const singlePillar = monument === "chua-mot-cot" ? "pillar" : undefined;
  if (singlePillar !== undefined) {
    const height = value("pillar.height");
    const diameter = value("pillar.diameter");
    if (height !== undefined && diameter !== undefined && diameter > 0) {
      out[singlePillar] = [
        { name: "pillarSlenderness", expected: height / diameter, tolerancePct },
      ];
    }
  }
  if (overall !== undefined && overall > 0) {
    for (const partId of expectations.roofPartIds) {
      // The upper roof part carries the clerestory neck below its eave, so
      // its height is upperHeight + neckHeight.
      const neckHeight = value("roof.neckHeight") ?? 0;
      const tierHeight =
        partId === "lowerRoof"
          ? value("roof.lowerHeight")
          : partId === "upperRoof"
            ? value("roof.upperHeight") !== undefined
              ? value("roof.upperHeight")! + neckHeight
              : undefined
            : value("roof.height");
      if (tierHeight !== undefined) {
        out[partId] = [
          ...(out[partId] ?? []),
          { name: "tierRatio", expected: tierHeight / overall, tolerancePct, overallHeight: overall },
        ];
      }
      const eave = value("roof.eaveSide");
      const base = value("pavilion.side");
      const upperEave = value("roof.upperEaveSide");
      const neck = value("roof.neckSide");
      const referenceExtent = partId === "upperRoof" && upperEave && neck ? neck : base;
      const eaveExtent = partId === "upperRoof" && upperEave ? upperEave : eave;
      if (
        referenceExtent !== undefined &&
        eaveExtent !== undefined &&
        referenceExtent > 0
      ) {
        out[partId] = [
          ...(out[partId] ?? []),
          {
            name: "overhangRatio",
            expected: (eaveExtent - referenceExtent) / referenceExtent,
            tolerancePct,
            referenceExtent,
          },
        ];
      }
    }
  }
  return out;
}

function signSuggestion(
  param: string,
  current: number,
  suggested: number,
  basis: string,
  locked: boolean,
): ParamSuggestion {
  const signature = createHash("sha256")
    .update(`${param}|${current}|${suggested}|${basis}`)
    .digest("hex");
  return { param, current, suggested, basis, locked, signature };
}

const SUSPECTED_PARAMS: Readonly<Record<string, readonly string[]>> = {
  flat_eave: ["roof.cornerLift", "roof.cornerFinialReach"],
  zero_roof_sag: ["roof.lowerHeight", "roof.upperHeight", "roof.height"],
  proportion_out_of_bounds: [],
  asymmetry: [],
  silhouette_mismatch: [],
  cad_alignment_and_contacts: [],
};

function suggestionsForDefects(
  defects: readonly CadRebuildPartDefect[],
  params: Record<string, ParamRecord>,
): ParamSuggestion[] {
  const seen = new Set<string>();
  const suggestions: ParamSuggestion[] = [];
  for (const defect of defects) {
    const candidates =
      defect.suspectedParameters.length > 0
        ? defect.suspectedParameters
        : (SUSPECTED_PARAMS[defect.kind] ?? []);
    for (const param of candidates) {
      const record = params[param];
      if (record === undefined || seen.has(param)) continue;
      seen.add(param);
      const locked = record.status === "sourced";
      const delta = defect.kind === "flat_eave" ? 0.15 : 0.05;
      const suggested = locked ? record.value : Number((record.value * (1 + delta)).toFixed(4));
      suggestions.push(
        signSuggestion(param, record.value, suggested, `${defect.partId}: ${defect.kind}`, locked),
      );
    }
  }
  return suggestions;
}

interface GeometryAuditOutput {
  audits: GeometryAuditEntry[];
  defects: CadRebuildPartDefect[];
}

function auditPartGeometry(
  partId: string,
  glb: LoadedGlb,
  expectations: SilhouetteExpectations,
  proportionExpectations: readonly ProportionExpectation[],
): GeometryAuditOutput {
  const audits: GeometryAuditEntry[] = [];
  const defects: CadRebuildPartDefect[] = [];
  const isRoof = expectations.roofPartIds.includes(partId);
  if (isRoof && expectations.curvedRoof) {
    const eave = auditEaveCornerLift(glb.positions, expectations.eaveLiftMinRatio);
    audits.push({ partId, check: "eave_corner_lift", value: eave.eaveLiftRatio, ok: eave.ok, detail: eave.detail });
    if (!eave.ok) {
      defects.push({
        partId,
        kind: "flat_eave",
        detail: `flat loft() eave: ${eave.detail}`,
        suspectedParameters: ["roof.cornerLift"],
        allowedFiles: [`model-builder/src/parts/${partId}.ts`],
      });
    }
    const sag = auditSlopeConcavity(glb.positions, expectations.roofConcavityMinRatio);
    audits.push({ partId, check: "slope_concavity", value: sag.concavityRatio, ok: sag.ok, detail: sag.detail });
    if (!sag.ok) {
      defects.push({
        partId,
        kind: "zero_roof_sag",
        detail: `straight roof slope (ROOF_SAG = 0): ${sag.detail}`,
        suspectedParameters: ["roof.lowerHeight", "roof.upperHeight", "roof.height"],
        allowedFiles: [`model-builder/src/parts/${partId}.ts`],
      });
    }
  }
  if (expectations.symmetric && !expectations.asymmetricPartIds.includes(partId)) {
    for (const axis of ["x", "z"] as const) {
      if (expectations.asymmetricAxes?.[partId]?.includes(axis)) continue;
      const symmetry = auditBilateralSymmetry(
        glb.positions,
        axis,
        expectations.symmetryRmseMaxM,
        glb.triangles,
      );
      audits.push({
        partId,
        check: axis === "x" ? "symmetry_x" : "symmetry_z",
        value: symmetry.rmseM,
        ok: symmetry.ok,
        detail: symmetry.detail,
      });
      if (!symmetry.ok) {
        defects.push({
          partId,
          kind: "asymmetry",
          detail: `bilateral asymmetry: ${symmetry.detail}`,
          suspectedParameters: [],
          allowedFiles: [`model-builder/src/parts/${partId}.ts`],
        });
      }
    }
  }
  if (proportionExpectations.length > 0) {
    const results = auditPartProportions(glb.positions, proportionExpectations);
    for (const result of results) {
      audits.push({
        partId,
        check: "proportion",
        value: result.measured,
        ok: result.ok,
        detail:
          `${result.name} measured ${result.measured.toFixed(3)} vs expected ` +
          `${result.expected.toFixed(3)} (${result.errPct.toFixed(1)}% error)`,
      });
      if (!result.ok) {
        defects.push({
          partId,
          kind: "proportion_out_of_bounds",
          detail: `${result.name} ${result.errPct.toFixed(1)}% off data bounds`,
          suspectedParameters: [],
          allowedFiles: [`model-builder/src/parts/${partId}.ts`],
        });
      }
    }
  }
  return { audits, defects };
}

function evaluatePoses(
  reference: Partial<Record<PoseName, BinaryMask>>,
  candidateMasks: Record<PoseName, BinaryMask>,
): { poses: SilhouettePoseReport[]; mismatches: string[] } {
  const poses: SilhouettePoseReport[] = [];
  const mismatches: string[] = [];
  for (const pose of POSE_NAMES) {
    const ref = reference[pose];
    if (ref === undefined) continue;
    const candidate = candidateMasks[pose];
    if (ref.width !== candidate.width || ref.height !== candidate.height) {
      throw new Error(
        `Reference mask for pose "${pose}" is ${ref.width}x${ref.height} but the rasterized ` +
          `candidate is ${candidate.width}x${candidate.height}; pass the same resolution`,
      );
    }
    const referenceProfile = widthProfile(ref);
    const candidateProfile = widthProfile(candidate);
    const report: SilhouettePoseReport = {
      pose,
      iouGlobal: silhouetteIou(ref, candidate, globalOcclusionWeights(ref)),
      iouRoofZone: silhouetteIou(ref, candidate, roofZoneWeights(ref)),
      chamfer: chamferBidirectional(ref, candidate),
      tierErrPct: tierErrPct(referenceProfile, candidateProfile),
      overhangErrPct: overhangErrPct(referenceProfile, candidateProfile),
    };
    poses.push(report);
    if (report.iouGlobal < SILHOUETTE_THRESHOLDS.iouFail) {
      mismatches.push(`${pose}: global IoU ${report.iouGlobal.toFixed(3)} below fail threshold`);
    }
    if (report.iouRoofZone < SILHOUETTE_THRESHOLDS.roofZoneIouFail) {
      mismatches.push(`${pose}: roof-zone IoU ${report.iouRoofZone.toFixed(3)} below fail threshold`);
    }
  }
  return { poses, mismatches };
}

function readGlbForPart(
  partId: string,
  partsDir: string,
  glbBytes: SilhouetteGateOptions["glbBytes"],
): Uint8Array | undefined {
  if (glbBytes !== undefined) return glbBytes(partId);
  const file = join(partsDir, `${partId}.glb`);
  if (!existsSync(file)) return undefined;
  return new Uint8Array(readFileSync(file));
}

/**
 * Run the deterministic Stage 3.5 silhouette gate for one monument.
 *
 * @param options - Monument, parts directory, optional reference masks and expectations.
 * @returns A Zod-validated report with verdict, defects, suggestions and metrics.
 */
export async function runSilhouetteGate(
  options: SilhouetteGateOptions,
): Promise<SilhouetteGateReport> {
  const started = Date.now();
  const repoRoot = resolve(options.repoRoot ?? DEFAULT_REPO_ROOT);
  const partsDir = options.partsDir ?? join(repoRoot, "model-builder", "out", options.monument, "parts");
  const resolution = options.resolution ?? 256;
  const declaredPartIds =
    options.partIds ?? safePartIds(repoRoot, options.monument);
  const params = options.params ?? readBuildingParams(repoRoot, options.monument);
  const expectations = resolveExpectations(options.monument, declaredPartIds, options.expectations);
  const proportionExpectations =
    options.proportionExpectations ??
    deriveProportionExpectations(options.monument, params, expectations);

  const traces = !options.reference && !options.glbBytes &&
    existsSync(join(repoRoot, "data/research", options.monument, "traces.json"))
    ? loadTraces(repoRoot, options.monument, resolution) : undefined;
  const reference = options.reference ?? traces?.reference;
  const bounds = options.referenceBounds ?? traces?.bounds;
  const loaded: LoadedGlb[] = [];
  const audits: GeometryAuditEntry[] = [];
  const defects: CadRebuildPartDefect[] = [];
  const overlays: string[] = [];
  let referenceAvailable = true;
  let maskWidth = resolution;

  for (const pose of POSE_NAMES) {
    const ref = reference?.[pose];
    if (ref === undefined) {
      referenceAvailable = false;
    } else {
      maskWidth = ref.width;
    }
  }

  for (const partId of declaredPartIds) {
    const bytes = readGlbForPart(partId, partsDir, options.glbBytes);
    if (bytes === undefined) throw Error("Missing GLB for "+partId);
    const glb = loadGlbTriangles(bytes);
    if (!traces?.exclude.includes(partId)) loaded.push(glb);
    const partAudit = auditPartGeometry(
      partId,
      glb,
      expectations,
      proportionExpectations[partId] ?? [],
    );
    audits.push(...partAudit.audits);
    defects.push(...partAudit.defects);
  }

  const merged = mergeGlbs(loaded);
  const candidateMasks: Record<PoseName, BinaryMask> = referenceAvailable
    ? {
        front: rasterizeSilhouette(merged, "front", maskWidth, bounds?.front),
        side: rasterizeSilhouette(merged, "side", maskWidth, bounds?.side),
      }
    : { front: makeMask(1, 1), side: makeMask(1, 1) };
  let poses: SilhouettePoseReport[] = [];
  if (referenceAvailable && reference !== undefined) {
    if (traces) for (const pose of POSE_NAMES) outerEnvelope(candidateMasks[pose]);
    const evaluated = evaluatePoses(reference, candidateMasks);
    poses = evaluated.poses;
    for (const mismatch of evaluated.mismatches) {
      defects.push({
        partId:
          expectations.roofPartIds.find((partId) => declaredPartIds.includes(partId)) ??
          declaredPartIds[0] ??
          "monument",
        kind: "silhouette_mismatch",
        detail: mismatch,
        suspectedParameters: [],
        allowedFiles: [],
      });
    }
    if (options.overlayDir !== undefined) {
      for (const pose of POSE_NAMES) {
        const ref = reference[pose];
        if (ref === undefined) continue;
        const outPath = join(options.overlayDir, `${options.monument}-${pose}.png`);
        overlays.push(await writeOverlayPng(ref, candidateMasks[pose], outPath));
      }
    }
  }

  const verdict = decideVerdict(defects, poses);
  const paramSuggestions = suggestionsForDefects(defects, params);
  const report: SilhouetteGateReport = {
    monument: options.monument,
    stage: "silhouette_gate",
    generatedAt: (options.now ?? (() => new Date()))().toISOString(),
    verdict,
    referenceAvailable,
    poses,
    geometryAudits: audits,
    paramSuggestions,
    defects,
    overlays,
    durationMs: Math.max(0, Date.now() - started),
    costUsd: 0,
  };
  return SilhouetteGateReportSchema.parse(report);
}

function safePartIds(repoRoot: string, monument: string): string[] {
  try {
    return readMonumentPartIds(repoRoot, monument);
  } catch {
    return [];
  }
}

function decideVerdict(
  defects: readonly CadRebuildPartDefect[],
  poses: readonly SilhouettePoseReport[],
): SilhouetteGateVerdict {
  if (defects.length > 0 || poses.length !== POSE_NAMES.length) return "fail";
  for (const pose of poses) {
    if (
      pose.iouGlobal < SILHOUETTE_THRESHOLDS.iouAmber ||
      pose.tierErrPct > SILHOUETTE_THRESHOLDS.tierErrAmberPct ||
      pose.chamfer > SILHOUETTE_THRESHOLDS.chamferAmber
    ) {
      return "amber";
    }
  }
  return "pass";
}
