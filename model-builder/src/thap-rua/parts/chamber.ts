import { WOOD_LIGHT, fmt } from "../../load-data";
import { CHAMBER_INSET, DRUM_SIDE, type ThapRuaDimensions } from "../data";
import {
  CORNER_SIGNS,
  boxAt,
  polygonLiteral,
  slab,
  type ThapRuaPart,
} from "../script";
import { gothicArchPolygon } from "./arcade";
import { WELD } from "./base";

/** Wall thickness of the third-storey sanctuary chamber (metres). */
export const CHAMBER_WALL = 0.24;
/** Floor and ceiling slab thickness of the chamber (metres). */
export const CHAMBER_FLOOR = 0.1;
export const CHAMBER_CEILING = 0.08;
/** East oculus centre above the chamber base (metres). */
export const OCULUS_CENTRE_RISE = 0.51;
/** Offset arched doorway bay on the -Y face (centre x and geometry). */
export const DOORWAY_X = 0.5;
export const DOORWAY_SPEC = { width: 0.56, centerOffset: 0.18, bottomRise: 0.12, springHeight: 0.33 };

/** Third-storey sanctuary chamber, east oculus, offset doorway and belvedere drum. */
export function tier3ChamberPart(d: ThapRuaDimensions): ThapRuaPart {
  const halfL = d.tier3.length / 2;
  const halfW = d.tier3.width / 2;
  const wallHalfX = halfL - CHAMBER_INSET;
  const wallHalfY = halfW - CHAMBER_INSET;
  const innerHalfX = wallHalfX - CHAMBER_WALL;
  const innerHalfY = wallHalfY - CHAMBER_WALL;
  const baseZ = d.tier3.baseZ;
  const chamberTopZ = d.tier3.chamberTopZ;
  const cavityBottom = baseZ + CHAMBER_FLOOR;
  const cavityTop = chamberTopZ - CHAMBER_CEILING;

  const oculusR = d.tier3.oculusDiameter / 2;
  const oculusZ = baseZ + OCULUS_CENTRE_RISE;
  if (oculusZ - oculusR <= cavityBottom || oculusZ + oculusR >= cavityTop) {
    throw new Error("tier3Chamber: oculus does not fit inside the chamber wall");
  }

  const door = gothicArchPolygon(
    DOORWAY_SPEC,
    baseZ + DOORWAY_SPEC.bottomRise,
  );
  if (door.apexZ >= cavityTop) {
    throw new Error("tier3Chamber: doorway arch rises into the ceiling slab");
  }
  const doorDepth = CHAMBER_WALL / 2 + 0.22;
  const doorCutter =
    `extrude2d(${polygonLiteral(door.points)}, ${fmt(-doorDepth)}, ${fmt(doorDepth)})` +
    ` | rot(90, 0, 0) | move(${fmt(DOORWAY_X)}, ${fmt(-wallHalfY + CHAMBER_WALL / 2)}, 0)`;
  const oculusCutter =
    `cyl(${fmt(oculusR)}, 0.7, segs=40) | rot(0, 90, 0)` +
    ` | move(${fmt(wallHalfX - CHAMBER_WALL / 2)}, 0, ${fmt(oculusZ)})`;

  const shell = [
    `(${slab(2 * wallHalfX, 2 * wallHalfY, 0, 0, baseZ, chamberTopZ)})`,
    ` | cut(${slab(2 * innerHalfX, 2 * innerHalfY, 0, 0, cavityBottom, cavityTop)})`,
    ` | cut(${oculusCutter})`,
    ` | cut(${doorCutter})`,
  ].join("");

  // Portal jambs framing the offset doorway on the -Y face (flush with the envelope).
  const jambWidth = 0.15;
  const jambDepth = CHAMBER_INSET + 0.06;
  const jambOffset = DOORWAY_SPEC.width / 2 - 0.015 + jambWidth / 2;
  const jambTop = baseZ + DOORWAY_SPEC.bottomRise + DOORWAY_SPEC.springHeight + 0.12;
  const jambHeight = jambTop - baseZ;
  const jambs = [-1, 1].map((sign) =>
    boxAt(
      [jambWidth, jambDepth, jambHeight],
      [DOORWAY_X + sign * jambOffset, -(halfW - jambDepth / 2), baseZ + jambHeight / 2],
    ),
  );

  // Corner pilasters bring the sanctuary shell out to its nominal 2.97 x 1.90 m plan.
  const pilaster = 0.16;
  const pilasters = CORNER_SIGNS.map(([sx, sy]) =>
    slab(
      pilaster,
      pilaster,
      sx * (halfL - pilaster / 2),
      sy * (halfW - pilaster / 2),
      baseZ,
      chamberTopZ,
    ),
  );

  // Square 2.00 x 2.00 m belvedere drum (vọng lâu) with circular medallions.
  const drumHalf = DRUM_SIDE / 2;
  const drumBottom = d.tier3.drumBaseZ - WELD;
  const drumTop = d.tier3.topZ;
  const medallionZ = (drumBottom + drumTop) / 2;
  const medallionR = 0.2;
  const medallionDepth = 0.06;
  const medallionX = `cyl(${fmt(medallionR)}, ${fmt(medallionDepth)}, segs=28) | rot(0, 90, 0)`;
  const medallionY = `cyl(${fmt(medallionR)}, ${fmt(medallionDepth)}, segs=28) | rot(90, 0, 0)`;
  // The east (+X) face stays clean for the "龜山塔" plaque; the other three
  // drum faces carry the circular relief medallions.
  const drum = [
    `(${slab(DRUM_SIDE, DRUM_SIDE, 0, 0, drumBottom, drumTop)})`,
    ` | cut(${medallionX}, at=[(${fmt(-drumHalf)}, 0, ${fmt(medallionZ)})])`,
    ` | cut(${medallionY}, at=[(0, ${fmt(drumHalf)}, ${fmt(medallionZ)}), (0, ${fmt(-drumHalf)}, ${fmt(medallionZ)})])`,
  ].join("");

  return {
    name: "tier3Chamber",
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "lime_plaster",
        comment:
          "Third-storey sanctuary with east oculus, offset pointed doorway, corner pilasters " +
          "and the 2.00 m square belvedere drum with circular medallions.",
        members: [shell, ...jambs, ...pilasters, drum],
      },
    ],
  };
}
