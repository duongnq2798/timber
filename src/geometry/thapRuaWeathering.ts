import type * as THREE from "three";
import thapRuaData from "../../data/thap-rua.json";

/**
 * Tháp Rùa object-space weathering shader (v6.2 GPU review pass).
 *
 * Applied ONLY to the `thap-rua` heritage material set. The building's UV
 * packing is often tiny or stretched, so the weathering that reads at
 * thumbnail size — bright white-grey lime plaster with localised fine flaking
 * clusters, vertical runoff streaks under the terrace ledges, a darker
 * footing, near-black inner halls and arch reveals, and sparse seam moss — is
 * driven from the geometry-local position and normal instead of the albedo
 * map. Sampling geometry-local coordinates (GLB nodes carry identity
 * transforms and vertices are in the model y-up frame) keeps the weathering
 * pinned to each mesh when the parts move in build / explode mode.
 *
 * Shared contract datums (geometry-local y-up, same frame as the GLB bounds):
 *   plinth top 0.80, terrace 1 at 3.00, parapet 1 cap 3.48, terrace 2 at
 *   5.16, parapet 2 cap 5.60, eave at 7.54; tier1 6.28 x 4.54, tier2
 *   5.74 x 4.04, tier3 2.97 x 1.90, drum 2.0 x 2.0.
 */

export const THAP_RUA_MONUMENT_ID = "thap-rua";

