import * as THREE from "three";
import { getBuilding } from "@/lib/data/load";
import { getMonumentManifest } from "@/lib/monumentManifest";
import type { Building } from "@/lib/data/schema";
import { PARTS, type PartId } from "./parts";
import {
  DAU_DAO_TIP_RADIUS,
  dauDaoSpec,
  roofSpec,
} from "./roofCurve";
import { POND_COPING_OVERHANG } from "./dimensions";
import { gateSpec } from "./gate";
import { derived } from "./derived";

/**
 * The top of each part in its assembled (un-exploded) position, derived from
 * the cited building parameters. Used to frame the camera and to lay out the
 * exploded labels without measuring the rendered meshes.
 */
export function partBaseTops(
  building: Building = getBuilding(),
): Record<PartId, number> {
  const roof = roofSpec(building);
  const d = derived(building);
  const dauDaoTop =
    Math.max(...dauDaoSpec(roof).map((piece) => piece.tip[1])) +
    DAU_DAO_TIP_RADIUS;

  return {
    pond: d.railingTop,
    steps: d.floorTopY,
    gate: gateSpec(building).topY,
    pillar: d.pillarTopY,
    struts: d.floorTopY,
    floorFrame: d.floorTopY,
    columns: d.eaveY,
    walls: d.eaveY,
    beams: d.eaveY,
    roofFrame: d.ridgeY,
    roofTiles: d.ridgeY,
    dauDao: dauDaoTop,
    ridgeOrnament: d.ornamentTopY,
  } as Record<PartId, number>;
}

/**
 * Axis-aligned bounds of the whole building. The ground plane spans the pond
 * and its coping; the height reaches the ridge ornament, or, when exploded,
 * the highest part after its explode offset is applied.
 */
export function buildingBounds(
  exploded: boolean,
  building: Building = getBuilding(),
): THREE.Box3 {
  const d = derived(building);
  const half = d.pondHalf + POND_COPING_OVERHANG;

  const tops = partBaseTops(building);
  let top = d.ornamentTopY;
  let bottom = 0;
  if (exploded) {
    for (const id of Object.keys(tops) as PartId[]) {
      const offsetY = PARTS[id]?.explodeOffset[1] ?? 0;
      top = Math.max(top, tops[id] + offsetY);
      bottom = Math.min(bottom, offsetY);
    }
  }

  return new THREE.Box3(
    new THREE.Vector3(-half, bottom, -half),
    new THREE.Vector3(half, top, half),
  );
}

/**
 * Bounds of any registered monument. Chùa Một Cột keeps its exact derived
 * box; a monument built on the generic parameter contract (Khuê Văn Các)
 * uses its plan side and overall height, padded for the steps, plus the
 * manifest's explode offsets when exploded.
 */
export function monumentBounds(
  monumentId: string,
  exploded: boolean,
): THREE.Box3 {
  const building = getBuilding(monumentId);
  if (building.id === "chua-mot-cot") {
    return buildingBounds(exploded, building);
  }
  const params = building.params;
  const side =
    params["plan.side"]?.value ??
    params["pond.side"]?.value ??
    params["pavilion.side"]?.value ??
    6.8;
  const half = side / 2 + 1.2;
  const baseTop = params["overall.height"]?.value ?? 9;
  let top = baseTop;
  let bottom = 0;
  if (exploded) {
    for (const part of getMonumentManifest(monumentId).parts) {
      const offsetY = part.explodeOffset[1];
      top = Math.max(top, baseTop + offsetY);
      bottom = Math.min(bottom, offsetY);
    }
  }
  return new THREE.Box3(
    new THREE.Vector3(-half, bottom, -half),
    new THREE.Vector3(half, top, half),
  );
}
