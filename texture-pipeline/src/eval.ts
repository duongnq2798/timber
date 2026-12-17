import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { decodeRgb, meanLab, type DecodedRgb } from "./calibrate";
import { deltaE, type DeltaEFormula, type Lab } from "./color";
import {
  evalReportPath,
  isMainModule,
  manifestPath,
  mapsDir,
  materialsYamlPath,
  parseMonumentArg,
  refCropsDir,
} from "./paths";
import {
  EvalReportSchema,
  TextureManifestSchema,
  loadMaterialsManifest,
  type EvalReport,
  type GateResult,
  type MaterialEval,
  type MaterialSpec,
  type TextureManifest,
} from "./schema";

/** Total payload budget for every map of one monument (5 MB). */
export const MAX_BUDGET_BYTES = 5 * 1024 * 1024;
/** Albedo luminance gate thresholds (v1.2 spec §3.2). */
export const ALBEDO_GATE = {
  minInRange: 45,
  maxInRange: 240,
  minInRangeFraction: 0.98,
  deadBelow: 30,
  maxDeadFraction: 0.005,
  blownAbove: 240,
  maxBlownFraction: 0.005,
} as const;
export const SEAM_THRESHOLD = 0.06;
export const NORMAL_LENGTH_RANGE: [number, number] = [0.92, 1.08];
export const MAX_METALNESS_NONMETAL = 0.05;
export const ALLOWED_RESOLUTIONS = [512, 1024] as const;

function round(value: number, digits = 6): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function pixelLuma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Gate 1 — albedo luminance stays inside the dielectric PBR range. */
export function gateAlbedoLuminance(albedo: DecodedRgb): GateResult {
  const pixels = albedo.width * albedo.height;
  if (pixels === 0) {
    return {
      gate: "albedo_luminance",
      ok: false,
      metrics: { pixels: 0 },
      message: "albedo image is empty",
    };
  }
  let inRange = 0;
  let dead = 0;
  let blown = 0;
  let lumaSum = 0;
  for (let index = 0; index < albedo.data.length; index += 3) {
    const luma = pixelLuma(
      albedo.data[index] ?? 0,
      albedo.data[index + 1] ?? 0,
      albedo.data[index + 2] ?? 0,
    );
    lumaSum += luma;
    if (luma >= ALBEDO_GATE.minInRange && luma <= ALBEDO_GATE.maxInRange) {
      inRange += 1;
    }
    if (luma < ALBEDO_GATE.deadBelow) dead += 1;
    if (luma > ALBEDO_GATE.blownAbove) blown += 1;
  }
  const inRangeFraction = inRange / pixels;
  const deadFraction = dead / pixels;
  const blownFraction = blown / pixels;
  const ok =
    inRangeFraction >= ALBEDO_GATE.minInRangeFraction &&
    deadFraction <= ALBEDO_GATE.maxDeadFraction &&
    blownFraction <= ALBEDO_GATE.maxBlownFraction;
  return {
    gate: "albedo_luminance",
    ok,
    metrics: {
      inRangeFraction: round(inRangeFraction),
      deadFraction: round(deadFraction),
      blownFraction: round(blownFraction),
      meanLuma: round(lumaSum / pixels, 3),
    },
    message: ok
      ? "albedo stays inside [45, 240] sRGB without dead shadows or glare"
      : `albedo luminance out of range: inRange=${round(inRangeFraction, 4)}, ` +
        `dead=${round(deadFraction, 4)}, blown=${round(blownFraction, 4)}`,
  };
}

function edgeDiff(
  a: DecodedRgb,
  aIndex: number,
  b: DecodedRgb,
  bIndex: number,
): number {
  let sum = 0;
  for (let channel = 0; channel < 3; channel += 1) {
    sum += Math.abs(
      (a.data[aIndex + channel] ?? 0) - (b.data[bIndex + channel] ?? 0),
    );
  }
  return sum / (3 * 255);
}

/** Mean normalized difference between the top/bottom and left/right edges. */
export function seamScore(image: DecodedRgb): number {
  if (image.width < 2 || image.height < 2) {
    throw new Error("Seam score needs an image of at least 2x2 pixels");
  }
  const { width, height } = image;
  let rowSum = 0;
  let colSum = 0;
  for (let x = 0; x < width; x += 1) {
    rowSum += edgeDiff(
      image,
      x * 3,
      image,
      ((height - 1) * width + x) * 3,
    );
  }
  for (let y = 0; y < height; y += 1) {
    colSum += edgeDiff(
      image,
      y * width * 3,
      image,
      (y * width + width - 1) * 3,
    );
  }
  return Math.max(rowSum / width, colSum / height);
}

