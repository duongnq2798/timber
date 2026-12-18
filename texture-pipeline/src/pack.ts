import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { decodeRgb, type DecodedRgb } from "./calibrate";
import {
  calibratedMaterialDir,
  isMainModule,
  manifestPath,
  mapsDir,
  materialsYamlPath,
  parseMonumentArg,
} from "./paths";
import {
  TextureManifestSchema,
  loadMaterialsManifest,
  type MaterialSpec,
  type TextureManifest,
  type TextureManifestEntry,
} from "./schema";

/** Albedo WebP quality (lossy YUV). */
export const ALBEDO_WEBP_QUALITY = 90;
/**
 * Near-lossless WebP preprocessing level for the linear data maps (normal and
 * ORM). Lossy WebP converts to YUV 4:2:0, which bleeds roughness into the
 * constant metalness channel (up to 30/255) and tilts normals by 15-27
 * degrees at the 99th percentile, so the data maps stay in the lossless (RGB)
 * codec and only quantise each channel. Benchmarked on the six Khuê Văn Các
 * materials at 512 px: level 20 keeps the mean normal tilt at 0.8-2.3 degrees
 * (99th percentile under 5.5), AO and roughness within 8/255 and metalness
 * exact, and cuts the normal + ORM bytes by 53% against lossless.
 */
export const DATA_MAP_NEAR_LOSSLESS_LEVEL = 20;
/** libwebp effort (0..6) for the near-lossless data maps. */
export const DATA_MAP_EFFORT = 6;
/** ORM channel order shared with Three.js: R = AO, G = Roughness, B = Metalness. */
export const ORM_CHANNEL_ORDER = {
  ao: "R",
  roughness: "G",
  metalness: "B",
} as const;

function assertSameSize(reference: DecodedRgb, candidate: DecodedRgb, label: string): void {
  if (reference.width !== candidate.width || reference.height !== candidate.height) {
    throw new Error(
      `ORM packing requires equal sizes: reference is ` +
        `${reference.width}x${reference.height}, ${label} is ` +
        `${candidate.width}x${candidate.height}`,
    );
  }
}

/**
 * Pack decoded AO, roughness and metalness maps into one RGB image:
 * R = AO, G = Roughness, B = Metalness. A numeric metalness fills a constant
 * channel (0 for every dielectric heritage material).
 */
export function packOrmPixels(
  ao: DecodedRgb,
  roughness: DecodedRgb,
  metalness: DecodedRgb | number,
): DecodedRgb {
  assertSameSize(ao, roughness, "roughness");
  if (typeof metalness !== "number") {
    assertSameSize(ao, metalness, "metalness");
  }
  const constantMetal =
    typeof metalness === "number"
      ? Math.round(Math.min(1, Math.max(0, metalness)) * 255)
      : null;
  const data = new Uint8Array(ao.width * ao.height * 3);
  for (let pixel = 0; pixel < ao.width * ao.height; pixel += 1) {
    const source = pixel * 3;
    const target = pixel * 3;
    data[target] = ao.data[source] ?? 0;
    data[target + 1] = roughness.data[source] ?? 0;
    data[target + 2] =
      constantMetal ?? (metalness as DecodedRgb).data[source] ?? 0;
  }
  return { width: ao.width, height: ao.height, data };
}

export type PackOrmOptions = {
  ao: Buffer;
  roughness: Buffer;
  metalness: Buffer | number;
};

/** Decode and pack ORM inputs from image buffers. */
export async function packOrm(options: PackOrmOptions): Promise<DecodedRgb> {
  const ao = await decodeRgb(options.ao);
  const roughness = await decodeRgb(options.roughness);
  const metalness =
    typeof options.metalness === "number"
      ? options.metalness
      : await decodeRgb(options.metalness);
  return packOrmPixels(ao, roughness, metalness);
}

export type WebpEncodeOptions = {
  lossless?: boolean;
  /** Near-lossless preprocessing level 1..100 (100 = exact); implies the lossless codec. */
  nearLosslessLevel?: number;
  quality?: number;
};

function webpOptionsFor(options: WebpEncodeOptions): Record<string, unknown> {
  if (options.nearLosslessLevel !== undefined) {
    return {
      nearLossless: true,
      quality: options.nearLosslessLevel,
      effort: DATA_MAP_EFFORT,
    };
  }
  if (options.lossless === true) {
    return { lossless: true };
  }
  return { quality: options.quality ?? ALBEDO_WEBP_QUALITY };
}

/** Encode decoded RGB pixels to WebP. */
export async function encodeWebp(
  image: DecodedRgb,
  options: WebpEncodeOptions = {},
): Promise<Buffer> {
  const webpOptions = webpOptionsFor(options);
  return sharp(Buffer.from(image.data), {
    raw: { width: image.width, height: image.height, channels: 3 },
  })
    .webp(webpOptions)
    .toBuffer();
}

