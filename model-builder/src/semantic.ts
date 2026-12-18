import type { PartName } from "./generate";
import type { WoodTone } from "./load-data";

/**
 * Semantic material slot IDs shared with texture-pipeline (v1.2 spec §2.1);
 * lacquer_red (v4.0) is the sơn son of Khuê Văn Các, Lab [34, 24, 16].
 */
export const SEMANTIC_MATERIAL_IDS = [
  "lim_wood",
  "lime_plaster",
  "terracotta_tile",
  "limestone",
  "glazed_green",
  "brick_tread",
  "pond_water",
  "lacquer_red",
] as const;

export type SemanticMaterialId = (typeof SEMANTIC_MATERIAL_IDS)[number];

/**
 * Placeholder tones written into the GLB material slots. The v1.1 wooden
 * viewer overrides every mesh with its own wood tone, so these only seed the
 * heritage finish in v1.4.
 */
export const SEMANTIC_MATERIALS: Record<SemanticMaterialId, WoodTone> = {
  lim_wood: { material: "lim_wood", color: [0.32, 0.26, 0.21], roughness: 0.78 },
  lime_plaster: { material: "lime_plaster", color: [0.8, 0.78, 0.72], roughness: 0.91 },
  terracotta_tile: { material: "terracotta_tile", color: [0.66, 0.36, 0.26], roughness: 0.86 },
  limestone: { material: "limestone", color: [0.68, 0.68, 0.64], roughness: 0.85 },
  glazed_green: { material: "glazed_green", color: [0.3, 0.52, 0.42], roughness: 0.46 },
  brick_tread: { material: "brick_tread", color: [0.58, 0.34, 0.26], roughness: 0.86 },
  pond_water: { material: "pond_water", color: [0.19, 0.3, 0.26], roughness: 0.17 },
  lacquer_red: { material: "lacquer_red", color: [0.475, 0.25, 0.219], roughness: 0.64 },
};

/** Semantic slots expected inside each exported part GLB, in draw order. */
export const PART_SEMANTIC_MATERIALS: Record<PartName, readonly SemanticMaterialId[]> = {
  pond: ["lime_plaster", "glazed_green", "pond_water"],
  pillar: ["limestone"],
  steps: ["lime_plaster", "brick_tread"],
  gate: ["lim_wood"],
  struts: ["lim_wood"],
  floorFrame: ["lim_wood"],
  columns: ["lim_wood"],
  beams: ["lim_wood"],
  walls: ["lim_wood"],
  roofFrame: ["lim_wood", "lime_plaster"],
  roofTiles: ["terracotta_tile", "lime_plaster"],
  dauDao: ["lime_plaster"],
  ridgeOrnament: ["lime_plaster"],
};

/** Sculta-Pipe material line for one semantic slot. */
export function semanticMaterialOp(id: SemanticMaterialId): string {
  const tone = SEMANTIC_MATERIALS[id];
  return `  | mat("${id}", color=(${tone.color.join(", ")}), roughness=${tone.roughness})`;
}

/** Semantic sub-part name inside a part export script (e.g. pond__glazed_green). */
export function semanticPartName(part: PartName, id: SemanticMaterialId): string {
  return `${part}__${id}`;
}
