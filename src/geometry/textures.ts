import * as THREE from "three";
import { SCENE } from "@/lib/theme";

/**
 * Procedural material textures for the "Nắng sớm" visual direction.
 *
 * Everything here is generated in code: no image files, no HDRIs. Each
 * function is pure and seeded, so the same seed always yields a byte-for-byte
 * identical buffer. Textures are 256 px at most, which keeps the total memory
 * footprint small and well under the 1024 px limit in the spec.
 */

/** Side length in pixels of every generated texture (a power of two). */
export const TEXTURE_SIZE = 256;

function hash2(ix: number, iy: number, seed: number): number {
  let h = seed | 0;
  h = Math.imul(h ^ ix, 0x27d4eb2d);
  h = Math.imul(h ^ iy, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967295;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Tileable value noise on a `cells × cells` lattice. `cells` must divide the
 * texture size so the lattice wraps seamlessly at the texture edge.
 */
function valueNoise(
  size: number,
  cells: number,
  seed: number,
): Float32Array {
  const out = new Float32Array(size * size);
  const step = size / cells;
  for (let y = 0; y < size; y += 1) {
    const fy = y / step;
    const y0 = Math.floor(fy) % cells;
    const y1 = (y0 + 1) % cells;
    const ty = smoothstep(fy - Math.floor(fy));
    for (let x = 0; x < size; x += 1) {
      const fx = x / step;
      const x0 = Math.floor(fx) % cells;
      const x1 = (x0 + 1) % cells;
      const tx = smoothstep(fx - Math.floor(fx));
      const top = mix(
        hash2(x0, y0, seed),
        hash2(x1, y0, seed),
        tx,
      );
      const bottom = mix(
        hash2(x0, y1, seed),
        hash2(x1, y1, seed),
        tx,
      );
      out[y * size + x] = mix(top, bottom, ty);
    }
  }
  return out;
}

/** Fractal value noise in [0, 1] built from four octaves. */
function fbm(size: number, seed: number): Float32Array {
  const octaves: { cells: number; weight: number; seed: number }[] = [
    { cells: 4, weight: 0.5, seed },
    { cells: 8, weight: 0.26, seed: seed + 1 },
    { cells: 16, weight: 0.15, seed: seed + 2 },
    { cells: 32, weight: 0.09, seed: seed + 3 },
  ];
  const out = new Float32Array(size * size);
  for (const octave of octaves) {
    const layer = valueNoise(size, octave.cells, octave.seed);
    for (let i = 0; i < out.length; i += 1) {
      out[i] += layer[i] * octave.weight;
    }
  }
  return out;
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function makeTexture(
  data: Uint8Array,
  colorSpace: THREE.ColorSpace,
): THREE.DataTexture {
  const texture = new THREE.DataTexture(
    data,
    TEXTURE_SIZE,
    TEXTURE_SIZE,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = colorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Warm lim-wood grain: fine streaks running along the beam, warped by low
 * frequency noise. Bright enough to be used as a colour map over the aged-lim
 * base colour (#6B4428), so the grain reads without washing the timber out.
 */
export function woodGrain(seed: number): THREE.DataTexture {
  // Under the daylight directional key a strong figure turns turned balusters
  // into corkscrews; keep the grain legible but low-contrast.
  return grainTexture(seed, 46, 244, 38);
}

/**
 * Finer, darker grain for the lacquer: the same figure as `woodGrain` but with
 * tighter rings and a deeper trough, so a clearcoat over the red base catches a
 * subtle sheen instead of reading as flat paint.
 */
export function lacquerGrain(seed: number): THREE.DataTexture {
  // Keep the figure faint: the lacquer is read by its colour and clearcoat,
  // and a high-contrast grain turns the columns into zebra stripes.
  return grainTexture(seed, 78, 248, 22);
}

function grainTexture(
  seed: number,
  rings: number,
  base: number,
  depth: number,
): THREE.DataTexture {
  const size = TEXTURE_SIZE;
  const warp = fbm(size, seed);
  const fine = fbm(size, seed + 11);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = y * size + x;
      const along = y / size;
      const ring =
        0.5 + 0.5 * Math.sin((along * rings + warp[index] * 7) * Math.PI);
      const streak = Math.pow(ring, 3);
      const value = base - streak * depth + (fine[index] - 0.5) * 22;
      const offset = index * 4;
      data[offset] = clampByte(value);
      data[offset + 1] = clampByte(value * 0.95);
      data[offset + 2] = clampByte(value * 0.84);
      data[offset + 3] = 255;
    }
  }
  return makeTexture(data, THREE.SRGBColorSpace);
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace(/^#/, "");
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

/**
 * Warm yellow-green lawn cover, varying between `SCENE.lawnDeep` and
 * `SCENE.lawnLight` with broad patches, a medium mottle and a fine grain.
 * Used as the ground's colour map, so the ground reads as living grass that
 * fades into the warm haze rather than a flat fill.
 */
export function lawnCover(seed: number): THREE.DataTexture {
  const size = TEXTURE_SIZE;
  const broad = fbm(size, seed);
  const patch = valueNoise(size, 16, seed + 5);
  const fine = valueNoise(size, 64, seed + 9);
  const deep = hexToRgb(SCENE.lawnDeep);
  const light = hexToRgb(SCENE.lawnLight);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = y * size + x;
      const t = Math.max(
        0,
        Math.min(
          1,
          0.5 +
            (broad[index] - 0.5) * 1.1 +
            (patch[index] - 0.5) * 0.5 +
            (fine[index] - 0.5) * 0.12,
        ),
      );
      const offset = index * 4;
      data[offset] = clampByte(deep[0] + (light[0] - deep[0]) * t);
      data[offset + 1] = clampByte(deep[1] + (light[1] - deep[1]) * t);
      data[offset + 2] = clampByte(deep[2] + (light[2] - deep[2]) * t);
      data[offset + 3] = 255;
    }
  }
  return makeTexture(data, THREE.SRGBColorSpace);
}

/** Mottled stone with darker speckles and a warm-neutral cast. */
export function stoneNoise(seed: number): THREE.DataTexture {
  const size = TEXTURE_SIZE;
  const mottle = fbm(size, seed);
  const grain = valueNoise(size, 64, seed + 7);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = y * size + x;
      const speckle = hash2(x, y, seed + 13);
      let value = 224 + (mottle[index] - 0.5) * 46 + (grain[index] - 0.5) * 16;
      if (speckle > 0.985) {
        value -= 55;
      } else if (speckle > 0.965) {
        value -= 25;
      }
      const offset = index * 4;
      data[offset] = clampByte(value);
      data[offset + 1] = clampByte(value * 0.99);
      data[offset + 2] = clampByte(value * 0.95);
      data[offset + 3] = 255;
    }
  }
  return makeTexture(data, THREE.SRGBColorSpace);
}

/**
 * Cut stone laid in courses: the mottled `stoneNoise` field crossed by darker
 * mortar joints. Horizontal courses run every eighth of the texture, with
 * staggered vertical joints, so a plain cylinder or coping reads as blocks of
 * dressed stone rather than a smooth drum.
 */
export function stoneMasonry(seed: number): THREE.DataTexture {
  const size = TEXTURE_SIZE;
  const mottle = fbm(size, seed);
  const grain = valueNoise(size, 64, seed + 7);
  const course = size / 8;
  const joint = size / 4;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const row = Math.floor(y / course);
    const rowOffset = (row % 2) * (joint / 2);
    const yWithin = y % course;
    for (let x = 0; x < size; x += 1) {
      const index = y * size + x;
      const xWithin = (x + rowOffset) % joint;
      const isJoint = yWithin < 3 || xWithin < 2;
      // Dark and slightly cool so the stair stays neutral grey under the warm
      // daylight key instead of turning into a saturated yellow band. The blue
      // bias pulls the lit stone back toward the neutral grey of the palette.
      let value = 182 + (mottle[index] - 0.5) * 40 + (grain[index] - 0.5) * 12;
      if (isJoint) {
        value -= 44;
      }
      const offset = index * 4;
      data[offset] = clampByte(value * 0.94);
      data[offset + 1] = clampByte(value * 0.99);
      data[offset + 2] = clampByte(value * 1.07);
      data[offset + 3] = 255;
    }
  }
  return makeTexture(data, THREE.SRGBColorSpace);
}

/**
 * Colour map for the fired-clay roof tiles: a warm clay field, mottled by the
 * kiln, darkened along every tile edge. The darkening at the UV border makes
 * each instanced tile read as a separate ngói mũi hài even where the geometry
 * has no visible joint.
 */
export function tileAlbedo(seed: number): THREE.DataTexture {
  const size = TEXTURE_SIZE;
  const mottle = fbm(size, seed);
  const grain = valueNoise(size, 48, seed + 3);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = y * size + x;
      const u = x / size;
      const v = y / size;
      // Distance to the nearest UV edge, normalised to 0..1 in the middle.
      const edge = Math.min(
        Math.min(u, 1 - u),
        Math.min(v, 1 - v),
      ) * 2;
      const edgeDarken = Math.pow(Math.max(0, 1 - edge / 0.18), 2);
      let value =
        232 + (mottle[index] - 0.5) * 34 + (grain[index] - 0.5) * 14;
      value -= edgeDarken * 70;
      const offset = index * 4;
      data[offset] = clampByte(value);
      data[offset + 1] = clampByte(value * 0.92);
      data[offset + 2] = clampByte(value * 0.86);
      data[offset + 3] = 255;
    }
  }
  return makeTexture(data, THREE.SRGBColorSpace);
}

