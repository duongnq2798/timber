import * as THREE from "three";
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

/**
 * Screen-space label layout for the exploded view.
 *
 * The world-space `separateLabelYs` above only guarantees a fixed gap in
 * metres. On screen that gap shrinks with the camera distance and the
 * three-quarter view makes it vary with the part's height, so two pills can
 * still touch. The helpers below place the pills by their projected rectangles
 * instead: they need a camera (the one `frameFor` builds) and the viewport.
 */

/** Label pill height in CSS pixels, matching the rendered pill. */
export const LABEL_PILL_HEIGHT_PX = 28;
const LABEL_CHAR_WIDTH_PX = 7.2;
const LABEL_PILL_PADDING_PX = 22;
/** Clearance kept between two pills, absorbing text-metric estimation error. */
export const LABEL_GAP_PX = 8;

/** Approximate on-screen size of a label pill for the given text. */
export function labelPillSize(label: string): { width: number; height: number } {
  return {
    width: Math.round(label.length * LABEL_CHAR_WIDTH_PX + LABEL_PILL_PADDING_PX),
    height: LABEL_PILL_HEIGHT_PX,
  };
}

export type ScreenLabel = {
  id: PartId;
  /** World-space point the pill is centred on. */
  anchor: [number, number, number];
  /** Pill size in CSS pixels. */
  size: { width: number; height: number };
};

export type ScreenSize = { width: number; height: number };

type PixelRect = { x: number; y: number; width: number; height: number };

/** True when two pills share a column and sit closer than `gap` vertically. */
function tooClose(a: PixelRect, b: PixelRect, gap: number): boolean {
  const shareColumn = a.x < b.x + b.width && b.x < a.x + a.width;
  if (!shareColumn) return false;
  return a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;
}

/**
 * Project a label anchor at a given world height to CSS pixels. Both axes are
 * returned because the tilted camera shifts screen X as the anchor rises.
 */
function projectAnchor(
  anchor: readonly [number, number, number],
  worldY: number,
  camera: THREE.Camera,
  viewport: ScreenSize,
): { x: number; y: number } {
  const ndc = new THREE.Vector3(anchor[0], worldY, anchor[2]).project(camera);
  return {
    x: (ndc.x * 0.5 + 0.5) * viewport.width,
    y: (-ndc.y * 0.5 + 0.5) * viewport.height,
  };
}

/**
 * Resolve exploded labels so their pills never overlap on screen.
 *
 * Each label hangs above its part and the camera is the one `frameFor` places.
 * We project every anchor, then walk from the lowest pill upward, raising a
 * label in world Y until its projected rectangle clears the pills already
 * placed (plus `gapPx`). The rectangle is re-projected at the new height each
 * step, because a tilted camera moves the pill sideways as it rises. A label
 * only ever moves up, so it never drops below the part it names. Returns the
 * resolved world Y for each part.
 */
export function placeLabelsOnScreen(
  labels: ScreenLabel[],
  camera: THREE.Camera,
  viewport: ScreenSize,
  gapPx: number = LABEL_GAP_PX,
): Map<PartId, number> {
  const items = labels.map((label) => ({
    label,
    worldY: label.anchor[1],
    startScreenY: projectAnchor(label.anchor, label.anchor[1], camera, viewport).y,
  }));

  // Lowest on screen first: screen Y grows downward, so larger Y is lower.
  items.sort((a, b) => b.startScreenY - a.startScreenY);

  const placed: PixelRect[] = [];
  const resolved = new Map<PartId, number>();

  for (const item of items) {
    const { width, height } = item.label.size;
    const rectAt = (): PixelRect => {
      const point = projectAnchor(item.label.anchor, item.worldY, camera, viewport);
      return { x: point.x - width / 2, y: point.y - height / 2, width, height };
    };

    let rect = rectAt();
    let guard = 0;
    for (;;) {
      const hits = placed.filter((other) => tooClose(other, rect, gapPx));
      if (hits.length === 0) break;
      // Clear the highest pill we collide with, plus the gap.
      const top = Math.min(...hits.map((other) => other.y));
      const liftPx = rect.y + rect.height - (top - gapPx);
      if (liftPx <= 0.5 || guard >= 128) break;
      guard += 1;
      // Convert the pixel lift back to metres at this anchor's depth.
      const here = projectAnchor(item.label.anchor, item.worldY, camera, viewport);
      const oneMetreUp = projectAnchor(item.label.anchor, item.worldY + 1, camera, viewport);
      const pxPerMetre = Math.max(1e-6, Math.abs(here.y - oneMetreUp.y));
      item.worldY += liftPx / pxPerMetre;
      rect = rectAt();
    }

    placed.push(rect);
    resolved.set(item.label.id, item.worldY);
  }

  return resolved;
}
