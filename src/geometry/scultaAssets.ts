import type { PartId } from "./parts";

/** Public directory holding the synced Sculta assets. */
export const SCULTA_MODEL_BASE = "/models/chua-mot-cot";

export const SCULTA_PART_IDS: readonly PartId[] = [
  "pond",
  "steps",
  "gate",
  "pillar",
  "struts",
  "floorFrame",
  "columns",
  "beams",
  "walls",
  "roofFrame",
  "roofTiles",
  "dauDao",
  "ridgeOrnament",
];

/**
 * Sculta exports glTF Y-up with (x, y, z) -> (x, z, -y); the model-builder
 * builds the plan with the stair on Sculta -Y, so the stair lands on glTF +Z.
 * The viewer's CameraRig and derived datums put the stair on -Z, so every
 * loaded part is turned 180 degrees around Y to line up with them.
 */
export const SCULTA_MODEL_ROTATION_Y = Math.PI;

export function scultaModelUrl(id: PartId): string {
  return `${SCULTA_MODEL_BASE}/${id}.glb`;
}

/**
 * The two sculpted parts that swap to a Meshy heritage model in the heritage
 * finish (v1.6). The other eleven parts stay on their Sculta CAD GLB in both
 * finishes.
 */
export const HERITAGE_SCULPT_PART_IDS = ["ridgeOrnament", "dauDao"] as const;

export type HeritageSculptPartId = (typeof HERITAGE_SCULPT_PART_IDS)[number];

/** Public directory holding the normalized heritage sculpt GLBs. */
export const HERITAGE_SCULPT_MODEL_BASE = `${SCULTA_MODEL_BASE}/heritage`;

/** Finish modes that pick between the CAD and heritage geometry. */
export type ScultaFinish = "wooden" | "heritage";

/** Heritage sculpt GLB URL for the two sculpt parts, null for the rest. */
export function heritageModelUrl(id: PartId): string | null {
  return (HERITAGE_SCULPT_PART_IDS as readonly PartId[]).includes(id)
    ? `${HERITAGE_SCULPT_MODEL_BASE}/${id}.glb`
    : null;
}

/**
 * GLB URL a part renders for a finish: the heritage sculpt when one exists
 * and the finish is heritage, otherwise the Sculta CAD GLB.
 */
export function scultaGeometryUrl(id: PartId, finish: ScultaFinish): string {
  if (finish === "heritage") {
    const heritage = heritageModelUrl(id);
    if (heritage !== null) {
      return heritage;
    }
  }
  return scultaModelUrl(id);
}
