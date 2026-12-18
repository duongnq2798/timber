import type { PartId } from "./parts";
import { ACTIVE_MONUMENT, getMonument, type MonumentEntry } from "@/lib/monument";
import type { FinishMode } from "@/lib/store";

/** Public directory holding the synced Sculta assets for the active monument. */
export const SCULTA_MODEL_BASE = ACTIVE_MONUMENT.assets.modelsBase;

export const SCULTA_PART_IDS: readonly PartId[] =
  ACTIVE_MONUMENT.partIds as readonly PartId[];

/**
 * Sculta exports glTF Y-up with (x, y, z) -> (x, z, -y); the model-builder
 * builds the plan with the stair on Sculta -Y, so the stair lands on glTF +Z.
 * The viewer's CameraRig and derived datums put the stair on -Z, so every
 * loaded part is turned 180 degrees around Y to line up with them.
 */
export const SCULTA_MODEL_ROTATION_Y = ACTIVE_MONUMENT.modelRotationY;

function monumentOrActive(monumentId?: string): MonumentEntry {
  return monumentId === undefined
    ? ACTIVE_MONUMENT
    : getMonument(monumentId);
}

/** Public directory holding one monument's synced Sculta assets. */
export function scultaModelBase(monumentId?: string): string {
  return monumentOrActive(monumentId).assets.modelsBase;
}

/** Ordered part ids of one monument, from the registry. */
export function scultaPartIds(monumentId?: string): readonly PartId[] {
  return monumentOrActive(monumentId).partIds as readonly PartId[];
}

/** Y rotation applied to every Sculta part of one monument. */
export function scultaModelRotationY(monumentId?: string): number {
  return monumentOrActive(monumentId).modelRotationY;
}

/** Public directory holding one monument's normalized heritage sculpt GLBs. */
export function heritageSculptModelBase(monumentId?: string): string {
  return monumentOrActive(monumentId).assets.heritageModelsBase;
}

/** Parts that swap to a heritage sculpt in the heritage finish. */
export function heritageSculptPartIds(
  monumentId?: string,
): readonly PartId[] {
  return monumentOrActive(monumentId).heritageSculptPartIds as readonly PartId[];
}

/** Public URL of a part's Sculta CAD GLB. */
export function scultaModelUrl(id: PartId, monumentId?: string): string {
  return `${scultaModelBase(monumentId)}/${id}.glb`;
}

/**
 * The sculpted parts that swap to a Meshy heritage model in the heritage
 * finish (v1.6). The other parts stay on their Sculta CAD GLB in both finishes.
 */
export const HERITAGE_SCULPT_PART_IDS: readonly PartId[] =
  ACTIVE_MONUMENT.heritageSculptPartIds as readonly PartId[];

export type HeritageSculptPartId = PartId;

/** Public directory holding the normalized heritage sculpt GLBs. */
export const HERITAGE_SCULPT_MODEL_BASE =
  ACTIVE_MONUMENT.assets.heritageModelsBase;

/** Finish modes that pick between the CAD and heritage geometry. */
export type ScultaFinish = FinishMode;

/** Heritage sculpt GLB URL for the sculpt parts, null for the rest. */
export function heritageModelUrl(
  id: PartId,
  monumentId?: string,
): string | null {
  return heritageSculptPartIds(monumentId).includes(id)
    ? `${heritageSculptModelBase(monumentId)}/${id}.glb`
    : null;
}

/**
 * GLB URL a part renders for a finish: the heritage sculpt when one exists
 * and the finish is heritage, otherwise the Sculta CAD GLB (`materials` keeps
 * the CAD geometry under the PBR materials).
 */
export function scultaGeometryUrl(
  id: PartId,
  finish: ScultaFinish,
  monumentId?: string,
): string {
  if (finish === "heritage") {
    const heritage = heritageModelUrl(id, monumentId);
    if (heritage !== null) {
      return heritage;
    }
  }
  return scultaModelUrl(id, monumentId);
}