/**
 * Stretcher-bond brick courses in neutral grey: light mortar lines and
 * slightly darker bricks. Used as a bump map, so the base colour of the
 * brick and plastered-brick materials stays in charge of the hue.
 */
export function brickPattern(seed: number): THREE.DataTexture {
  const size = TEXTURE_SIZE;
  const brickHeight = size / 8;
  const brickWidth = size / 4;
  const mortar = 3;
  const grain = valueNoise(size, 64, seed + 3);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const row = Math.floor(y / brickHeight);
    const rowOffset = (row % 2) * (brickWidth / 2);
    const yWithin = y % brickHeight;
    for (let x = 0; x < size; x += 1) {
      const shifted = (x + rowOffset) % size;
      const column = Math.floor(shifted / brickWidth);
      const xWithin = shifted % brickWidth;
      const index = y * size + x;
      const isMortar = yWithin < mortar || xWithin < mortar;
      const brickShade =
        158 + hash2(column, row, seed) * 24 + (grain[index] - 0.5) * 14;
      const value = isMortar ? 236 + (grain[index] - 0.5) * 8 : brickShade;
      const offset = index * 4;
      data[offset] = clampByte(value);
      data[offset + 1] = clampByte(value);
      data[offset + 2] = clampByte(value);
      data[offset + 3] = 255;
    }
  }
  return makeTexture(data, THREE.NoColorSpace);
}

