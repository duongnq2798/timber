import sourcesJson from "../../../data/sources.json";
import buildingJson from "../../../data/chua-mot-cot.json";
import khueVanCacBuildingJson from "../../../data/khue-van-cac.json";
import thapRuaBuildingJson from "../../../data/thap-rua.json";
import { ACTIVE_MONUMENT } from "@/lib/monument";
import {
  BuildingSchema,
  SourceSchema,
  type Building,
  type ParamKey,
  type Source,
} from "./schema";

/**
 * Raw building files keyed by monument id. Wave 2 adds a monument by importing
 * its `data/<id>.json` and listing it here.
 */
const RAW_BUILDINGS: Readonly<Record<string, unknown>> = {
  "chua-mot-cot": buildingJson,
  "khue-van-cac": khueVanCacBuildingJson,
  "thap-rua": thapRuaBuildingJson,
};

let sourcesCache: Source[] | undefined;
let sourcesByIdCache: Map<string, Source> | undefined;
const buildingCache = new Map<string, Building>();

export function getSources(): Source[] {
  if (sourcesCache === undefined) {
    sourcesCache = SourceSchema.array().parse(sourcesJson);
  }
  return sourcesCache;
}

function sourcesById(): Map<string, Source> {
  if (sourcesByIdCache === undefined) {
    sourcesByIdCache = new Map(getSources().map((source) => [source.id, source]));
  }
  return sourcesByIdCache;
}

export function getSource(id: string): Source {
  const source = sourcesById().get(id);
  if (source === undefined) {
    throw new Error(`Unknown source id: ${id}`);
  }
  return source;
}

/** Parsed building parameters for one monument (defaults to the active one). */
export function getBuilding(
  monumentId: string = ACTIVE_MONUMENT.id,
): Building {
  const cached = buildingCache.get(monumentId);
  if (cached !== undefined) {
    return cached;
  }
  const raw = RAW_BUILDINGS[monumentId];
  if (raw === undefined) {
    const known = Object.keys(RAW_BUILDINGS).join(", ");
    throw new Error(
      `Unknown monument building "${monumentId}"; known buildings: ${known}`,
    );
  }
  const building = BuildingSchema.parse(raw) as unknown as Building;
  buildingCache.set(monumentId, building);
  return building;
}

export function p(building: Building, key: ParamKey): number {
  return building.params[key].value;
}
