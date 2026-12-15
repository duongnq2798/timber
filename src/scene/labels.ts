import { PARTS, type PartId } from "@/geometry/parts";
import { partBaseTops } from "@/geometry/extents";

/** Distance from a part's top to its label anchor, in world metres. */
export const LABEL_OFFSET = 0.25;

/**
 * Minimum vertical distance between two exploded label anchors. A label is
 * about this tall at the exploded framing distance, so keeping anchors this
 * far apart keeps the rendered labels from overlapping.
 */
export const LABEL_GAP = 0.55;

export type LabelAnchor = { id: PartId; desiredY: number };

/**
 * Push label anchors apart along the vertical axis.
 *
 * Exploded parts stack almost straight up, so their labels share a screen
 * column and can collide when two parts sit at a similar height (the pond and
 * the stairs both stay on the ground, for example). Anchors are visited from
 * the lowest up and nudged just enough to clear the one below, which keeps
 * every label readable while staying close to its part.
 */
export function separateLabelYs(anchors: LabelAnchor[]): Map<PartId, number> {
  const sorted = [...anchors].sort((a, b) => a.desiredY - b.desiredY);
  const resolved = new Map<PartId, number>();
  let previous = Number.NEGATIVE_INFINITY;
  for (const anchor of sorted) {
    const y = Math.max(anchor.desiredY, previous + LABEL_GAP);
    resolved.set(anchor.id, y);
    previous = y;
  }
  return resolved;
}

/**
 * The desired exploded label anchors, derived from the cited dimensions and
 * the explode offsets. Mirrors what `PartAnnotations` measures from the live
 * meshes; exported so the separation can be tested without a renderer.
 */
export function explodedLabelAnchors(): LabelAnchor[] {
  const tops = partBaseTops();
  return (Object.keys(PARTS) as PartId[]).map((id) => ({
    id,
    desiredY: tops[id] + PARTS[id].explodeOffset[1] + LABEL_OFFSET,
  }));
}
