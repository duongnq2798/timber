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