/** Read a numeric parameter from data/thap-rua.json, with a safe fallback. */
function thapRuaParam(key: string, fallback: number): number {
  const params = (thapRuaData as { params?: Record<string, { value?: unknown }> })
    .params;
  const value = params?.[key]?.value;
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

// Storey datums derived from the same JSON the model builder uses, so the
// shader ledges/cavities stay pinned to the geometry when dimensions change.
const PLINTH_TOP = thapRuaParam("plinth.height", 0.8);
const TIER1_HEIGHT = thapRuaParam("tier1.height", 2.2);
const TIER1_PARAPET = thapRuaParam("tier1.parapetHeight", 0.48);
const TIER2_HEIGHT = thapRuaParam("tier2.height", 2.16);
const TIER2_PARAPET = thapRuaParam("tier2.parapetHeight", 0.44);
const TIER3_HEIGHT = thapRuaParam("tier3.height", 2.38);
const TERRACE1 = PLINTH_TOP + TIER1_HEIGHT;
const TERRACE2 = TERRACE1 + TIER2_HEIGHT;
const EAVE = TERRACE2 + TIER3_HEIGHT;

/** Tier envelopes (half extents, geometry-local x/z) from the same JSON. */
const TIER1_HALF_X = thapRuaParam("tier1.length", 6.28) / 2;
const TIER1_HALF_Z = thapRuaParam("tier1.width", 4.54) / 2;
const TIER2_HALF_X = thapRuaParam("tier2.length", 5.74) / 2;
const TIER2_HALF_Z = thapRuaParam("tier2.width", 4.04) / 2;
const TIER3_HALF_X = thapRuaParam("tier3.length", 2.97) / 2;
const TIER3_HALF_Z = thapRuaParam("tier3.width", 1.9) / 2;
// Wall thicknesses match model-builder/src/thap-rua/parts/arcade.ts.
const TIER1_WALL_T = 0.3;
const TIER2_WALL_T = 0.26;

export const THAP_RUA_WEATHER_DATUMS = {
  plinthTop: PLINTH_TOP,
  terrace1: TERRACE1,
  parapet1: TERRACE1 + TIER1_PARAPET,
  terrace2: TERRACE2,
  parapet2: TERRACE2 + TIER2_PARAPET,
  eave: EAVE,
} as const;

/** Slots that carry Tháp Rùa-specific procedural weathering. */
export type ThapRuaWeatherSlot =
  | "lime_plaster"
  | "terracotta_tile"
  | "limestone"
  | "glazed_green"
  | "brick_tread"
  | "pond_water";

/**
 * Per-monument material spec tweaks for Tháp Rùa. The GLB parts pack UVs into
 * a 0..1 range per part, so the shared repeats leave the 19 m islet or 22 m
 * lake on one giant tile; these raise the density without touching the other
 * monuments' shared specs.
 */
export const THAP_RUA_MATERIAL_SPEC_OVERRIDES: Partial<
  Record<
    ThapRuaWeatherSlot,
    {
      tileSizeM?: number;
      repeat?: readonly [number, number];
      normalScale?: number;
      envMapIntensity?: number;
    }
  >
> = {
  lime_plaster: { repeat: [3, 3] },
  limestone: { repeat: [4, 4] },
  terracotta_tile: { repeat: [4, 4] },
  glazed_green: { repeat: [12, 12], normalScale: 0.7 },
  brick_tread: { repeat: [4, 4] },
  pond_water: { repeat: [6, 6] },
};

const WEATHER_COMMON = /* glsl */ `
varying vec3 vThapPos;
varying vec3 vThapNormal;
// Direct albedo replacement channel (used by the roofFinials ceramic mosaic
// so the dark limestone base map cannot drag the glaze colours down).
vec3 gThapReplace = vec3(0.0);
float gThapReplaceAmt = 0.0;

float thapHash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}
float thapHash31(vec3 p) {
  p = fract(p * vec3(127.1, 311.7, 74.7));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}
float thapNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = thapHash21(i);
  float b = thapHash21(i + vec2(1.0, 0.0));
  float c = thapHash21(i + vec2(0.0, 1.0));
  float d = thapHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float thapFbm(vec2 p) {
  float amp = 0.5;
  float sum = 0.0;
  for (int i = 0; i < 5; i++) {
    sum += amp * thapNoise(p);
    p = p * 2.03 + vec2(17.3, 9.1);
    amp *= 0.5;
  }
  return sum / 0.96875;
}
vec2 thapWallUV(vec3 p, vec3 n) {
  return abs(n.x) > abs(n.z) ? vec2(p.z, p.y) : vec2(p.x, p.y);
}
float thapLedgeStreak(vec2 w, float y, float ledgeY, float seed) {
  float below = ledgeY - y;
  float band = smoothstep(-0.02, 0.05, below) * (1.0 - smoothstep(0.2, 1.8, below));
  float fade = 1.0 - smoothstep(0.15, 1.8, below) * 0.6;
  // Sparse, discrete runoff fingers under ledges (low x frequency so the
  // wall does not read as uniform woodgrain striping).
  float s = thapFbm(vec2(w.x * 7.2, y * 0.42) + vec2(seed, seed * 0.37));
  float s2 = thapFbm(vec2(w.x * 3.0, y * 0.26) + vec2(seed * 1.7, seed * 0.11));
  return band * fade * smoothstep(0.56, 0.74, s) * smoothstep(0.46, 0.66, s2);
}
float thapLedgeBand(vec2 w, float y, float ledgeY, float halfW, float seed) {
  // Dark weathered cap/cornice band with an irregular, noise-eaten edge.
  float edge = thapFbm(vec2(w.x * 5.2, y * 5.0) + vec2(seed, seed * 0.53));
  float d = abs(y - ledgeY) + (edge - 0.5) * halfW * 0.7;
  return 1.0 - smoothstep(halfW * 0.35, halfW, d);
}
float thapBoxMask(vec2 a, vec2 halfExt, float soft) {
  vec2 e = 1.0 - smoothstep(halfExt - soft, halfExt, a);
  return e.x * e.y;
}
float thapUnderLedge(vec2 w, float y, float ledgeY, float depth, float seed) {
  // Contact shadow band on the wall just below a projecting cap/cornice.
  float below = ledgeY - y;
  float ragged = (thapFbm(vec2(w.x * 4.6, seed)) - 0.5) * depth * 0.35;
  return smoothstep(-0.015, 0.025, below) * (1.0 - smoothstep(depth * 0.3, depth, below + ragged));
}
`;

function wallWeatherBody(slot: "lime_plaster" | "limestone" | "brick_tread"): string {
  // Balustrade panels keep their faded (desaturated) russet and only pick up
  // light damp, dust and moss; the plaster walls and footing stone take the
  // broken plaster, runoff and dark cornice bands.
  const charcoal = slot === "brick_tread" ? 0.35 : 1.0;
  const lichen = slot === "limestone" ? 1.0 : 0.0;
  const stone = slot === "limestone" ? 1.0 : 0.0;
  const d = THAP_RUA_WEATHER_DATUMS;
  return /* glsl */ `
vec3 thapApply(vec3 p, vec3 n, out float roughMul) {
  vec3 nn = normalize(n);
  vec2 w = thapWallUV(p, nn);
  float upFacing = smoothstep(0.35, 0.85, nn.y);
  float downFacing = smoothstep(0.2, 0.7, -nn.y);
  float vertical = 1.0 - smoothstep(0.45, 0.85, abs(nn.y));
  float ax = abs(p.x);
  float az = abs(p.z);

  float macro = thapFbm(w * 0.55 + vec2(3.1, 1.7));
  float mid = thapFbm(w * 1.6 + vec2(11.3, 4.9));
  float fine = thapFbm(w * 5.8 + vec2(2.3, 7.1));
  float micro = thapFbm(w * 17.0 + vec2(5.7, 1.3));

  // Substantial, domain-warped flaking plaster patches: large irregular
  // shapes (not uniform grain) with a bright raised white plaster edge and a
  // darker grey under-plaster core.
  float cluster =
    thapFbm(vec2(w.x * 1.05, w.y * 0.72) + vec2(1.7, 5.2)) * 0.55 +
    thapFbm(vec2(w.x * 2.9, w.y * 1.55) + vec2(8.3, 2.1)) * 0.3 +
    thapFbm(vec2(w.x * 6.8, w.y * 3.1) + vec2(5.0, 3.0)) * 0.15;
  float clusterW = cluster + (thapFbm(w * 8.0 + vec2(7.7, 3.3)) - 0.5) * 0.12;
  float flakeField = smoothstep(0.48, 0.74, clusterW) * (1.0 - upFacing * 0.85);
  float flakeRim = smoothstep(0.44, 0.52, clusterW) * (1.0 - smoothstep(0.52, 0.68, clusterW)) * (1.0 - upFacing * 0.85);
  float flakeCore = smoothstep(0.6, 0.86, clusterW) * (1.0 - upFacing * 0.85);

  // Secondary fine flaking pockets, sparser and clustered rather than a
  // uniform high-frequency veil.
  float breakNoise = thapFbm(vec2(w.x * 9.5, w.y * 6.5) + vec2(3.0, 6.0));
  float breakWarp = thapFbm(w * 19.0 + vec2(9.1, 2.7));
  float breakField = smoothstep(0.56, 0.92, breakNoise + (breakWarp - 0.5) * 0.2) * (1.0 - upFacing * 0.85);

  // Sparse vertical runoff under the plinth cornice, both terraces, the
  // parapet caps and the eave.
  float runoff =
    thapLedgeStreak(w, p.y, ${d.plinthTop.toFixed(2)}, 1.3) +
    thapLedgeStreak(w, p.y, ${d.terrace1.toFixed(2)}, 4.7) +
    thapLedgeStreak(w, p.y, ${d.parapet1.toFixed(2)}, 6.2) +
    thapLedgeStreak(w, p.y, ${d.terrace2.toFixed(2)}, 8.1) +
    thapLedgeStreak(w, p.y, ${d.parapet2.toFixed(2)}, 9.4) +
    thapLedgeStreak(w, p.y, ${d.eave.toFixed(2)}, 11.9);
  runoff = clamp(runoff, 0.0, 1.0);
  // Broad, sparse damp trails (low frequency, broken) — not uniform stripes.
  float trailN = thapFbm(vec2(w.x * 2.4, w.y * 0.36) + vec2(23.0, 5.0));
  float trail = smoothstep(0.62, 0.78, trailN) * (1.0 - upFacing * 0.9);

  // Dark weathered cap/cornice bands along the wall tops and parapet caps.
  float ledgeBand =
    thapLedgeBand(w, p.y, ${d.terrace1.toFixed(2)}, 0.085, 2.1) +
    thapLedgeBand(w, p.y, ${d.parapet1.toFixed(2)}, 0.06, 3.7) +
    thapLedgeBand(w, p.y, ${d.terrace2.toFixed(2)}, 0.085, 5.3) +
    thapLedgeBand(w, p.y, ${d.parapet2.toFixed(2)}, 0.055, 6.9) +
    thapLedgeBand(w, p.y, ${d.plinthTop.toFixed(2)}, 0.07, 8.5);
  ledgeBand = clamp(ledgeBand, 0.0, 1.0) * (0.4 + 0.6 * vertical);

  // Darker footing near the ground and under overhanging cornices.
  float footing = 1.0 - smoothstep(0.05, 1.15, p.y);
  float plinthBand = 1.0 - smoothstep(0.68, 0.98, p.y);
  // Strong under-cornice shade: downward soffits plus the wall band just
  // below each projecting cap (like the deep shadow bands in tr-front).
  float underLedge =
    downFacing * 0.85 +
    thapUnderLedge(w, p.y, ${d.terrace1.toFixed(2)}, 0.26, 2.1) +
    thapUnderLedge(w, p.y, ${d.parapet1.toFixed(2)}, 0.16, 3.7) +
    thapUnderLedge(w, p.y, ${d.terrace2.toFixed(2)}, 0.26, 5.3) +
    thapUnderLedge(w, p.y, ${d.parapet2.toFixed(2)}, 0.14, 6.9) +
    thapUnderLedge(w, p.y, ${d.eave.toFixed(2)}, 0.34, 10.3);
  underLedge = clamp(underLedge, 0.0, 1.0) * (0.35 + 0.65 * vertical) * (1.0 - upFacing);

  // Storey cavity bounds (geometry-local y-up, same frame as the GLB bounds).
  // Outer envelopes come from data/thap-rua.json: tier1 x±${TIER1_HALF_X.toFixed(2)} z±${TIER1_HALF_Z.toFixed(2)},
  // tier2 x±${TIER2_HALF_X.toFixed(2)} z±${TIER2_HALF_Z.toFixed(2)} (facade ${(TIER2_HALF_X * 2).toFixed(2)} x ${(TIER2_HALF_Z * 2).toFixed(2)}),
  // tier3 x±${TIER3_HALF_X.toFixed(3)} z±${TIER3_HALF_Z.toFixed(2)}. Wall faces sit at the outer
  // envelope; inner cavities are inset by wall thickness + 0.07 bay recess.
  float inTier1 = smoothstep(${(d.plinthTop + 0.04).toFixed(2)}, ${(d.plinthTop + 0.08).toFixed(2)}, p.y) * (1.0 - smoothstep(${(d.terrace1 - 0.18).toFixed(2)}, ${(d.terrace1 - 0.14).toFixed(2)}, p.y));
  float inTier2 = smoothstep(${(d.terrace1 + 0.04).toFixed(2)}, ${(d.terrace1 + 0.08).toFixed(2)}, p.y) * (1.0 - smoothstep(${(d.terrace2 - 0.18).toFixed(2)}, ${(d.terrace2 - 0.14).toFixed(2)}, p.y));
  float inTier3 = smoothstep(${(d.terrace2 + 0.04).toFixed(2)}, ${(d.terrace2 + 0.08).toFixed(2)}, p.y) * (1.0 - smoothstep(${(d.eave - 0.06).toFixed(2)}, ${(d.eave - 0.02).toFixed(2)}, p.y));
  vec2 cav1Half = vec2(${(TIER1_HALF_X - TIER1_WALL_T - 0.07).toFixed(3)}, ${(TIER1_HALF_Z - TIER1_WALL_T - 0.07).toFixed(3)});
  vec2 cav2Half = vec2(${(TIER2_HALF_X - TIER2_WALL_T - 0.07).toFixed(3)}, ${(TIER2_HALF_Z - TIER2_WALL_T - 0.07).toFixed(3)});
  float cav1 = thapBoxMask(vec2(ax, az), cav1Half, 0.03) * inTier1;
  float cav2 = thapBoxMask(vec2(ax, az), cav2Half, 0.03) * inTier2;
  float cav3 = max(
    thapBoxMask(vec2(ax, az), vec2(1.20, 0.67), 0.03),
    thapBoxMask(vec2(ax, az), vec2(0.86, 0.86), 0.03)
  ) * inTier3;
  float inner = max(cav1, max(cav2, cav3));
  float innerCeil = inner * downFacing;
  float innerFloor = inner * upFacing;

  // Tier 2 interior landing floor (slab top at terrace1 + 0.08) gets a warmer
  // reddish tile finish plus a natural contact shadow toward the walls.
  float tier2Floor = cav2 * upFacing *
    (1.0 - smoothstep(${(d.terrace1 + 0.18).toFixed(2)}, ${(d.terrace1 + 0.34).toFixed(2)}, p.y));
  float landingEdge = min(cav2Half.x - ax, cav2Half.y - az);
  float landingShadow = 1.0 - smoothstep(0.0, 0.6, landingEdge + (thapFbm(w * 2.2 + vec2(7.0, 3.0)) - 0.5) * 0.2);
  float innerFloorEdge = min(
    min(cav1Half.x - ax, cav1Half.y - az) + (1.0 - cav1),
    min(cav2Half.x - ax, cav2Half.y - az) + (1.0 - cav2)
  );
  float floorEdgeShadow = 1.0 - smoothstep(0.0, 0.65, innerFloorEdge + (thapFbm(w * 2.4 + vec2(11.0, 6.0)) - 0.5) * 0.22);

  // Archway reveals and inner faces: depth into the masonry measured from the
  // outer wall face. Exterior faces point outward and are excluded by the
  // normal test; reveals (tangential normals) and inner faces (inward normals)
  // darken progressively with depth.
  float depth1 = min(${(TIER1_HALF_X - 0.09).toFixed(3)} - ax, ${(TIER1_HALF_Z - 0.09).toFixed(3)} - az);
  float depth2 = min(${(TIER2_HALF_X - 0.09).toFixed(3)} - ax, ${(TIER2_HALF_Z - 0.09).toFixed(3)} - az);
  float depth3 = min(1.425 - ax, 0.89 - az);
  float wallDepth = max(max(depth1 * inTier1, depth2 * inTier2), depth3 * inTier3);
  float inEnv = max(
    max(
      thapBoxMask(vec2(ax, az), vec2(${TIER1_HALF_X.toFixed(3)}, ${TIER1_HALF_Z.toFixed(3)}), 0.02) * inTier1,
      thapBoxMask(vec2(ax, az), vec2(${TIER2_HALF_X.toFixed(3)}, ${TIER2_HALF_Z.toFixed(3)}), 0.02) * inTier2
    ),
    thapBoxMask(vec2(ax, az), vec2(${TIER3_HALF_X.toFixed(3)}, ${TIER3_HALF_Z.toFixed(3)}), 0.02) * inTier3
  );
  vec2 hDir = normalize(vec2(p.x, p.z) + vec2(1e-4));
  vec2 hN = normalize(nn.xz + vec2(1e-4));
  float outward = dot(hN, hDir);
  float nonExterior = 1.0 - smoothstep(0.3, 0.7, outward);
  float openingMask = inEnv * nonExterior * smoothstep(0.86, 0.90, p.y);
  float revealMask = openingMask * smoothstep(0.005, 0.2, wallDepth);
  float innerShade = max(inner, revealMask);

  // Sparse green moss in seams: ledge lines, low damp footing, flake rims.
  float mossNoise = thapFbm(w * 2.6 + vec2(31.0, 17.0));
  float ledgeSeam = max(
    max(
      1.0 - smoothstep(0.0, 0.3, abs(p.y - ${d.terrace1.toFixed(2)})),
      1.0 - smoothstep(0.0, 0.28, abs(p.y - ${d.terrace2.toFixed(2)}))
    ),
    max(
      1.0 - smoothstep(0.0, 0.34, abs(p.y - ${d.plinthTop.toFixed(2)})),
      1.0 - smoothstep(0.0, 0.42, abs(p.y - ${d.eave.toFixed(2)}))
    )
  );
  float mossMask = smoothstep(0.64, 0.78, mossNoise) * clamp(ledgeSeam * 0.8 + footing * 0.4 + flakeRim * 0.25, 0.0, 1.0);

  // Weathering zones matching tr-front: the upper storeys and the wall bands
  // under ledges take the heaviest charcoal staining.
  float upper = smoothstep(${(d.terrace2 - 0.26).toFixed(2)}, ${(d.terrace2 + 0.44).toFixed(2)}, p.y);
  float upperMid = smoothstep(${(d.terrace1 - 0.1).toFixed(2)}, ${(d.terrace1 + 0.5).toFixed(2)}, p.y) * (1.0 - upper);
  float stainField =
    thapFbm(w * 0.78 + vec2(4.0, 9.0)) * 0.46 +
    thapFbm(w * 1.9 + vec2(14.0, 3.0)) * 0.32 +
    thapFbm(w * 4.4 + vec2(2.0, 11.0)) * 0.22;
  stainField += (thapFbm(w * 8.5 + vec2(6.0, 1.0)) - 0.5) * 0.14;
  stainField += upper * 0.1 + upperMid * 0.05 + underLedge * 0.15 + runoff * 0.14 + footing * 0.05;
  float stainSoft = smoothstep(0.46, 0.74, stainField) * (1.0 - upFacing * 0.85);
  float stainCore = smoothstep(0.58, 0.86, stainField) * (1.0 - upFacing * 0.85);

  // Uneven chalky whitewash: warm-neutral aged ash-grey panels with broad,
  // soft variation instead of fine uniform striping.
  float pale = smoothstep(0.38, 0.7, thapFbm(w * 0.85 + vec2(21.0, 7.0)));
  vec3 tint = mix(vec3(0.86, 0.84, 0.8), vec3(0.98, 0.96, 0.92), macro * 0.4 + mid * 0.3 + pale * 0.3);
  tint = mix(tint, vec3(1.06, 1.04, 0.99), pale * 0.45);
  tint *= 0.96 + 0.08 * fine;
  tint *= 0.99 + 0.02 * micro;

  // Flaking plaster: soft warm-grey under-plaster core with a raised pale
  // plaster edge catching the light around each patch (kept gentle, no veins).
  vec3 underPlaster = mix(vec3(0.62, 0.6, 0.56), vec3(0.48, 0.47, 0.45), flakeCore);
  underPlaster *= 0.92 + 0.16 * thapFbm(w * 13.0 + vec2(4.0, 8.0));
  tint = mix(tint, underPlaster, flakeField * 0.42 * ${charcoal.toFixed(2)});
  tint = mix(tint, vec3(1.08, 1.06, 1.01), flakeRim * 0.45 * ${charcoal.toFixed(2)});
  tint = mix(tint, vec3(0.68, 0.66, 0.63), breakField * 0.18 * ${charcoal.toFixed(2)});

  // Soft weathered damp clouding with wide, gentle edges (no charcoal blotches).
  tint = mix(tint, vec3(0.6, 0.58, 0.55), stainSoft * 0.26 * ${charcoal.toFixed(2)});
  tint = mix(tint, vec3(0.36, 0.35, 0.33), stainCore * 0.3 * ${charcoal.toFixed(2)});

  // Gentle damp trails and runoff fingers (kept off upward faces).
  float dampMask = clamp(runoff * 0.6 + trail * 0.35, 0.0, 1.0) * (1.0 - upFacing * 0.92);
  tint *= mix(vec3(1.0), vec3(0.6, 0.58, 0.55), dampMask);

  // Warm grey mouldings: cap/cornice bands read warmer grey-brown.
  tint *= mix(vec3(1.0), vec3(0.58, 0.53, 0.46), ledgeBand * 0.7);

  // Footing, under-cornice shadow and flaking under the ledges.
  float footAmt = clamp(footing * 0.55 + plinthBand * 0.3, 0.0, 0.85) * mix(1.0, 0.4, ${stone.toFixed(2)});
  tint *= mix(vec3(1.0), vec3(0.58, 0.56, 0.53), footAmt);
  float underFlake = smoothstep(0.4, 0.72, thapFbm(vec2(w.x * 4.6, p.y * 4.2) + vec2(19.0, 3.0)));
  tint *= mix(vec3(1.0), vec3(0.36, 0.34, 0.31), underLedge * (0.62 + 0.18 * underFlake));

  // Sparse seam moss.
  tint = mix(tint, vec3(0.44, 0.6, 0.3), mossMask * 0.5);

  // Pale crusty lichen flecks on the footing stone.
  float lichenMask = smoothstep(0.68, 0.8, thapFbm(w * 3.6 + vec2(41.0, 3.0))) * ${lichen.toFixed(2)};
  tint = mix(tint, vec3(1.16, 1.16, 1.1), lichenMask * 0.35);

  // Sun-bleached top faces: lighter, not damp-darkened. Applied before the
  // recess occlusion so interior floors are not re-brightened.
  tint = mix(tint, vec3(1.05, 1.05, 1.04), upFacing * 0.3 * (1.0 - inner) * (1.0 - revealMask));

  // Natural occlusion inside archways, inner halls, ceilings and floors.
  tint *= mix(vec3(1.0), vec3(0.15, 0.155, 0.16), innerShade * 0.9);
  tint *= mix(vec3(1.0), vec3(0.45, 0.46, 0.47), innerCeil * 0.7);
  tint *= mix(vec3(1.0), vec3(0.56, 0.57, 0.58), innerFloor * 0.5);
  // Floor contact shadow toward the interior walls.
  tint *= mix(vec3(1.0), vec3(0.42, 0.43, 0.44), floorEdgeShadow * innerFloor * 0.75);
  // Tier 2 landing: warmer reddish floor tile, kept in interior shade.
  vec3 tileCol = mix(vec3(0.62, 0.36, 0.25), vec3(0.82, 0.52, 0.36), thapFbm(w * 5.0 + vec2(3.0, 9.0)));
  tileCol *= 0.9 + 0.2 * thapFbm(w * 14.0 + vec2(8.0, 2.0));
  tint = mix(tint, tileCol, tier2Floor * 0.75);
  tint *= mix(vec3(1.0), vec3(0.38, 0.36, 0.35), tier2Floor * landingShadow * 0.7);

  // Weathered blue/white ceramic tesserae for the roofFinials part only.
  // roofFinials occupies y 8.2..8.8 (ridge cap at 8.22); the only other
  // limestone part (basePlinth) stays below 0.8, so the height mask isolates
  // the finials cleanly.
  float finialMask = ${stone.toFixed(2)} * smoothstep(7.85, 8.05, p.y);
  float tessRough = 0.0;
  if (finialMask > 0.001) {
    // Continuous 3D model-space chip field, strongly domain-warped and
    // sheared so the tesserae wrap the dragon scrolls as irregular tiny
    // porcelain fragments — never a flat blue chessboard grid.
    vec3 wp = p * 30.0 + vec3(p.y * 2.1, p.z * 1.6, p.x * 1.9);
    vec3 warp = vec3(
      thapFbm(p.xz * 2.1 + vec2(p.y * 1.9, 3.0)),
      thapFbm(p.xy * 2.3 + vec2(p.z * 1.7, 11.0)),
      thapFbm(p.yz * 2.0 + vec2(p.x * 1.8, 5.0))
    ) - 0.5;
    wp += warp * 2.6;
    vec3 cell = floor(wp);
    vec3 fr = fract(wp);
    float r1 = thapHash31(cell);
    float r2 = thapHash31(cell + vec3(13.7, 5.1, 2.9));
    float r3 = thapHash31(cell + vec3(3.1, 19.3, 8.7));
    // Irregular rounded chip with a warm mortar joint between tesserae.
    vec3 d = abs(fr - 0.5 - (vec3(r1, r2, r3) - 0.5) * 0.46);
    float edge = mix(max(max(d.x, d.y), d.z), length(d), 0.4);
    float chip = 1.0 - smoothstep(0.27, 0.43, edge);
    // Some cells are missing / mortar-filled so the mosaic looks hand-set.
    float present = step(0.17, thapHash31(cell + vec3(21.4, 4.2, 8.8)));
    chip *= present;

    // Mostly bright milky white porcelain with grey-blue accents and a few
    // deep lapis chips; muted verdigris traces. LINEAR colours mixed directly
    // into diffuseColor (no dark base albedo multiply).
    float bandN = thapFbm(p.xz * 1.8 + vec2(p.y * 2.6, 5.0) + vec2(2.0, 9.0));
    float patchN = thapFbm(p.xy * 2.2 + vec2(p.z * 1.6, 3.0) + vec2(14.0, 3.0));
    float blueBias = smoothstep(0.42, 0.68, bandN);
    float verdBias = smoothstep(0.58, 0.78, patchN) * (1.0 - blueBias * 0.5);
    float pick = thapHash31(cell + vec3(7.3, 2.6, 15.9));
    vec3 chipCol = vec3(0.94, 0.92, 0.86); // bright milky white
    float pLapis = blueBias * 0.34 + 0.04;
    float pGreyBlue = blueBias * 0.34 + 0.08;
    if (pick < pLapis) {
      chipCol = vec3(0.035, 0.08, 0.34); // deep lapis accent
    } else if (pick < pLapis + pGreyBlue) {
      chipCol = vec3(0.11, 0.17, 0.31); // grey-blue porcelain
    } else if (pick < pLapis + pGreyBlue + verdBias * 0.4) {
      chipCol = vec3(0.1, 0.3, 0.23); // muted verdigris trace
    }
    // Per-chip firing variation and slight glaze wear.
    float chipVar = thapHash31(cell + vec3(9.1, 14.4, 4.6));
    chipCol *= 0.86 + 0.24 * chipVar;
    vec3 mortarCol = vec3(0.46, 0.4, 0.31) * (0.88 + 0.24 * thapFbm(p.xz * 24.0 + vec2(p.y * 15.0, 2.0)));
    vec3 tess = mix(mortarCol, chipCol, chip);

    // Weathering: light damp darkening and realistic green moss in the
    // pockets, kept restrained so the white/blue mosaic stays readable.
    float damp = smoothstep(0.56, 0.8, thapFbm(p.xz * 2.8 + vec2(p.y * 2.1, 4.0)));
    tess = mix(tess, tess * vec3(0.58, 0.62, 0.62), damp * 0.3);
    float finMoss = smoothstep(0.62, 0.8, thapFbm(p.xz * 4.2 + vec2(p.y * 3.1, 17.0))) *
      (0.22 + 0.42 * upFacing);
    tess = mix(tess, vec3(0.16, 0.28, 0.1), finMoss * 0.6);

    gThapReplace = tess;
    gThapReplaceAmt = finialMask;
    tessRough = mix(1.12, 0.42, chip) + finMoss * 0.25 + damp * 0.1;
  }

  roughMul = 1.0 + flakeField * 0.06 + mossMask * 0.06 + innerShade * 0.1 - upFacing * 0.03;
  roughMul = mix(roughMul, tessRough, finialMask);
  return tint;
}
`;
}

const ROOF_WEATHER_BODY = /* glsl */ `
vec3 thapApply(vec3 p, vec3 n, out float roughMul) {
  // Roof ribs are real geometry: warmer streaked grey-brown weathered tiles
  // with soft damp patches, pale lichen crusts and moss along the lower
  // slopes/ridges (tr-crown), not near-black.
  vec2 a = vec2(p.x * 0.9 + p.z * 0.6, p.y * 1.35 + p.z * 0.35);
  float macro = thapFbm(a * 1.5 + vec2(4.0, 2.0));
  float streak = thapFbm(vec2(a.x * 5.2, a.y * 1.15) + vec2(1.0, 7.0));
  float fine = thapFbm(a * 18.0 + vec2(6.0, 2.0));
  float stain = thapFbm(a * 2.2 + vec2(12.0, 5.0));
  vec3 tint = mix(vec3(0.86, 0.79, 0.7), vec3(1.12, 1.03, 0.92), macro * 0.5 + streak * 0.5);
  // Warm brown-grey streaks along the tile slopes.
  tint = mix(tint, vec3(0.72, 0.62, 0.52), smoothstep(0.55, 0.78, streak) * 0.4);
  tint *= 0.9 + 0.2 * fine;
  // Soft damp patches across the tiles and ridges (kept warm, not black).
  float damp = smoothstep(0.56, 0.78, stain);
  tint *= mix(1.0, 0.72, damp * 0.7);
  float black = smoothstep(0.68, 0.85, thapFbm(a * 3.2 + vec2(3.0, 17.0)));
  tint = mix(tint, vec3(0.34, 0.31, 0.28), black * 0.45);
  // Pale lichen crusts.
  float lichen = smoothstep(0.66, 0.82, thapFbm(a * 5.6 + vec2(29.0, 4.0)));
  tint = mix(tint, vec3(0.9, 0.88, 0.8), lichen * 0.35);
  // Darker damp underside of the eaves and ridge cap.
  tint *= mix(1.0, 0.58, smoothstep(0.2, 0.7, -n.y));
  // Moss gathers along the lower slopes near the eave and in damp pockets.
  float eaveBand = 1.0 - smoothstep(${THAP_RUA_WEATHER_DATUMS.eave.toFixed(2)}, ${(THAP_RUA_WEATHER_DATUMS.eave + 0.72).toFixed(2)}, p.y);
  float moss = smoothstep(0.58, 0.78, thapFbm(a * 5.2 + vec2(21.0, 13.0))) * (0.2 + 0.42 * eaveBand);
  tint = mix(tint, vec3(0.5, 0.62, 0.36), moss);
  roughMul = 1.0 + moss * 0.06;
  return tint;
}
`;

const GRASS_WEATHER_BODY = /* glsl */ `
vec3 thapApply(vec3 p, vec3 n, out float roughMul) {
  // Gò Rùa islet ground (GLB local frame: top at y=0, waterline y=-0.55,
  // top ellipse 9.0 x 6.75 m). Irregular fbm-driven meadow variation with
  // fine clumps, random flecks, damp mossy banks, exposed rim stone and a
  // worn dirt path to the +Z steps — never periodic circles.
  vec2 q = p.xz;
  float topFace = smoothstep(-0.015, 0.0, p.y);
  float e = length(vec2(p.x / 9.0, p.z / 6.75));

  // Fine blade + clump grain (small scale, world-space).
  float blade = thapFbm(vec2(p.x * 27.0 + p.z * 9.0, p.z * 19.0 + p.x * 5.0) + vec2(3.0, 8.0));
  float blade2 = thapFbm(vec2(p.x * 63.0 - p.z * 23.0, p.z * 49.0 + p.x * 11.0) + vec2(9.0, 1.0));
  float clump = thapFbm(q * 5.5 + vec2(13.0, 7.0));
  float clumpFine = thapFbm(q * 14.0 + vec2(2.0, 11.0));

  // Natural meadow patchwork: irregular warped patches, brightness <=15%.
  float macro = thapFbm(q * 0.42 + vec2(5.0, 2.0));
  float patchValue = thapFbm(q * 1.15 + vec2(17.0, 4.0));
  float patchWarp = thapFbm(q * 3.3 + vec2(8.0, 21.0));
  float field = patchValue * 0.62 + macro * 0.38 + (patchWarp - 0.5) * 0.18;
  float bright = 0.9 + 0.1 * macro + 0.05 * clump;
  // Slightly muted, less saturated meadow base instead of uniform vivid green.
  vec3 tint = mix(vec3(0.82, 0.9, 0.74), vec3(1.04, 1.02, 0.86), smoothstep(0.3, 0.72, field)) * bright;
  tint.g *= 0.96;
  // Fine blades and small clumps.
  tint *= 0.95 + 0.1 * blade;
  tint *= 0.97 + 0.06 * blade2;
  tint *= 0.94 + 0.12 * clumpFine;
  tint.g *= 1.0 + 0.05 * (blade2 - 0.5);
  tint.r *= 1.0 + 0.05 * (blade - 0.5);

  // Soft sun-warmed grass variation with broad, warped gradients (no blobs).
  float dryField = thapFbm(q * 0.62 + vec2(37.0, 11.0)) * 0.58 +
    thapFbm(q * 1.9 + vec2(9.0, 23.0)) * 0.42 +
    (thapFbm(q * 6.2 + vec2(4.0, 16.0)) - 0.5) * 0.2;
  float dry = smoothstep(0.42, 0.9, dryField) * (0.6 + 0.4 * clump);
  // Gentle warm-olive shift on the green albedo (never mustard).
  tint = mix(tint, tint * vec3(1.12, 1.0, 0.78), dry * 0.35);

  // Subtle darker damp earth blended through a very broad warped gradient.
  float soilField = thapFbm(q * 0.92 + vec2(31.0, 7.0)) * 0.58 +
    thapFbm(q * 2.5 + vec2(4.0, 18.0)) * 0.42 +
    (thapFbm(q * 7.5 + vec2(2.0, 9.0)) - 0.5) * 0.24;
  float soil = smoothstep(0.52, 0.94, soilField) * topFace;
  float soilGrain = thapFbm(q * 11.0 + vec2(6.0, 3.0));
  vec3 soilTint = mix(vec3(0.78, 0.7, 0.56), vec3(0.92, 0.84, 0.68), soilGrain);
  soilTint *= 0.92 + 0.14 * clumpFine;
  tint = mix(tint, soilTint, soil * 0.42);

  // Random flecks: pale dry grass specks and tiny dark tufts.
  float fleckLight = smoothstep(0.72, 0.86, thapFbm(q * 23.0 + vec2(31.0, 9.0)));
  float fleckDark = smoothstep(0.72, 0.86, thapFbm(q * 19.0 + vec2(7.0, 41.0)));
  tint = mix(tint, vec3(1.18, 1.1, 0.78), fleckLight * 0.38);
  tint *= 1.0 - fleckDark * 0.22;

  // Damp mossy dark banks: irregular rim ring and slope down to the water.
  float rimNoise = thapFbm(q * 0.9 + vec2(23.0, 13.0));
  float bank = smoothstep(0.84, 0.99, e + (rimNoise - 0.5) * 0.12);
  float slope = 1.0 - topFace;
  float waterline = 1.0 - smoothstep(-0.55, -0.2, p.y);
  float mossy = clamp(bank * 0.65 + slope * (0.4 + 0.5 * waterline), 0.0, 1.0) *
    smoothstep(0.32, 0.62, thapFbm(q * 1.8 + vec2(3.0, 19.0)) + 0.22);
  tint = mix(tint, vec3(0.5, 0.62, 0.42) * (0.72 + 0.2 * clumpFine), mossy * 0.85);
  tint = mix(tint, vec3(0.26, 0.33, 0.24), waterline * (0.45 + 0.35 * rimNoise) * slope * 0.8);

  // Small exposed spots of weathered stone along the top rim.
  float stoneNoise = thapFbm(q * 2.6 + vec2(41.0, 27.0)) + (thapFbm(q * 7.0 + vec2(9.0, 2.0)) - 0.5) * 0.3;
  float rimBand = smoothstep(0.8, 0.95, e) * (1.0 - smoothstep(1.02, 1.12, e));
  float stone = smoothstep(0.56, 0.72, stoneNoise) * rimBand * topFace;
  vec3 stoneCol = mix(vec3(0.5, 0.5, 0.46), vec3(0.72, 0.71, 0.65), thapFbm(q * 9.0 + vec2(4.0, 4.0)));
  tint = mix(tint, stoneCol, stone * 0.85);

  // Worn dirt path from the +Z entry steps out to the islet rim.
  float pathZ = smoothstep(2.55, 2.95, p.z) * (1.0 - smoothstep(6.3, 7.05, p.z));
  float pathCenter = (thapFbm(vec2(p.z * 0.45, 3.7)) - 0.5) * 1.4;
  float pathEdgeNoise = (thapFbm(q * 3.4 + vec2(6.0, 15.0)) - 0.5) * 0.5;
  float pathW = abs(p.x - pathCenter) + pathEdgeNoise;
  float path = (1.0 - smoothstep(0.42, 0.85, pathW)) * pathZ * topFace;
  float dirtNoise = thapFbm(q * 8.0 + vec2(12.0, 5.0));
  vec3 dirt = mix(vec3(0.42, 0.35, 0.26), vec3(0.62, 0.54, 0.42), dirtNoise);
  dirt *= 0.9 + 0.2 * clumpFine;
  tint = mix(tint, dirt, path * 0.88);
  float fringe = (1.0 - smoothstep(0.7, 1.25, pathW)) * pathZ * topFace * (1.0 - path);
  tint = mix(tint, vec3(0.62, 0.62, 0.42), fringe * 0.5);

  // Worn, thinner grass and dirt right around the plinth footing.
  vec2 pb = abs(p.xz) - vec2(3.6, 2.73);
  float footDist = max(pb.x, pb.y);
  float footWear = (1.0 - smoothstep(0.0, 0.6, footDist + (thapFbm(q * 4.0 + vec2(2.0, 8.0)) - 0.5) * 0.35)) * topFace;
  tint = mix(tint, vec3(0.8, 0.76, 0.6), footWear * 0.3);
  float edgeDirt = (1.0 - smoothstep(-0.05, 0.16, footDist + (thapFbm(q * 7.0 + vec2(1.0, 5.0)) - 0.5) * 0.14)) * topFace;
  tint = mix(tint, vec3(0.46, 0.4, 0.3), edgeDirt * 0.6);

  roughMul = 1.0 + path * 0.04;
  return tint;
}
`;

const WATER_WEATHER_BODY = /* glsl */ `
vec3 thapApply(vec3 p, vec3 n, out float roughMul) {
  // Rich muted darker jade Hoàn Kiếm water (tr-setting): deep green body,
  // directional wind-rippled bands, pale jade glints and a soft sky-reflecting
  // outer rim, clearly distinct from the pale stone and the grass islet.
  vec2 q = p.xz;
  // Slight domain warp so the ripple lines undulate organically.
  vec2 warp = vec2(
    thapFbm(q * 0.35 + vec2(4.0, 9.0)),
    thapFbm(q * 0.4 + vec2(13.0, 2.0))
  ) - 0.5;
  vec2 qw = q + warp * 0.85;

  float macro = thapFbm(q * 0.38 + vec2(2.0, 5.0));
  // Directional ripples: long horizontal crests (slow across x, fast along z)
  // with a second finer train at a slight angle for depth.
  float rippleA = thapFbm(vec2(qw.x * 0.34, qw.y * 3.2) + vec2(9.0, 4.0));
  float rippleB = thapFbm(vec2(qw.x * 0.85 + qw.y * 0.55, qw.y * 6.8) + vec2(1.0, 7.0));
  float rippleC = thapFbm(vec2(qw.x * 1.9 - qw.y * 0.7, qw.y * 12.5) + vec2(6.0, 15.0));
  float crest = rippleA * 0.5 + rippleB * 0.32 + rippleC * 0.18;

  // Deep muted jade body: darker troughs, slightly greener lit swell.
  vec3 deepJade = vec3(0.26, 0.46, 0.36);
  vec3 midJade = vec3(0.42, 0.66, 0.50);
  vec3 paleJade = vec3(0.66, 0.86, 0.72);
  vec3 tint = mix(deepJade, midJade, smoothstep(0.28, 0.68, macro * 0.45 + crest * 0.55));
  tint = mix(tint, paleJade, smoothstep(0.6, 0.82, crest) * 0.4);

  // Directional ripple shading: narrow dark troughs and lit crests.
  tint *= 0.84 + 0.3 * rippleA;
  tint *= 0.93 + 0.14 * rippleB;

  // Soft elongated glints on the strongest crests (broken, not a noise grid).
  float glintN = smoothstep(0.66, 0.84, rippleB * 0.62 + rippleC * 0.38) * smoothstep(0.42, 0.68, rippleA);
  tint = mix(tint, vec3(1.12, 1.24, 1.16), glintN * 0.62);

  // Outer lake picks up pale grey-green sky reflection; keep it muted.
  float rim = smoothstep(4.0, 8.4, max(abs(q.x) * 0.62, abs(q.y) * 0.85));
  tint = mix(tint, mix(tint, vec3(0.74, 0.82, 0.78), 0.55), rim * 0.55);

  // Glazed water is smoother at glint crests.
  roughMul = 1.0 - glintN * 0.55 - smoothstep(0.5, 0.8, crest) * 0.12;
  return tint;
}
`;

function weatherBody(slot: ThapRuaWeatherSlot): string {
  switch (slot) {
    case "lime_plaster":
    case "limestone":
    case "brick_tread":
      return wallWeatherBody(slot);
    case "terracotta_tile":
      return ROOF_WEATHER_BODY;
    case "glazed_green":
      return GRASS_WEATHER_BODY;
    case "pond_water":
      return WATER_WEATHER_BODY;
  }
}

/**
 * Patch a Tháp Rùa heritage material with the object-space weathering shader.
 * Only called for the `thap-rua` monument, so no other building is affected.
 */
export function applyThapRuaWeathering(
  material: THREE.MeshStandardMaterial,
  slot: ThapRuaWeatherSlot,
): void {
  const body = weatherBody(slot);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vThapPos;\nvarying vec3 vThapNormal;",
      )
      .replace(
        "#include <begin_vertex>",
        // Geometry-local position/normal (GLB nodes carry identity transforms
        // and vertices are in the model y-up frame), so build/explode part
        // translations do not slide the weathering. Instanced grass tufts
        // fold in their instance matrix so each tuft samples the islet space.
        "#include <begin_vertex>\nvThapPos = position;\nvThapNormal = normalize(objectNormal);\n#ifdef USE_INSTANCING\nvThapPos = (instanceMatrix * vec4(position, 1.0)).xyz;\nvThapNormal = normalize(mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz) * objectNormal);\n#endif",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\n${WEATHER_COMMON}\n${body}`,
      )
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\nfloat thapRoughMul = 1.0;\ndiffuseColor.rgb *= thapApply(vThapPos, normalize(vThapNormal), thapRoughMul);\ndiffuseColor.rgb = mix(diffuseColor.rgb, gThapReplace, gThapReplaceAmt);",
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * thapRoughMul, 0.04, 1.0);",
      );
  };
  material.customProgramCacheKey = () => `thap-rua-weather-${slot}`;
}
