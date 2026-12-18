import { PARTS, type PartId, type PartInfo } from "@/geometry/parts";
import type { Building, ParamKey } from "@/lib/data/schema";
import { getBuilding } from "@/lib/data/load";
import type { PartProvenance } from "@/lib/store";

export const PROVENANCE_ORDER: readonly PartProvenance[] = [
  "sourced",
  "partial",
  "estimated",
];

/** Every parameter key that contributes to a part's provenance tier. */
export function partParamKeys(info: PartInfo): ParamKey[] {
  return [...info.paramKeys, ...(info.extraParamKeys ?? [])];
}

/**
 * Classify a part from the per-parameter `status` in its monument's building
 * JSON: every parameter sourced -> "sourced"; every parameter estimated ->
 * "estimated"; a mix of both -> "partial". Never a hard-coded part list.
 *
 * The tier looks at the union of `paramKeys` and `extraParamKeys`, so a part
 * whose `paramKeys` list is empty can never resolve to "sourced" vacuously:
 * an empty union returns "estimated".
 */
export function partProvenance(
  partId: PartId,
  building: Building = getBuilding(),
  parts: Readonly<Record<string, PartInfo>> = PARTS,
): PartProvenance {
  const info = parts[partId];
  if (info === undefined) {
    return "estimated";
  }
  const keys = partParamKeys(info);
  if (keys.length === 0) {
    return "estimated";
  }
  const statuses = keys.map((key) => building.params[key]?.status ?? "estimated");
  const sourced = statuses.filter((status) => status === "sourced").length;
  if (sourced === statuses.length) {
    return "sourced";
  }
  if (sourced === 0) {
    return "estimated";
  }
  return "partial";
}

/** Number of parts in each provenance tier. */
export function provenanceCounts(
  building: Building = getBuilding(),
  parts: Readonly<Record<string, PartInfo>> = PARTS,
): Record<PartProvenance, number> {
  const counts: Record<PartProvenance, number> = {
    sourced: 0,
    partial: 0,
    estimated: 0,
  };
  for (const id of Object.keys(parts) as PartId[]) {
    counts[partProvenance(id, building, parts)] += 1;
  }
  return counts;
}
