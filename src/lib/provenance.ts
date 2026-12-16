import { PARTS, type PartId } from "@/geometry/parts";
import type { Building } from "@/lib/data/schema";
import { getBuilding } from "@/lib/data/load";
import type { PartProvenance } from "@/lib/store";

export const PROVENANCE_ORDER: readonly PartProvenance[] = [
  "sourced",
  "partial",
  "estimated",
];

/**
 * Classify a part from the per-parameter `status` in data/chua-mot-cot.json:
 * every parameter sourced -> "sourced"; every parameter estimated ->
 * "estimated"; a mix of both -> "partial". Never a hard-coded part list.
 */
export function partProvenance(
  partId: PartId,
  building: Building = getBuilding(),
): PartProvenance {
  const statuses = PARTS[partId].paramKeys.map(
    (key) => building.params[key].status,
  );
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
): Record<PartProvenance, number> {
  const counts: Record<PartProvenance, number> = {
    sourced: 0,
    partial: 0,
    estimated: 0,
  };
  for (const id of Object.keys(PARTS) as PartId[]) {
    counts[partProvenance(id, building)] += 1;
  }
  return counts;
}
