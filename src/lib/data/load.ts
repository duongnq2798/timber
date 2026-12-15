import sourcesJson from "../../../data/sources.json";
import buildingJson from "../../../data/chua-mot-cot.json";
import {
  BuildingSchema,
  SourceSchema,
  type Building,
  type ParamKey,
  type Source,
} from "./schema";

let sourcesCache: Source[] | undefined;
let sourcesByIdCache: Map<string, Source> | undefined;
let buildingCache: Building | undefined;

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

export function getBuilding(): Building {
  if (buildingCache === undefined) {
    buildingCache = BuildingSchema.parse(buildingJson) as Building;
  }
  return buildingCache;
}

export function p(building: Building, key: ParamKey): number {
  return building.params[key].value;
}