/** Gate 2 — seamless tiling across the top/bottom and left/right edges. */
export function gateSeamlessTiling(
  albedo: DecodedRgb,
  normal: DecodedRgb,
  options: { tileable: boolean; threshold?: number },
): GateResult {
  if (!options.tileable) {
    return {
      gate: "seamless_tiling",
      ok: true,
      metrics: { skipped: true },
      message: "material is not tileable; seam gate skipped",
    };
  }
  const threshold = options.threshold ?? SEAM_THRESHOLD;
  const albedoSeam = seamScore(albedo);
  const normalSeam = seamScore(normal);
  const worst = Math.max(albedoSeam, normalSeam);
  const ok = worst < threshold;
  return {
    gate: "seamless_tiling",
    ok,
    metrics: {
      albedoSeam: round(albedoSeam),
      normalSeam: round(normalSeam),
      worst: round(worst),
      threshold,
    },
    message: ok
      ? `seam deviation ${round(worst, 4)} < ${threshold}`
      : `seam deviation ${round(worst, 4)} >= ${threshold}`,
  };
}

/** Gate 3 — physical roughness range and dielectric metalness. */
export function gatePhysicalRoughness(
  orm: DecodedRgb,
  spec: Pick<MaterialSpec, "roughnessRange" | "metalness">,
): GateResult {
  const pixels = orm.width * orm.height;
  if (pixels === 0) {
    return {
      gate: "physical_roughness",
      ok: false,
      metrics: { pixels: 0 },
      message: "ORM image is empty",
    };
  }
  let sumRoughness = 0;
  let sumMetalness = 0;
  for (let index = 0; index < orm.data.length; index += 3) {
    sumRoughness += (orm.data[index + 1] ?? 0) / 255;
    sumMetalness += (orm.data[index + 2] ?? 0) / 255;
  }
  const meanRoughness = sumRoughness / pixels;
  const meanMetalness = sumMetalness / pixels;
  const [low, high] = spec.roughnessRange;
  const roughnessOk = meanRoughness >= low && meanRoughness <= high;
  const metalnessOk =
    spec.metalness === 0
      ? meanMetalness < MAX_METALNESS_NONMETAL
      : Math.abs(meanMetalness - spec.metalness) <= MAX_METALNESS_NONMETAL;
  const ok = roughnessOk && metalnessOk;
  return {
    gate: "physical_roughness",
    ok,
    metrics: {
      meanRoughness: round(meanRoughness),
      meanMetalness: round(meanMetalness),
      roughnessMin: low,
      roughnessMax: high,
    },
    message: ok
      ? `roughness ${round(meanRoughness, 3)} in [${low}, ${high}], metalness ${round(meanMetalness, 3)}`
      : `roughness ${round(meanRoughness, 3)} / metalness ${round(meanMetalness, 3)} out of bounds`,
  };
}

/** Gate 4 — tangent-space normal map uses OpenGL +Y with unit vectors. */
export function gateNormalOpenGl(normal: DecodedRgb): GateResult {
  const pixels = normal.width * normal.height;
  if (pixels === 0) {
    return {
      gate: "normal_opengl",
      ok: false,
      metrics: { pixels: 0 },
      message: "normal image is empty",
    };
  }
  let sumBlue = 0;
  let sumLength = 0;
  for (let index = 0; index < normal.data.length; index += 3) {
    const r = ((normal.data[index] ?? 0) / 255) * 2 - 1;
    const g = ((normal.data[index + 1] ?? 0) / 255) * 2 - 1;
    const b = ((normal.data[index + 2] ?? 0) / 255) * 2 - 1;
    sumBlue += normal.data[index + 2] ?? 0;
    sumLength += Math.hypot(r, g, b);
  }
  const meanBlue = sumBlue / pixels;
  const meanLength = sumLength / pixels;
  const [minLength, maxLength] = NORMAL_LENGTH_RANGE;
  const ok =
    meanBlue > 128 && meanLength >= minLength && meanLength <= maxLength;
  return {
    gate: "normal_opengl",
    ok,
    metrics: {
      meanBlue: round(meanBlue, 3),
      meanLength: round(meanLength),
      minLength,
      maxLength,
    },
    message: ok
      ? `normal +Z mean ${round(meanBlue, 1)}, unit length ${round(meanLength, 3)}`
      : `normal sanity failed: meanBlue=${round(meanBlue, 1)}, meanLength=${round(meanLength, 3)}`,
  };
}

