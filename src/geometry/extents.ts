import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import { PARTS, type PartId } from "./parts";
import {
  DAU_DAO_TIP_RADIUS,
  dauDaoSpec,
  roofSpec,
} from "./roofCurve";

/**
 * Overhang of the pond coping past the bank face. Mirrors
 * `POND_COPING_OVERHANG` in `pond.tsx`; kept here as a plain number so this
 * module stays free of client components and can run in a node test.
 */
const POND_COPING_OVERHANG = 0.06;

/**
 * Height of the pond railing above the bank. Mirrors `POND_RAILING_HEIGHT` in
 * `pond.tsx`, for the same reason.
 */
const POND_RAILING_HEIGHT = 0.6;

/**
 * The top of each part in its assembled (un-exploded) position, derived from
 * the cited building parameters. Used to frame the camera and to lay out the
 * exploded labels without measuring the rendered meshes.
 */
export function partBaseTops(): Record<PartId, number> {
  const building = getBuilding();
  const roof = roofSpec(building);
  const floorTop =
    p(building, "pillar.height") + p(building, "floor.zoneHeight");
  const dauDaoTop =
    Math.max(...dauDaoSpec(roof).map((piece) => piece.tip[1])) +
    DAU_DAO_TIP_RADIUS;

  return {
    pond: p(building, "pond.bankHeight") + POND_RAILING_HEIGHT,
    steps: floorTop,
    pillar: p(building, "pillar.height"),
    struts: floorTop,
    floorFrame: floorTop,
    columns: roof.eaveY,
    walls: roof.eaveY,
    beams: roof.eaveY,
    roofFrame: roof.ridgeY,
    roofTiles: roof.ridgeY,
    dauDao: dauDaoTop,
    ridgeOrnament: roof.ridgeY + roof.ornamentHeight,
  } as Record<PartId, number>;
}

/**
 * Axis-aligned bounds of the whole building. The ground plane spans the pond
 * and its coping; the height reaches the ridge ornament, or, when exploded,
 * the highest part after its explode offset is applied.
 */
export function buildingBounds(exploded: boolean): THREE.Box3 {
  const building = getBuilding();
  const roof = roofSpec(building);
  const half = p(building, "pond.side") / 2 + POND_COPING_OVERHANG;

  const tops = partBaseTops();
  let top = roof.ridgeY + roof.ornamentHeight;
  if (exploded) {
    for (const id of Object.keys(tops) as PartId[]) {
      top = Math.max(top, tops[id] + PARTS[id].explodeOffset[1]);
    }
  }

  return new THREE.Box3(
    new THREE.Vector3(-half, 0, -half),
    new THREE.Vector3(half, top, half),
  );
}