export async function encodeAlbedoWebp(image: DecodedRgb): Promise<Buffer> {
  return encodeWebp(image, { quality: ALBEDO_WEBP_QUALITY });
}

/** Tangent-space normal map: near-lossless RGB, no YUV chroma subsampling. */
export async function encodeNormalWebp(image: DecodedRgb): Promise<Buffer> {
  return encodeWebp(image, { nearLosslessLevel: DATA_MAP_NEAR_LOSSLESS_LEVEL });
}

/** ORM map: near-lossless RGB so the channels never bleed into each other. */
export async function encodeOrmWebp(image: DecodedRgb): Promise<Buffer> {
  return encodeWebp(image, { nearLosslessLevel: DATA_MAP_NEAR_LOSSLESS_LEVEL });
}

export type MaterialMapSources = {
  albedo: DecodedRgb;
  normal: DecodedRgb;
  ao: DecodedRgb;
  roughness: DecodedRgb;
  metalness?: DecodedRgb | number;
};

export type PackedMaterial = {
  albedo: Buffer;
  normal: Buffer;
  orm: Buffer;
  ormImage: DecodedRgb;
};

/** Pack one material into albedo, near-lossless normal and near-lossless ORM WebP buffers. */
export async function packMaterial(
  spec: MaterialSpec,
  sources: MaterialMapSources,
): Promise<PackedMaterial> {
  const metalness = sources.metalness ?? spec.metalness;
  const ormImage = packOrmPixels(sources.ao, sources.roughness, metalness);
  return {
    albedo: await encodeAlbedoWebp(sources.albedo),
    normal: await encodeNormalWebp(sources.normal),
    orm: await encodeOrmWebp(ormImage),
    ormImage,
  };
}

/** Write the three WebP maps of one material into out/<monument>/maps. */
export function writePackedMaterial(
  monument: string,
  spec: MaterialSpec,
  packed: PackedMaterial,
): TextureManifestEntry {
  const dir = mapsDir(monument);
  mkdirSync(dir, { recursive: true });
  const maps = {
    albedo: `${spec.id}_albedo.webp`,
    normal: `${spec.id}_normal.webp`,
    orm: `${spec.id}_orm.webp`,
  };
  writeFileSync(path.join(dir, maps.albedo), packed.albedo);
  writeFileSync(path.join(dir, maps.normal), packed.normal);
  writeFileSync(path.join(dir, maps.orm), packed.orm);
  return {
    id: spec.id,
    tileSizeM: spec.tileSizeM,
    resolution: spec.resolution,
    tileable: spec.tileable,
    antiTiling: spec.antiTiling,
    roughnessRange: spec.roughnessRange,
    metalness: spec.metalness,
    maps,
  };
}

/** Validate and write out/<monument>/manifest.json. */
export function writeManifest(
  monument: string,
  entries: TextureManifestEntry[],
  generatedAt: string = new Date().toISOString(),
): TextureManifest {
  const manifest = TextureManifestSchema.parse({
    monument,
    generatedAt,
    materials: entries,
  });
  const file = manifestPath(monument);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

function readCalibrated(monument: string, id: string, map: string): Buffer | null {
  const file = path.join(calibratedMaterialDir(monument, id), `${map}.png`);
  return existsSync(file) ? readFileSync(file) : null;
}

async function main(): Promise<void> {
  const monument = parseMonumentArg();
  const manifest = loadMaterialsManifest(materialsYamlPath(monument));
  const entries: TextureManifestEntry[] = [];
  const missing: string[] = [];
  for (const spec of manifest.materials) {
    const albedo = readCalibrated(monument, spec.id, "albedo");
    const normal = readCalibrated(monument, spec.id, "normal");
    const ao = readCalibrated(monument, spec.id, "ao");
    const roughness = readCalibrated(monument, spec.id, "roughness");
    if (albedo === null || normal === null || ao === null || roughness === null) {
      missing.push(spec.id);
      continue;
    }
    const packed = await packMaterial(spec, {
      albedo: await decodeRgb(albedo),
      normal: await decodeRgb(normal),
      ao: await decodeRgb(ao),
      roughness: await decodeRgb(roughness),
    });
    const entry = writePackedMaterial(monument, spec, packed);
    entries.push(entry);
    console.log(
      `packed ${spec.id}: albedo ${packed.albedo.length} B, ` +
        `normal ${packed.normal.length} B, orm ${packed.orm.length} B`,
    );
  }
  if (missing.length > 0) {
    throw new Error(
      `Missing calibrated maps for ${missing.join(", ")}; run "make calibrate" first`,
    );
  }
  writeManifest(monument, entries);
  console.log(`manifest out/${monument}/manifest.json (${entries.length} materials)`);
}

if (isMainModule(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