/** Convert a scalar height field to an OpenGL-convention tangent normal map. */
function heightToNormal(
  height: Float32Array,
  strength: number,
): Uint8Array {
  const size = TEXTURE_SIZE;
  const data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number): number =>
    height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const length = Math.hypot(dx, dy, 1);
      const offset = (y * size + x) * 4;
      data[offset] = clampByte(((-dx / length) * 0.5 + 0.5) * 255);
      data[offset + 1] = clampByte(((-dy / length) * 0.5 + 0.5) * 255);
      data[offset + 2] = clampByte(((1 / length) * 0.5 + 0.5) * 255);
      data[offset + 3] = 255;
    }
  }
  return data;
}

/**
 * Normal map for a row of rounded ngói mũi hài cap tiles: eight half-round
 * ridges across the texture, weathered by a little noise along their length.
 */
export function tileNormal(seed: number): THREE.DataTexture {
  const size = TEXTURE_SIZE;
  const ridges = 8;
  const weather = fbm(size, seed);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = y * size + x;
      const u = x / size;
      const phase = (u * ridges) % 1;
      const round = Math.sqrt(Math.max(0, 1 - (2 * phase - 1) ** 2));
      height[index] = round * 0.72 + (weather[index] - 0.5) * 0.1;
    }
  }
  return makeTexture(heightToNormal(height, 5), THREE.NoColorSpace);
}

/**
 * Tileable moss mask in [0, 1]. The stone shader samples it in world space to
 * break the moss band at the waterline into soft patches instead of a stripe.
 */
export function mossMask(seed: number): THREE.DataTexture {
  const size = TEXTURE_SIZE;
  const blobs = fbm(size, seed);
  const detail = valueNoise(size, 32, seed + 5);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = y * size + x;
      const base = Math.max(0, Math.min(1, (blobs[index] - 0.26) / 0.5));
      const value = Math.min(1, base * 0.88 + detail[index] * 0.12);
      const offset = index * 4;
      data[offset] = clampByte(value * 255);
      data[offset + 1] = clampByte(value * 255);
      data[offset + 2] = clampByte(value * 255);
      data[offset + 3] = 255;
    }
  }
  return makeTexture(data, THREE.NoColorSpace);
}

/**
 * Derive a tangent-space normal map from the luminance of an existing colour
 * texture. Used to give the lim-wood grain a matching normal map without a
 * second bespoke generator.
 */
export function normalFromHeightMap(
  source: THREE.DataTexture,
  strength: number,
): THREE.DataTexture {
  const size = TEXTURE_SIZE;
  const bytes = source.image.data as Uint8Array;
  const height = new Float32Array(size * size);
  for (let i = 0; i < size * size; i += 1) {
    const offset = i * 4;
    height[i] =
      (bytes[offset] + bytes[offset + 1] + bytes[offset + 2]) / (3 * 255);
  }
  return makeTexture(heightToNormal(height, strength), THREE.NoColorSpace);
}
