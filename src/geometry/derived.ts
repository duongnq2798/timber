import { p } from "@/lib/data/load";
import type { Building } from "@/lib/data/schema";
import { POND_BANK_THICKNESS, POND_RAILING_HEIGHT } from "./dimensions";

/**
 * Single source of truth for every vertical datum and horizontal footprint.
 *
 * Geometry modules, extents and camera framing all read these numbers instead
 * of re-deriving `pillar.height + floor.zoneHeight` or a side/2 locally, so a
 * change to the JSON propagates everywhere at once and the contact invariants
 * can be tested in one place.
 *
 * Datum chain (metres):
 *   waterY = pillarBaseY = 0
 *   pillarTopY = pillarBaseY + pillar.height                      (4.0)
 *   floorTopY = pillarTopY + floor.zoneHeight                     (4.2)
 *   floorUndersideY = floorTopY - floor.deckThickness             (4.0 = pillarTopY)
 *   floorFrameBeamTopY = floorUndersideY                          (4.0)
 *   floorFrameBeamBottomY = beamTop - floor.beamHeight            (3.76)
 *   eaveY = floorTopY + pavilion.floorToEave                      (6.4)
 *   ridgeY = eaveY + roof.height                                  (7.9)
 *   ornamentTopY = ridgeY + ridge.ornamentHeight                  (8.5)
 */
export type Derived = {
  /** Water surface height (the pillar base sits at the waterline). */
  waterY: number;
  pillarBaseY: number;
  pillarTopY: number;
  pillarRadius: number;
  /** The pavilion plan (sourced `pavilion.side`), also the floor footprint. */
  floorSide: number;
  floorTopY: number;
  floorUndersideY: number;
  floorDeckThickness: number;
  floorFrameBeamTopY: number;
  floorFrameBeamBottomY: number;
  columnInset: number;
  columnGrid: number;
  columnHalf: number;
  eaveY: number;
  eaveHalf: number;
  ridgeY: number;
  ridgeHalf: number;
  gableBaseY: number;
  gableHeight: number;
  gableBaseWidth: number;
  ornamentTopY: number;
  ornamentLength: number;
  pondSide: number;
  pondHalf: number;
  pondInnerHalf: number;
  bankHeight: number;
  railingTop: number;
  stepsCount: number;
  stairStartZ: number;
  stairEndZ: number;
  riser: number;
  tread: number;
  strutRootY: number;
  strutTipY: number;
  strutRootRadius: number;
};

export function derived(b: Building): Derived {
  const waterY = 0;
  const pillarBaseY = waterY;
  const pillarTopY = pillarBaseY + p(b, "pillar.height");
  const pillarRadius = p(b, "pillar.diameter") / 2;

  const floorDeckThickness = p(b, "floor.deckThickness");
  const floorTopY = pillarTopY + p(b, "floor.zoneHeight");
  const floorUndersideY = floorTopY - floorDeckThickness;
  const floorFrameBeamTopY = floorUndersideY;
  const floorFrameBeamBottomY =
    floorFrameBeamTopY - p(b, "floor.beamHeight");

  // The high-confidence 3 m pavilion plan is the floor footprint; the column
  // grid is inset inside it.
  const floorSide = p(b, "pavilion.side");
  const columnInset = p(b, "pavilion.columnInset");
  const columnGrid = p(b, "pavilion.side") - 2 * columnInset;
  const columnHalf = columnGrid / 2;

  const eaveY = floorTopY + p(b, "pavilion.floorToEave");
  const eaveHalf = p(b, "roof.eaveSide") / 2;
  const roofHeight = p(b, "roof.height");
  const ridgeY = eaveY + roofHeight;
  const ridgeHalf = p(b, "roof.ridgeLength") / 2;
  // The gable base sits where the main roof plane (y = eaveY + H(1 - |z|/h))
  // meets the gable plane at |z| = ridgeHalf.
  const gableBaseY = eaveY + roofHeight * (1 - ridgeHalf / eaveHalf);
  const gableHeight = ridgeY - gableBaseY;
  // Driven by the cited parameter; the hip-and-gable invariant requires it to
  // equal the ridge length (tested in roof.test.ts).
  const gableBaseWidth = p(b, "roof.gableBaseWidth");
  const ornamentTopY = ridgeY + p(b, "ridge.ornamentHeight");
  const ornamentLength = p(b, "ridge.ornamentLength");

  const pondSide = p(b, "pond.side");
  const pondHalf = pondSide / 2;
  const pondInnerHalf = pondHalf - POND_BANK_THICKNESS;
  const bankHeight = p(b, "pond.bankHeight");
  const railingTop = bankHeight + POND_RAILING_HEIGHT;

  const stepsCount = Math.round(p(b, "steps.count"));
  const stairStartZ = -pondInnerHalf;
  const stairEndZ = -floorSide / 2;
  const riser = (floorTopY - bankHeight) / stepsCount;
  const tread = (pondInnerHalf - floorSide / 2) / stepsCount;

  const strutRootY = pillarTopY - p(b, "struts.rootDrop");
  const strutTipY = floorUndersideY;
  const strutRootRadius = p(b, "pillar.diameter") / 2;

  return {
    waterY,
    pillarBaseY,
    pillarTopY,
    pillarRadius,
    floorSide,
    floorTopY,
    floorUndersideY,
    floorDeckThickness,
    floorFrameBeamTopY,
    floorFrameBeamBottomY,
    columnInset,
    columnGrid,
    columnHalf,
    eaveY,
    eaveHalf,
    ridgeY,
    ridgeHalf,
    gableBaseY,
    gableHeight,
    gableBaseWidth,
    ornamentTopY,
    ornamentLength,
    pondSide,
    pondHalf,
    pondInnerHalf,
    bankHeight,
    railingTop,
    stepsCount,
    stairStartZ,
    stairEndZ,
    riser,
    tread,
    strutRootY,
    strutTipY,
    strutRootRadius,
  };
}