export type ColorGateOptions = {
  targetLab?: Lab;
  refCrop?: DecodedRgb;
  maxDeltaE: number;
  formula?: DeltaEFormula;
};

/** Gate 5 — mean albedo CIE Lab distance against the ground-truth target. */
export function gateColorDeltaE(
  albedo: DecodedRgb,
  options: ColorGateOptions,
): GateResult {
  const target = options.refCrop
    ? meanLab(options.refCrop)
    : options.targetLab ?? null;
  if (target === null) {
    return {
      gate: "color_delta_e",
      ok: true,
      metrics: { skipped: true },
      message: "no ref crop or targetLab; colour gate skipped",
    };
  }
  const mean = meanLab(albedo);
  const formula = options.formula ?? "ciede2000";
  const distance = deltaE(mean, target, formula);
  const ok = distance <= options.maxDeltaE;
  return {
    gate: "color_delta_e",
    ok,
    metrics: {
      deltaE: round(distance, 4),
      maxDeltaE: options.maxDeltaE,
      formula,
      meanL: round(mean[0], 3),
      meanA: round(mean[1], 3),
      meanB: round(mean[2], 3),
    },
    message: ok
      ? `${formula} ΔE ${round(distance, 2)} <= ${options.maxDeltaE}`
      : `${formula} ΔE ${round(distance, 2)} > ${options.maxDeltaE}`,
  };
}

export type PotBudgetOptions = {
  images: { width: number; height: number }[];
  totalMapBytes: number;
  maxBudgetBytes?: number;
};

/** Gate 6 — every map is 512/1024 power-of-two and the monument fits 5 MB. */
export function gatePotAndBudget(options: PotBudgetOptions): GateResult {
  const maxBudgetBytes = options.maxBudgetBytes ?? MAX_BUDGET_BYTES;
  const powerOfTwo = options.images.every(
    (image) =>
      image.width === image.height &&
      image.width > 0 &&
      (image.width & (image.width - 1)) === 0 &&
      (ALLOWED_RESOLUTIONS as readonly number[]).includes(image.width),
  );
  const withinBudget = options.totalMapBytes <= maxBudgetBytes;
  const ok = powerOfTwo && withinBudget;
  return {
    gate: "pot_budget",
    ok,
    metrics: {
      powerOfTwo,
      totalMapBytes: options.totalMapBytes,
      maxBudgetBytes,
      withinBudget,
    },
    message: ok
      ? `maps are power-of-two; payload ${options.totalMapBytes} B <= ${maxBudgetBytes} B`
      : `gate failed: powerOfTwo=${powerOfTwo}, payload ${options.totalMapBytes} B vs ${maxBudgetBytes} B`,
  };
}

export type MaterialMapImages = {
  albedo: DecodedRgb;
  normal: DecodedRgb;
  orm: DecodedRgb;
  bytes: { albedo: number; normal: number; orm: number };
};

export type EvaluateMaterialOptions = {
  totalMapBytes: number;
  maxBudgetBytes?: number;
  refCrop?: DecodedRgb;
  formula?: DeltaEFormula;
};

/** Run all six quantitative gates for one material. */
export function evaluateMaterial(
  spec: MaterialSpec,
  maps: MaterialMapImages,
  options: EvaluateMaterialOptions,
): MaterialEval {
  const gates: GateResult[] = [
    gateAlbedoLuminance(maps.albedo),
    gateSeamlessTiling(maps.albedo, maps.normal, { tileable: spec.tileable }),
    gatePhysicalRoughness(maps.orm, spec),
    gateNormalOpenGl(maps.normal),
    gateColorDeltaE(maps.albedo, {
      targetLab: spec.targetLab,
      refCrop: options.refCrop,
      maxDeltaE: spec.maxDeltaE,
      formula: options.formula,
    }),
    gatePotAndBudget({
      images: [maps.albedo, maps.normal, maps.orm],
      totalMapBytes: options.totalMapBytes,
      maxBudgetBytes: options.maxBudgetBytes,
    }),
  ];
  return {
    id: spec.id,
    ok: gates.every((gate) => gate.ok),
    gates,
  };
}

