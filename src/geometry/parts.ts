import type { Bilingual, ParamKey } from "@/lib/data/schema";
import { ACTIVE_MONUMENT } from "@/lib/monument";
import { getMonumentManifest } from "@/lib/monumentManifest";

export type PartId =
  | "pond"
  | "steps"
  | "gate"
  | "pillar"
  | "struts"
  | "floorFrame"
  | "columns"
  | "beams"
  | "walls"
  | "roofFrame"
  | "roofTiles"
  | "dauDao"
  | "ridgeOrnament";

export type PartInfo = {
  id: PartId;
  label: Bilingual;
  description: Bilingual;
  paramKeys: ParamKey[];
  /**
   * Secondary estimated details shown in the inspector without changing the
   * part's provenance tier, which is derived from `paramKeys` alone.
   */
  extraParamKeys?: ParamKey[];
  explodeOffset: [number, number, number];
  /** Assembly stage that drops this part in. */
  stageId: string;
};

/** Build the ordered part record for one monument from its manifest. */
export function getPartsForMonument(id: string): Record<PartId, PartInfo> {
  const manifest = getMonumentManifest(id);
  const parts = {} as Record<PartId, PartInfo>;
  for (const part of manifest.parts) {
    const partId = part.id as PartId;
    parts[partId] = {
      id: partId,
      label: part.label,
      description: part.description,
      paramKeys: part.paramKeys,
      extraParamKeys: part.extraParamKeys,
      explodeOffset: part.explodeOffset,
      stageId: part.stageId,
    };
  }
  return parts;
}

const ACTIVE_PARTS = getPartsForMonument(ACTIVE_MONUMENT.id);

export const PARTS: Record<PartId, PartInfo> = ACTIVE_PARTS;

/** Parts in manifest order (bottom to top for Chùa Một Cột). */
export const PART_ORDER: PartId[] = Object.keys(PARTS) as PartId[];

// Bottom to top, covering all thirteen parts. The pond sinks slightly below
// the waterline while the other twelve parts lift vertically by their offset.
export const EXPLODE_ORDER: PartId[] = [...PART_ORDER];
