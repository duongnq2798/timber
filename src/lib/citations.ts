import { getFact, type Fact } from "@/lib/facts";
import { getSource } from "@/lib/data/load";
import { ACTIVE_MONUMENT } from "@/lib/monument";
import { PARAM_KEYS, type ParamKey, type Source } from "@/lib/data/schema";

/**
 * Editorial map from each cited parameter to the fact lines that state it.
 * The fact lines live in data/facts.chua-mot-cot.md; each fact's source ids
 * resolve through data/sources.json.
 */
export const PARAM_FACTS: Record<(typeof PARAM_KEYS)[number], readonly string[]> = {
  "pillar.diameter": ["F14"],
  "pillar.height": ["F15"],
  "pillar.blocks": ["F16"],
  "pillar.plinthHeight": ["F14", "F15"],
  "pillar.plinthProjection": ["F14", "F15"],
  "pillar.capitalHeight": ["F14", "F15"],
  "pillar.capitalProjection": ["F14", "F15"],
  "pavilion.side": ["F17"],
  "pavilion.columnInset": ["F17", "F20"],
  "pavilion.floorToEave": ["F19"],
  "pavilion.columns": ["F20"],
  "walls.railingHeight": ["F17", "F07"],
  "struts.count": ["F21"],
  "struts.rootDrop": ["F06", "F22"],
  "struts.radius": ["F06", "F22"],
  "struts.seatDepth": ["F06", "F22"],
  "floor.zoneHeight": ["F07", "F13"],
  "floor.deckThickness": ["F07", "F13"],
  "floor.beamWidth": ["F07", "F13"],
  "floor.beamHeight": ["F07", "F13"],
  "floor.gridOffset": ["F07", "F13"],
  "floor.postSize": ["F07", "F13"],
  "floor.postDrop": ["F07", "F13"],
  "floor.ringBeamWidth": ["F07", "F13"],
  "floor.ringBeamHeight": ["F07", "F13"],
  "roof.slopes": ["F23", "F35"],
  "roof.cornerCount": ["F23"],
  "roof.eaveSide": ["F18", "F35"],
  "roof.height": ["F35", "F13"],
  "roof.cornerLift": ["F23", "F34"],
  "roof.ridgeLength": ["F24", "F35"],
  "roof.gableCount": ["F35"],
  "roof.gableBaseWidth": ["F35"],
  "roof.gableMedallionWidth": ["F35"],
  "roof.cornerFinialHeight": ["F23", "F34"],
  "roof.cornerFinialReach": ["F23", "F34"],
  "roof.tileModuleWidth": ["F25", "F37"],
  "ridge.ornamentHeight": ["F24"],
  "ridge.ornamentLength": ["F24"],
  "ridge.moonDiameter": ["F24"],
  "steps.count": ["F26"],
  "steps.width": ["F26"],
  "gate.width": ["F36"],
  "gate.height": ["F36"],
  "gate.leafCount": ["F36"],
  "pond.side": ["F27"],
  "pond.bankHeight": ["F07", "F28"],
};

/** Editorial fact map for Khuê Văn Các (`data/facts.khue-van-cac.md`). */
export const KHUE_VAN_CAC_PARAM_FACTS: Partial<
  Record<ParamKey, readonly string[]>
> = {
  "plan.side": ["F01", "F02", "F03", "F04", "F06"],
  "plinth.height": ["F06", "F07"],
  "steps.count": ["F07"],
  "steps.width": ["F07"],
  "steps.tread": ["F07"],
  "pillar.count": ["F08"],
  "pillar.width": ["F09", "F10", "F19"],
  "pillar.height": ["F08"],
  "pillar.span": ["F08"],
  "lowerBeams.height": ["F11"],
  "gallery.side": ["F12"],
  "gallery.deckThickness": ["F12"],
  "walls.railingHeight": ["F13"],
  "pavilion.side": ["F05", "F06"],
  "pavilion.floorToEave": ["F05", "F11"],
  "storey.count": ["F05"],
  "sunWindow.count": ["F14"],
  "sunWindow.ringDiameter": ["F14", "F15"],
  "sunWindow.openingSide": ["F14"],
  "sunWindow.centreHeight": ["F14"],
  "sunWindow.spokes": ["F14"],
  "roof.tierCount": ["F16"],
  "roof.slopes": ["F16"],
  "roof.cornerCount": ["F16"],
  "roof.eaveSide": ["F11", "F16"],
  "roof.lowerHeight": ["F16"],
  "roof.neckSide": ["F11"],
  "roof.neckHeight": ["F11"],
  "roof.upperEaveSide": ["F16"],
  "roof.upperHeight": ["F16"],
  "roof.ridgeLength": ["F16", "F18"],
  "ridge.ornamentHeight": ["F11", "F16"],
  "overall.height": ["F17", "F20"],
};

/** Editorial fact map for Tháp Rùa (`data/facts.thap-rua.md`). */
export const THAP_RUA_PARAM_FACTS: Partial<
  Record<ParamKey, readonly string[]>
> = {
  "lake.side": ["F14"],
  "islet.length": ["F02"],
  "islet.width": ["F02"],
  "islet.height": ["F02"],
  "plinth.height": ["F04"],
  "tier1.length": ["F05"],
  "tier1.width": ["F05"],
  "tier1.height": ["F05"],
  "tier1.archCountLong": ["F05"],
  "tier1.archCountShort": ["F05"],
  "tier1.parapetHeight": ["F06"],
  "tier2.length": ["F07"],
  "tier2.width": ["F07"],
  "tier2.height": ["F07"],
  "tier2.archCountLong": ["F07"],
  "tier2.archCountShort": ["F07"],
  "tier2.parapetHeight": ["F08"],
  "tier3.length": ["F09"],
  "tier3.width": ["F09"],
  "tier3.height": ["F09"],
  "tier3.oculusDiameter": ["F10"],
  "roof.eaveLength": ["F11"],
  "roof.eaveWidth": ["F11"],
  "roof.height": ["F11"],
  "roof.cornerLift": ["F11"],
  "overall.height": ["F03", "F12"],
};

/** Per-monument fact mapping; Wave 2 adds an entry for each new monument. */
export const PARAM_FACTS_BY_MONUMENT: Readonly<
  Record<string, Partial<Record<ParamKey, readonly string[]>>>
> = {
  "chua-mot-cot": PARAM_FACTS,
  "khue-van-cac": KHUE_VAN_CAC_PARAM_FACTS,
  "thap-rua": THAP_RUA_PARAM_FACTS,
};

export type ResolvedCitation = {
  factId: string;
  fact: Fact;
  sources: Source[];
};

/**
 * Resolve a parameter's `[Fxx]` citations through the bibliography. Unknown
 * fact or source ids are dropped rather than crashing the inspector.
 */
export function citationsForParam(
  key: ParamKey,
  monumentId: string = ACTIVE_MONUMENT.id,
): ResolvedCitation[] {
  const factMap = PARAM_FACTS_BY_MONUMENT[monumentId];
  if (factMap === undefined) {
    return [];
  }
  const result: ResolvedCitation[] = [];
  for (const factId of factMap[key] ?? []) {
    const fact = getFact(factId, monumentId);
    if (fact === undefined) {
      continue;
    }
    const sources: Source[] = [];
    for (const sourceId of fact.sourceIds) {
      try {
        sources.push(getSource(sourceId));
      } catch {
        // A fact citing an unknown source simply contributes fewer links.
      }
    }
    if (sources.length > 0) {
      result.push({ factId, fact, sources });
    }
  }
  return result;
}
