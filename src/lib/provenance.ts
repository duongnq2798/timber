import { PARTS, type PartId, type PartInfo } from "@/geometry/parts";
import type { Building } from "@/lib/data/schema";
import { getBuilding } from "@/lib/data/load";
import type { PartProvenance } from "@/lib/store";

export const PROVENANCE_ORDER: readonly PartProvenance[] = [
  "sourced",
  "partial",
  "estimated",
];

/**
 * Classify a part from the per-parameter `status` in its monument's building
 * JSON: every parameter sourced -> "sourced"; every parameter estimated ->
 * "estimated"; a mix of both -> "partial". Never a hard-coded part list.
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
  const statuses = info.paramKeys.map((key) => building.params[key].status);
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