/** Validate and write out/<monument>/eval-report.json. */
export function writeEvalReport(
  monument: string,
  report: EvalReport,
): EvalReport {
  const parsed = EvalReportSchema.parse(report);
  const file = evalReportPath(monument);
  writeFileSync(file, `${JSON.stringify(parsed, null, 2)}\n`);
  return parsed;
}

function readMap(dir: string, fileName: string): { buffer: Buffer; bytes: number } {
  const file = path.join(dir, fileName);
  if (!existsSync(file)) {
    throw new Error(
      `Missing packed map ${file}; run "make pack" first`,
    );
  }
  return { buffer: readFileSync(file), bytes: statSync(file).size };
}

async function loadRefCrop(
  monument: string,
  spec: MaterialSpec,
): Promise<DecodedRgb | undefined> {
  const refCrop = spec.source.refCrop;
  if (refCrop === undefined) return undefined;
  const file = path.join(refCropsDir(monument), refCrop);
  if (!existsSync(file)) return undefined;
  return decodeRgb(readFileSync(file));
}

/** Evaluate every material in out/<monument>/maps and write eval-report.json. */
export async function evaluateMonument(
  monument: string,
  options: {
    maxBudgetBytes?: number;
    formula?: DeltaEFormula;
    materialsPath?: string;
  } = {},
): Promise<EvalReport> {
  const materials = loadMaterialsManifest(
    options.materialsPath ?? materialsYamlPath(monument),
  );
  const manifestFile = manifestPath(monument);
  if (!existsSync(manifestFile)) {
    throw new Error(`Missing ${manifestFile}; run "make pack" first`);
  }
  const textureManifest: TextureManifest = TextureManifestSchema.parse(
    JSON.parse(readFileSync(manifestFile, "utf8")),
  );
  const dir = mapsDir(monument);
  const packed = textureManifest.materials.map((entry) => {
    const albedo = readMap(dir, entry.maps.albedo);
    const normal = readMap(dir, entry.maps.normal);
    const orm = readMap(dir, entry.maps.orm);
    return { entry, albedo, normal, orm };
  });
  const totalMapBytes = packed.reduce(
    (sum, item) => sum + item.albedo.bytes + item.normal.bytes + item.orm.bytes,
    0,
  );
  const results: MaterialEval[] = [];
  for (const spec of materials.materials) {
    const item = packed.find((candidate) => candidate.entry.id === spec.id);
    if (item === undefined) {
      throw new Error(`manifest.json has no maps for ${spec.id}`);
    }
    const maps: MaterialMapImages = {
      albedo: await decodeRgb(item.albedo.buffer),
      normal: await decodeRgb(item.normal.buffer),
      orm: await decodeRgb(item.orm.buffer),
      bytes: {
        albedo: item.albedo.bytes,
        normal: item.normal.bytes,
        orm: item.orm.bytes,
      },
    };
    results.push(
      evaluateMaterial(spec, maps, {
        totalMapBytes,
        maxBudgetBytes: options.maxBudgetBytes,
        refCrop: await loadRefCrop(monument, spec),
        formula: options.formula,
      }),
    );
  }
  const report: EvalReport = {
    monument,
    generatedAt: new Date().toISOString(),
    ok: results.every((result) => result.ok),
    totalMapBytes,
    maxBudgetBytes: options.maxBudgetBytes ?? MAX_BUDGET_BYTES,
    materials: results,
  };
  return writeEvalReport(monument, report);
}

async function main(): Promise<void> {
  const monument = parseMonumentArg();
  const report = await evaluateMonument(monument);
  for (const material of report.materials) {
    const failed = material.gates.filter((gate) => !gate.ok).map((gate) => gate.gate);
    console.log(
      `${material.ok ? "PASS" : "FAIL"} ${material.id}` +
        (failed.length > 0 ? ` (${failed.join(", ")})` : ""),
    );
  }
  console.log(
    `eval ${report.ok ? "ok" : "failed"}: ${report.totalMapBytes} B / ` +
      `${report.maxBudgetBytes} B; report out/${monument}/eval-report.json`,
  );
  if (!report.ok) {
    throw new Error(
      `eval failed for ${monument}; see out/${monument}/eval-report.json`,
    );
  }
}

if (isMainModule(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
