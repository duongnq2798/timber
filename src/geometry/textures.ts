import * as THREE from "three";

/**
 * Texture loading for the Light Studio materials.
 *
 * Every map is a pre-baked WebP in `public/textures/` (see
 * `scripts/bake-textures.mjs` and `public/textures/CREDITS.md`). Loading goes
 * through `THREE.TextureLoader`, which starts the fetch and decode off the
 * main thread, so startup never runs a synchronous noise pass. Materials get
 * their texture objects immediately and the image arrives asynchronously.
 */

export const TEXTURE_DIR = "/textures";

/** Guardrail from material-spec.json: no map exceeds 1024 px. */
export const MAX_TEXTURE_SIZE = 1024;

/** Default anisotropic filtering; the renderer clamps it to its capability. */
export const DEFAULT_ANISOTROPY = 8;

export const TEXTURE_FILES = {
  limwoodAlbedo: "limwood_albedo.webp",
  limwoodNormal: "limwood_normal.webp",
  limwoodRough: "limwood_rough.webp",
  limwoodArm: "limwood_arm.webp",
  stoneAlbedo: "stone_albedo.webp",
  stoneNormal: "stone_normal.webp",
  stoneRough: "stone_rough.webp",
  stoneAo: "stone_ao.webp",
  plasterAlbedo: "plaster_albedo.webp",
  plasterNormal: "plaster_normal.webp",
  plasterRough: "plaster_rough.webp",
  plasterArm: "plaster_arm.webp",
  tileAlbedo: "tile_albedo.webp",
  tileNormal: "tile_normal.webp",
  tileRough: "tile_rough.webp",
  brickAlbedo: "brick_albedo.webp",
  brickNormal: "brick_normal.webp",
  brickRough: "brick_rough.webp",
  glazedAlbedo: "glazed_albedo.webp",
  glazedNormal: "glazed_normal.webp",
  glazedRough: "glazed_rough.webp",
  lacquerAlbedo: "lacquer_albedo.webp",
  lacquerNormal: "lacquer_normal.webp",
  lacquerRough: "lacquer_rough.webp",
  goldNormal: "gold_normal.webp",
  goldRough: "gold_rough.webp",
  paintedRedAlbedo: "paintedred_albedo.webp",
  paintedRedRough: "paintedred_rough.webp",
  waterNormal: "water_normal.webp",
  mossMask: "moss_mask.webp",
} as const;

export type TextureFile = (typeof TEXTURE_FILES)[keyof typeof TEXTURE_FILES];

export type TextureOptions = {
  /** sRGB for albedo maps; linear (NoColorSpace) for every data map. */
  colorSpace?: THREE.ColorSpace;
  repeat?: [number, number];
  anisotropy?: number;
};

const loader = new THREE.TextureLoader();
const cache = new Map<string, THREE.Texture>();

/**
 * Return a texture for `file`, loading it asynchronously on first use.
 * `map` (albedo) is sRGB; normal, roughness, AO and masks are linear.
 */
export function loadTexture(
  file: TextureFile,
  options: TextureOptions = {},
): THREE.Texture {
  const colorSpace = options.colorSpace ?? THREE.NoColorSpace;
  const anisotropy = options.anisotropy ?? DEFAULT_ANISOTROPY;
  const repeat = options.repeat;
  const key = `${file}|${colorSpace}|${anisotropy}|${repeat?.join(",") ?? ""}`;
  const cached = cache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const texture = loader.load(`${TEXTURE_DIR}/${file}`);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = colorSpace;
  texture.anisotropy = anisotropy;
  if (repeat !== undefined) {
    texture.repeat.set(repeat[0], repeat[1]);
  }
  cache.set(key, texture);
  return texture;
}

/** Drop every cached texture (tests / unmount). */
export function clearTextureCache(): void {
  for (const texture of cache.values()) {
    texture.dispose();
  }
  cache.clear();
}

/**
 * Derive a tangent-space normal map from the luminance of an existing height
 * or colour texture. The dimensions come from `source.image.width/height` —
 * never from a hard-coded constant — so it works for any input resolution.
 */
export function normalFromHeightMap(
  source: THREE.DataTexture,
  strength: number,
): THREE.DataTexture {
  const image = source.image as { width: number; height: number; data: Uint8Array };
  const width = image.width;
  const heightPx = image.height;
  const bytes = image.data;
  const height = new Float32Array(width * heightPx);
  for (let i = 0; i < width * heightPx; i += 1) {
    const offset = i * 4;
    height[i] =
      (bytes[offset] + bytes[offset + 1] + bytes[offset + 2]) / (3 * 255);
  }
  const data = new Uint8Array(width * heightPx * 4);
  const at = (x: number, y: number): number =>
    height[((y + heightPx) % heightPx) * width + ((x + width) % width)];
  const clampByte = (value: number): number =>
    Math.max(0, Math.min(255, Math.round(value)));
  for (let y = 0; y < heightPx; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const length = Math.hypot(dx, dy, 1);
      const offset = (y * width + x) * 4;
      data[offset] = clampByte(((-dx / length) * 0.5 + 0.5) * 255);
      data[offset + 1] = clampByte(((-dy / length) * 0.5 + 0.5) * 255);
      data[offset + 2] = clampByte(((1 / length) * 0.5 + 0.5) * 255);
      data[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(
    data,
    width,
    heightPx,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}
