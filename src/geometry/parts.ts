import type { Bilingual, ParamKey } from "@/lib/data/schema";
import { ACTIVE_MONUMENT } from "@/lib/monument";
import {
  getMonumentManifest,
  type EpistemicProvenance,
} from "@/lib/monumentManifest";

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
   * Secondary estimated details shown in the inspector; together with
   * `paramKeys` they form the parameter union the provenance tier derives from.
   */
  extraParamKeys?: ParamKey[];
  explodeOffset: [number, number, number];
  /** Assembly stage that drops this part in. */
  stageId: string;
  /** 3-tier epistemic provenance (Extended Matrix + CRMdig paradata). */
  epistemicProvenance?: EpistemicProvenance;
};

const partsCache = new Map<string, Record<PartId, PartInfo>>();

/** Build the ordered part record for one monument from its manifest. */
export function getPartsForMonument(id: string): Record<PartId, PartInfo> {
  const cached = partsCache.get(id);
  if (cached !== undefined) {
    return cached;
  }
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
      ...(part.epistemicProvenance === undefined
        ? {}
        : { epistemicProvenance: part.epistemicProvenance }),
    };
  }
  partsCache.set(id, parts);
  return parts;
}

const ACTIVE_PARTS = getPartsForMonument(ACTIVE_MONUMENT.id);

export const PARTS: Record<PartId, PartInfo> = ACTIVE_PARTS;

/** Parts in manifest order (bottom to top for Chùa Một Cột). */
export const PART_ORDER: PartId[] = Object.keys(PARTS) as PartId[];

/** Ordered part ids for one monument, from its manifest. */
export function getPartOrderForMonument(id: string): PartId[] {
  return getMonumentManifest(id).parts.map((part) => part.id as PartId);
}

// Bottom to top, covering all thirteen parts. The pond sinks slightly below
// the waterline while the other twelve parts lift vertically by their offset.
export const EXPLODE_ORDER: PartId[] = [...PART_ORDER];
