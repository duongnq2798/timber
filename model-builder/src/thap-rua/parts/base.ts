import { WOOD_LIGHT, fmt } from "../../load-data";
import {
  PLINTH_LOWER_STEP,
  WATER_THICKNESS,
  type ThapRuaDimensions,
} from "../data";
import { polygonLiteral, slab, type ThapRuaPart } from "../script";

/** Overlap that welds stacked members into one watertight shell (metres). */
export const WELD = 0.01;

function ellipseProfile(
  z: number,
  halfX: number,
  halfY: number,
  segments = 48,
): string {
  const points = Array.from({ length: segments }, (_, index) => {
    const angle = (2 * Math.PI * index) / segments;
    return `(${fmt(halfX * Math.cos(angle))}, ${fmt(halfY * Math.sin(angle))})`;
  });
  return `(${fmt(z)}, [${points.join(", ")}])`;
}

/** Segments around the oval water basin rim. */
export const LAKE_SEGMENTS = 48;

/** Hoàn Kiếm Lake: a 48-segment concentric oval water sheet around Turtle Islet. */
export function lakeWaterPart(d: ThapRuaDimensions): ThapRuaPart {
  const halfX = d.lakeLength / 2;
  const halfY = d.lakeWidth / 2;
  const bottom = d.waterZ - WATER_THICKNESS;
  const rim = Array.from({ length: LAKE_SEGMENTS }, (_, index) => {
    const angle = (2 * Math.PI * index) / LAKE_SEGMENTS;
    return [halfX * Math.cos(angle), halfY * Math.sin(angle)] as [number, number];
  });
  const sheet = `extrude2d(${polygonLiteral(rim)}, ${fmt(bottom)}, ${fmt(d.waterZ)})`;
  return {
    name: "lakeWater",
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "pond_water",
        comment: "Calm jade-green oval sheet of Hoàn Kiếm Lake framing Turtle Islet.",
        members: [sheet],
      },
    ],
  };
}

/** Gò Rùa: oval stone-revetted grassy islet rising 0.55 m above the lake. */
export function turtleIsletPart(d: ThapRuaDimensions): ThapRuaPart {
  const a = d.isletLength / 2;
  const b = d.isletWidth / 2;
  const baseZ = d.waterZ;
  const topZ = d.isletTopZ;
  const midZ = baseZ + (topZ - baseZ) * 0.45;
  const shoulderZ = baseZ + (topZ - baseZ) * 0.8;
  const loft = `loft([${[
    ellipseProfile(baseZ, a - 0.18, b - 0.18),
    ellipseProfile(midZ, a, b),
    ellipseProfile(shoulderZ, a - 0.14, b - 0.14),
    ellipseProfile(topZ, a - 0.5, b - 0.5),
  ].join(", ")}])`;
  return {
    name: "turtleIslet",
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "glazed_green",
        comment: "Oval Gò Rùa islet with a rounded mossy grass-and-stone turf bank.",
        members: [loft],
      },
    ],
  };
}

/** 0.80 m stepped masonry foundation plinth carrying the first storey. */
export function basePlinthPart(d: ThapRuaDimensions): ThapRuaPart {
  const lower = slab(
    d.plinthLength,
    d.plinthWidth,
    0,
    0,
    d.isletTopZ,
    d.isletTopZ + PLINTH_LOWER_STEP,
  );
  const upper = slab(
    d.plinthLength - 0.5,
    d.plinthWidth - 0.5,
    0,
    0,
    d.isletTopZ + PLINTH_LOWER_STEP - WELD,
    d.plinthTop,
  );
  return {
    name: "basePlinth",
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "limestone",
        comment: "Two-tier stepped brick-and-stone foundation plinth on the islet top.",
        members: [lower, upper],
      },
    ],
  };
}
